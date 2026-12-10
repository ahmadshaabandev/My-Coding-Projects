/**
 * The regions of Roblox's classic clothing template (AI_CLOTHING.template in src/config.ts: 585 x 559 pixels), the one
 * layout of a shirt and of pants (create.roblox.com/docs/avatar/classic-clothing). Each region is one face of a body
 * part, as the avatar wears it: the torso at the top, in the middle; the avatar's right arm or leg at the bottom left
 * and its left arm or leg at the bottom right (the avatar faces the viewer). A shirt is drawn on the torso and the
 * arms, pants on the torso and the legs: the same regions. Every pixel outside them is never shown on the avatar.
 *
 * The sizes are the ones Roblox documents (front and back of the torso 128 x 128, its sides 64 x 128, its top and
 * bottom 128 x 64; each face of a limb 64 x 128, its top and bottom 64 x 64). The positions are those of the template
 * file Roblox publishes, with a 2-pixel gap between neighbouring faces: Roblox's page could not be opened from the build
 * machine on 2026-12-10, so they were checked against what a web search of that day showed of it and of guides that
 * quote it (the torso front at 231, 74; the limbs' fronts at 217 and 308, 355; their tops at 289 and bottoms at 485).
 *
 * This is the only copy of the layout: the clothing maker's renderer (src/ai/compose.ts composeClothing), the blank
 * templates of the free page (scripts/draw-roblox-templates.ts) and their tests read it from here.
 */
import { AI_CLOTHING } from '../config';

/** The body parts of the template: the torso, and the avatar's right and left arm (a shirt) or leg (pants). */
export type TemplatePart = 'torso' | 'right' | 'left';
/** The faces of a part, as the avatar wears it. */
export type TemplateFace = 'front' | 'back' | 'left' | 'right' | 'up' | 'down';

export interface TemplateRegion {
  part: TemplatePart;
  face: TemplateFace;
  x: number;
  y: number;
  width: number;
  height: number;
}

const region = (part: TemplatePart, face: TemplateFace, x: number, y: number, width: number, height: number): TemplateRegion => ({ part, face, x, y, width, height });

/** The template's canvas: 585 x 559 (AI_CLOTHING.template). */
export const TEMPLATE_SIZE = AI_CLOTHING.template;

/** The 18 regions: 6 faces of the torso and 6 of each limb, left to right and top to bottom within each part. */
export const TEMPLATE_REGIONS: readonly TemplateRegion[] = [
  // The torso: its top, then its right side, front, left side and back in a row, then its bottom.
  region('torso', 'up', 231, 8, 128, 64),
  region('torso', 'right', 165, 74, 64, 128),
  region('torso', 'front', 231, 74, 128, 128),
  region('torso', 'left', 361, 74, 64, 128),
  region('torso', 'back', 427, 74, 128, 128),
  region('torso', 'down', 231, 204, 128, 64),
  // The avatar's right arm or leg (bottom left): its top over its front, then left, back, right and front, then its bottom.
  region('right', 'up', 217, 289, 64, 64),
  region('right', 'left', 19, 355, 64, 128),
  region('right', 'back', 85, 355, 64, 128),
  region('right', 'right', 151, 355, 64, 128),
  region('right', 'front', 217, 355, 64, 128),
  region('right', 'down', 217, 485, 64, 64),
  // The avatar's left arm or leg (bottom right): its top over its front, then front, left, back and right, then its bottom.
  region('left', 'up', 308, 289, 64, 64),
  region('left', 'front', 308, 355, 64, 128),
  region('left', 'left', 374, 355, 64, 128),
  region('left', 'back', 440, 355, 64, 128),
  region('left', 'right', 506, 355, 64, 128),
  region('left', 'down', 308, 485, 64, 64),
];

/** Whether the pixel at (x, y) (whole pixels from the top left) lies in a region of the template. */
export function inTemplate(x: number, y: number): boolean {
  return TEMPLATE_REGIONS.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
}

/** The region where the Free plan's mark goes on a clothing design: the back of the torso, where it shows on the avatar. */
export const MARK_REGION: TemplateRegion = TEMPLATE_REGIONS.find((r) => r.part === 'torso' && r.face === 'back')!;
