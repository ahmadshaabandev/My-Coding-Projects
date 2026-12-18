// Final-spec prototype of the builder (reference for lane 1). Differences from spec/proto-core.mjs:
// no final semicolon in style attributes; phone labels; the extra line; the "boxes" social style;
// badge labels Li X Fb Ig Yt Gh Tt Wa with a title on the link; a marker without line-height; U+00A0 written as &nbsp;.
export const FONTS = {
  arial: 'Arial,Helvetica,sans-serif', verdana: 'Verdana,Geneva,sans-serif', tahoma: 'Tahoma,Geneva,sans-serif',
  trebuchet: "'Trebuchet MS',Arial,sans-serif", georgia: "Georgia,'Times New Roman',serif", courier: "'Courier New',Courier,monospace",
};
export const SIZES = { small: [12, 16], medium: [13, 18], large: [14, 20] };
export const BOXES_PER_ROW = 3;
export const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
export const escAttr = (s) => escText(s).replace(/"/g, '&quot;');
const TABLE = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">';
const a = (href, label, color, underline, blank, title) => {
  const st = `color:${color};text-decoration:${underline ? 'underline' : 'none'}`;
  return `<a href="${escAttr(href)}"${blank ? ' target="_blank"' : ''}${title ? ` title="${escAttr(title)}"` : ''} style="${st}"><span style="${st}">${escText(label)}</span></a>`;
};
const multiline = (s) => escText(s).replace(/\n/g, '<br>');
function parts(d, o, preview) {
  const [fs, lh] = SIZES[o.size];
  const stack = FONTS[o.font];
  const href = (h) => (preview ? '#' : h);
  const link = (h, label, color, underline, blank, title) => {
    const html = a(href(h), label, color, underline, preview ? false : blank, title);
    return preview ? html.replace('<a ', '<a tabindex="-1" ') : html;
  };
  const FS = `font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;color:${o.text}`;
  const sep = `<span style="color:${o.muted}">&nbsp;|&nbsp;</span>`;
  const muted = (s) => `<span style="color:${o.muted}">${escText(s)}</span>`;
  const name = `<span style="font-size:${fs + 2}px;font-weight:bold;color:${o.accent}">${escText(d.name)}</span>`;
  const role = [d.title, d.company].filter(Boolean).join(', ');
  const plabel = (l) => (l ? `<span style="color:${o.muted}">${escText(l)}&nbsp;</span>` : '');
  const tel = (p) => (p ? plabel(p.label) + (p.href ? link(p.href, p.text, o.text, false, false) : escText(p.text)) : '');
  const phone = tel(d.phone); const mobile = tel(d.mobile);
  const email = d.email ? link(d.email.href, d.email.text, o.text, false, false) : '';
  const web = d.website ? link(d.website.href, d.website.label, o.accent, true, true) : '';
  const addr = d.address ? (d.mapUrl ? link(d.mapUrl, d.address.replace(/\n/g, ', '), o.text, false, true) : multiline(d.address)) : '';
  const style = o.template === 'compact' ? 'text' : o.socialStyle;
  const socialText = d.social.length && style === 'text' ? d.social.map((s) => link(s.href, s.name, o.accent, false, true)).join(sep) : '';
  const cta = d.cta && d.cta.style === 'link' && o.template !== 'compact' ? `<span style="font-weight:bold">${link(d.cta.href, d.cta.text, o.accent, true, true)}</span>` : '';
  const spacer = (n, h) => `<tr><td${n > 1 ? ` colspan="${n}"` : ''} height="${h}" style="height:${h}px;font-size:1px;line-height:1px">&nbsp;</td></tr>`;
  const gap = '<td width="6" style="width:6px;font-size:1px;line-height:1px">&nbsp;</td>';
  let after = '';
  if (d.cta && d.cta.style === 'button' && o.template !== 'compact') {
    after += `${TABLE}${spacer(1, 8)}<tr><td bgcolor="${o.accent}" style="background-color:${o.accent};padding:6px 12px;font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;font-weight:bold">${link(d.cta.href, d.cta.text, '#ffffff', false, true)}</td></tr></table>`;
  }
  if (d.social.length && style === 'badge') {
    const cells = d.social.map((s) => `<td width="22" height="22" align="center" valign="middle" bgcolor="${o.accent}" style="width:22px;height:22px;background-color:${o.accent};font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:22px;mso-line-height-rule:exactly;font-weight:bold">${link(s.href, s.badge, '#ffffff', false, true, s.name)}</td>`);
    after += `${TABLE}${spacer(cells.length * 2 - 1, 8)}<tr>${cells.join(gap)}</tr></table>`;
  }
  if (d.social.length && style === 'boxes') {
    const cells = d.social.map((s) => `<td style="border:1px solid ${o.accent};padding:2px 8px;font-family:${stack};font-size:${fs - 1}px;line-height:${lh}px;mso-line-height-rule:exactly">${link(s.href, s.name, o.accent, false, true)}</td>`);
    for (let i = 0; i < cells.length; i += BOXES_PER_ROW) {
      const row = cells.slice(i, i + BOXES_PER_ROW);
      after += `${TABLE}${spacer(row.length * 2 - 1, i === 0 ? 8 : 6)}<tr>${row.join(gap)}</tr></table>`;
    }
  }
  let img = '';
  if (d.image && o.template !== 'compact') {
    const im = d.image;
    if (im.src) {
      const tag = `<img src="${escAttr(im.src)}" width="${im.width}" height="${im.height}" alt="${escAttr(im.alt)}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${im.width}px;height:${im.height}px;font-family:${stack};font-size:12px;line-height:14px;color:${o.muted}">`;
      img = im.linkHref ? `<a href="${escAttr(href(im.linkHref))}"${preview ? ' tabindex="-1"' : ' target="_blank"'} style="text-decoration:none">${tag}</a>` : tag;
    } else {
      img = `<span style="font-family:${stack};font-size:11px;color:${o.muted}">${escText(im.marker)}</span>`;
    }
  }
  return { fs, lh, stack, FS, sep, muted, name, role, phone, mobile, email, web, addr, socialText, cta, after, img };
}
function assemble(d, o, preview) {
  const p = parts(d, o, preview);
  const join = (list) => list.filter(Boolean).join('<br>');
  const roleHtml = p.role ? p.muted(p.role) : '';
  const extra = d.extra && o.template !== 'compact' ? p.muted(d.extra) : '';
  const contact = [p.phone, p.mobile, p.email].filter(Boolean).join(p.sep);
  let rows = ''; let cols = 1;
  const main = join([p.name, roleHtml, extra, contact, p.web, p.addr, p.socialText, p.cta]) + p.after;
  if (o.template === 'side') {
    cols = p.img ? 2 : 1;
    rows = `<tr>${p.img ? `<td valign="top" style="padding:0 12px 0 0;vertical-align:top">${p.img}</td>` : ''}<td valign="top" style="padding:0;vertical-align:top;${p.FS}">${main}</td></tr>`;
  } else if (o.template === 'stacked') {
    rows = `${p.img ? `<tr><td style="padding:0 0 8px 0">${p.img}</td></tr>` : ''}<tr><td style="padding:0;${p.FS}">${main}</td></tr>`;
  } else if (o.template === 'divider') {
    cols = p.img ? 3 : 2;
    rows = `<tr>${p.img ? `<td valign="top" style="padding:0 12px 0 0;vertical-align:top">${p.img}</td>` : ''}<td valign="top" style="padding:0 12px 0 0;vertical-align:top;${p.FS}">${join([p.name, d.title ? p.muted(d.title) : '', d.company ? p.muted(d.company) : '', extra])}</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid ${o.accent};${p.FS}">${join([p.phone, p.mobile, p.email, p.web, p.addr, p.socialText, p.cta])}${p.after}</td></tr>`;
  } else if (o.template === 'bar') {
    cols = p.img ? 3 : 2;
    rows = `<tr><td width="4" bgcolor="${o.accent}" style="width:4px;background-color:${o.accent};font-size:1px;line-height:1px">&nbsp;</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;${p.FS}">${main}</td>${p.img ? `<td valign="top" style="padding:0 0 0 16px;vertical-align:top">${p.img}</td>` : ''}</tr>`;
  } else if (o.template === 'compact') {
    rows = `<tr><td style="padding:0;${p.FS}">${join([[p.name, roleHtml].filter(Boolean).join(p.sep), [p.phone, p.mobile, p.email, p.web].filter(Boolean).join(p.sep), p.socialText])}</td></tr>`;
  }
  if (d.disclaimer) rows += `<tr><td${cols > 1 ? ` colspan="${cols}"` : ''} style="padding:10px 0 0 0;font-family:${p.stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:${o.muted}">${multiline(d.disclaimer)}</td></tr>`;
  return `${TABLE}${rows}</table>`;
}
export const buildSignature = (d, o) => (d.name ? assemble(d, o, false) : '');
export const buildPreview = (d, o, previewSrc) => {
  if (!d.name) return '';
  const ok = typeof previewSrc === 'string' && /^(blob:|data:image\/(png|jpeg);base64,)/.test(previewSrc);
  const image = d.image ? { ...d.image, src: ok ? previewSrc : null } : null;
  return assemble({ ...d, image }, o, true);
};
const SOC = [
  { id: 'linkedin', name: 'LinkedIn', badge: 'Li', href: 'https://www.linkedin.com/in/alex-example' },
  { id: 'x', name: 'X', badge: 'X', href: 'https://x.com/alexexample' },
  { id: 'github', name: 'GitHub', badge: 'Gh', href: 'https://github.com/alexexample' },
];
export const SMALL = {
  name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: '',
  phone: { label: '', text: '+1 555 0100', href: 'tel:+15550100' }, mobile: null, email: { text: 'alex@example.com', href: 'mailto:alex@example.com' },
  website: { href: 'https://example.com/', label: 'example.com' }, address: '', mapUrl: null,
  social: SOC.slice(0, 2), cta: null, disclaimer: '',
  image: { src: 'https://example.com/logo-128.png', width: 64, height: 64, alt: 'Example Co', linkHref: 'https://example.com/', marker: '[Put your picture here]' },
};
export const FULL = { ...SMALL, address: '1 Example Street, Springfield', social: SOC, cta: { text: 'Book a call', href: 'https://example.com/call', style: 'button' }, disclaimer: 'This email is for the person it is addressed to.' };
export const OPTIONS = { template: 'side', font: 'arial', size: 'medium', accent: '#2563eb', text: '#666666', muted: '#767676', socialStyle: 'text' };
