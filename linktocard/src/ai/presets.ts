/**
 * Brand presets (AI-SPEC.md section 5): a named set of cover settings an account keeps, at most
 * AI.maxPresetsPerAccount. Read by final covers (preset_id), bulk jobs and signed cover URLs.
 *
 *   name, style, palette, motif ('auto' or a motif id), layout, size ('cover' 1200 x 630 or
 *   'header' 1200 x 400), logo_id and reference_ids (uploads of POST /api/ai/uploads)
 *
 * Uploads expire after AI.uploadTtlMs. A logo or reference image saved in a preset is kept
 * (expires_at NULL) for as long as a preset of the account uses it; when the last one stops using
 * it (changed or deleted), the image and its R2 object are deleted. Account deletion removes all of
 * it (rows cascade, objects under ai/u/{account}/).
 */
import { AI, AI_COVER_SIZES, type AiCoverSize } from '../config';
import { all, first } from '../db/client';
import { randomId } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { assertKnownFields, codePointLength, iso, type JsonObject } from '../lib/http';
import type { Env } from '../types';
import { parseLayout, parseMotif, parsePalette, parseStyle } from './prompt';
import type { CoverSettings } from './service';
import { deleteAsset, liveAsset, type AiAssetRow } from './storage';

export interface PresetRow {
  id: string;
  user_id: string;
  name: string;
  style: string;
  palette: string;
  motif: string;
  layout: string;
  size: string;
  logo_id: string | null;
  reference_ids: string;
  created_at: number;
  updated_at: number;
}

const PRESET_FIELDS = ['name', 'style', 'palette', 'motif', 'layout', 'size', 'logo_id', 'reference_ids'] as const;
const PRESET_ID = /^aip_[0-9a-z]{1,64}$/;

export function isPresetId(value: unknown): value is string {
  return typeof value === 'string' && PRESET_ID.test(value);
}

function invalid(message: string, field: string, extra: Record<string, unknown> = {}): ApiError {
  return new ApiError('invalid_request', message, { details: { field, ...extra } });
}

export function presetNotFound(field = 'preset_id'): ApiError {
  return new ApiError('not_found', 'Preset not found.', { details: { field } });
}

function parseName(value: unknown): string {
  if (typeof value !== 'string') throw invalid('"name" is required: a name for the preset.', 'name');
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name === '') throw invalid('"name" is required: a name for the preset.', 'name');
  if (codePointLength(name) > AI.maxPresetNameChars) throw invalid(`"name" may be at most ${AI.maxPresetNameChars} characters.`, 'name');
  return name;
}

export function parseCoverSize(value: unknown, field = 'size'): AiCoverSize {
  if (value === undefined) return 'cover';
  if (typeof value === 'string' && value in AI_COVER_SIZES) return value as AiCoverSize;
  throw invalid(`"${field}" must be "cover" (1200 x 630) or "header" (1200 x 400).`, field);
}

/** An unexpired upload of this account with this purpose, or 404. */
async function ownUpload(env: Env, userId: string, id: unknown, kind: 'logo' | 'reference', field: string, now: number): Promise<AiAssetRow> {
  const row = await liveAsset(env.DB, id, now);
  if (!row || row.kind !== kind || row.owner_id !== userId) {
    throw new ApiError('not_found', `${kind === 'logo' ? 'Logo' : 'Reference image'} not found. Uploads are kept for 24 hours unless a preset keeps them; upload it again.`, {
      details: { field },
    });
  }
  return row;
}

async function parseLogo(env: Env, userId: string, value: unknown, now: number): Promise<string | null> {
  if (value === undefined || value === null) return null;
  return (await ownUpload(env, userId, value, 'logo', 'logo_id', now)).id;
}

async function parseReferences(env: Env, userId: string, value: unknown, now: number): Promise<string[]> {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw invalid('"reference_ids" must be a list of upload ids.', 'reference_ids');
  if (value.length === 0) return [];
  if (!AI.referencesEnabled) {
    throw new ApiError('invalid_request', 'Reference images are not switched on yet.', { details: { field: 'reference_ids', reason: 'references_disabled' } });
  }
  if (value.length > AI.uploads.maxReferences) throw invalid(`"reference_ids" may hold at most ${AI.uploads.maxReferences} images.`, 'reference_ids');
  const ids: string[] = [];
  for (const id of value) {
    const row = await ownUpload(env, userId, id, 'reference', 'reference_ids', now);
    if (!ids.includes(row.id)) ids.push(row.id);
  }
  return ids;
}

function parseIds(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function parsePaletteJson(json: string): string[] {
  try {
    return parsePalette(JSON.parse(json) as unknown);
  } catch {
    return [];
  }
}

/** The cover settings a stored preset decides (written validated, read defensively). */
export function coverSettings(row: Pick<PresetRow, 'style' | 'palette' | 'motif' | 'layout' | 'size' | 'logo_id'>): CoverSettings {
  return {
    style: parseStyle(row.style),
    palette: parsePaletteJson(row.palette),
    motif: parseMotif(row.motif),
    layout: parseLayout(row.layout),
    size: parseCoverSize(row.size),
    logoId: row.logo_id,
  };
}

export function presetJson(row: PresetRow): Record<string, unknown> {
  const size = parseCoverSize(row.size);
  return {
    id: row.id,
    name: row.name,
    style: row.style,
    palette: parsePaletteJson(row.palette),
    motif: row.motif,
    layout: row.layout,
    size,
    width: AI_COVER_SIZES[size].width,
    height: AI_COVER_SIZES[size].height,
    logo_id: row.logo_id,
    reference_ids: parseIds(row.reference_ids),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

export function listPresets(db: D1Database, userId: string): Promise<PresetRow[]> {
  return all<PresetRow>(db, 'SELECT * FROM ai_presets WHERE user_id = ?1 ORDER BY created_at, id', userId);
}

export async function getPreset(db: D1Database, userId: string, id: unknown): Promise<PresetRow | null> {
  if (!isPresetId(id)) return null;
  return first<PresetRow>(db, 'SELECT * FROM ai_presets WHERE id = ?1 AND user_id = ?2', id, userId);
}

interface PresetValues {
  name: string;
  style: string;
  palette: string[];
  motif: string;
  layout: string;
  size: AiCoverSize;
  logoId: string | null;
  referenceIds: string[];
}

/** Validates a body (all fields for a new preset; `base` holds the current values for a change). */
async function presetValues(env: Env, userId: string, body: JsonObject, base: PresetValues | null, now: number): Promise<PresetValues> {
  assertKnownFields(body, PRESET_FIELDS);
  if (base && !PRESET_FIELDS.some((field) => body[field] !== undefined)) {
    throw new ApiError('invalid_request', `Send at least one of ${PRESET_FIELDS.join(', ')}.`);
  }
  const has = (field: (typeof PRESET_FIELDS)[number]): boolean => base === null || body[field] !== undefined;
  return {
    name: has('name') ? parseName(body.name) : base!.name,
    style: has('style') ? parseStyle(body.style) : base!.style,
    palette: has('palette') ? parsePalette(body.palette) : base!.palette,
    motif: has('motif') ? parseMotif(body.motif) : base!.motif,
    layout: has('layout') ? parseLayout(body.layout) : base!.layout,
    size: has('size') ? parseCoverSize(body.size) : base!.size,
    logoId: has('logo_id') ? await parseLogo(env, userId, body.logo_id, now) : base!.logoId,
    referenceIds: has('reference_ids') ? await parseReferences(env, userId, body.reference_ids, now) : base!.referenceIds,
  };
}

function valuesOf(row: PresetRow): PresetValues {
  return {
    name: row.name,
    style: row.style,
    palette: parsePaletteJson(row.palette),
    motif: row.motif,
    layout: row.layout,
    size: parseCoverSize(row.size),
    logoId: row.logo_id,
    referenceIds: parseIds(row.reference_ids),
  };
}

const keptIds = (values: Pick<PresetValues, 'logoId' | 'referenceIds'>): string[] => [...(values.logoId ? [values.logoId] : []), ...values.referenceIds];

/** Keeps these uploads of the account (no expiry), in the same transaction as the preset write. */
function keepStatement(db: D1Database, userId: string, presetId: string, ids: readonly string[]): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE ai_assets SET expires_at = NULL
       WHERE owner_id = ?1 AND kind IN ('logo', 'reference') AND id IN (SELECT value FROM json_each(?2))
         AND EXISTS (SELECT 1 FROM ai_presets WHERE id = ?3 AND user_id = ?1)`,
    )
    .bind(userId, JSON.stringify(ids), presetId);
}

/** Deletes the uploads among `ids` that no preset of the account uses any more. */
async function releaseUploads(env: Env, userId: string, ids: readonly string[]): Promise<void> {
  for (const id of new Set(ids)) {
    const used = await first<{ used: number }>(
      env.DB,
      `SELECT 1 AS used FROM ai_presets WHERE user_id = ?1 AND (logo_id = ?2 OR EXISTS (SELECT 1 FROM json_each(ai_presets.reference_ids) WHERE value = ?2)) LIMIT 1`,
      userId,
      id,
    );
    if (used) continue;
    const row = await first<AiAssetRow>(env.DB, "SELECT * FROM ai_assets WHERE id = ?1 AND owner_id = ?2 AND kind IN ('logo', 'reference')", id, userId);
    if (row) await deleteAsset(env, row);
  }
}

function capError(): ApiError {
  return new ApiError('conflict', `An account can keep at most ${AI.maxPresetsPerAccount} presets. Delete one, then save this one again.`, {
    details: { max_presets: AI.maxPresetsPerAccount },
  });
}

export async function createPreset(env: Env, userId: string, body: JsonObject, now: number): Promise<PresetRow> {
  const values = await presetValues(env, userId, body, null, now);
  const id = randomId('aip');
  const [inserted] = await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO ai_presets (id, user_id, name, style, palette, motif, layout, size, logo_id, reference_ids, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11
         WHERE (SELECT COUNT(*) FROM ai_presets WHERE user_id = ?2) < ?12`,
      )
      .bind(id, userId, values.name, values.style, JSON.stringify(values.palette), values.motif, values.layout, values.size, values.logoId, JSON.stringify(values.referenceIds), now, AI.maxPresetsPerAccount),
    keepStatement(env.DB, userId, id, keptIds(values)),
  ]);
  if ((inserted?.meta.changes ?? 0) !== 1) throw capError();
  return (await getPreset(env.DB, userId, id))!;
}

export async function updatePreset(env: Env, userId: string, id: string, body: JsonObject, now: number): Promise<PresetRow> {
  const current = await getPreset(env.DB, userId, id);
  if (!current) throw presetNotFound('id');
  const before = valuesOf(current);
  const values = await presetValues(env, userId, body, before, now);
  const [updated] = await env.DB.batch([
    env.DB
      .prepare(
        `UPDATE ai_presets SET name = ?3, style = ?4, palette = ?5, motif = ?6, layout = ?7, size = ?8, logo_id = ?9, reference_ids = ?10, updated_at = ?11
         WHERE id = ?1 AND user_id = ?2`,
      )
      .bind(id, userId, values.name, values.style, JSON.stringify(values.palette), values.motif, values.layout, values.size, values.logoId, JSON.stringify(values.referenceIds), now),
    keepStatement(env.DB, userId, id, keptIds(values)),
  ]);
  if ((updated?.meta.changes ?? 0) !== 1) throw presetNotFound('id');
  const kept = keptIds(values);
  await releaseUploads(env, userId, keptIds(before).filter((old) => !kept.includes(old)));
  return (await getPreset(env.DB, userId, id))!;
}

/** Deletes a preset and the uploads only it used; false when there is no such preset. */
export async function deletePreset(env: Env, userId: string, id: string): Promise<boolean> {
  const current = await getPreset(env.DB, userId, id);
  if (!current) return false;
  const changes = (await env.DB.prepare('DELETE FROM ai_presets WHERE id = ?1 AND user_id = ?2').bind(id, userId).run()).meta.changes;
  // D1 counts the ON DELETE SET NULL updates of ai_batches.preset_id too, so a used preset reports more than 1.
  if (!changes) return false;
  await releaseUploads(env, userId, keptIds(valuesOf(current)));
  return true;
}
