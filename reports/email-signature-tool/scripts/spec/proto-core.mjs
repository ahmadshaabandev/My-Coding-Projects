// Prototype of the signature builder used for the spec's experiments (reference for lane 1; not production code).
export const FONTS = {
  arial: 'Arial,Helvetica,sans-serif',
  verdana: 'Verdana,Geneva,sans-serif',
  tahoma: 'Tahoma,Geneva,sans-serif',
  trebuchet: "'Trebuchet MS',Arial,sans-serif",
  georgia: "Georgia,'Times New Roman',serif",
  courier: "'Courier New',Courier,monospace",
};
export const SIZES = { small: [12, 16], medium: [13, 18], large: [14, 20] };
export const BADGES = { linkedin: 'in', x: 'X', facebook: 'fb', instagram: 'ig', youtube: 'yt', github: 'gh', tiktok: 'tt', whatsapp: 'wa' };
export const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escAttr = (s) => escText(s).replace(/"/g, '&quot;');
const TABLE = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">';
const a = (href, label, color, underline, blank) => {
  const st = `color:${color};text-decoration:${underline ? 'underline' : 'none'};`;
  return `<a href="${escAttr(href)}"${blank ? ' target="_blank"' : ''} style="${st}"><span style="${st}">${escText(label)}</span></a>`;
};
const multiline = (s) => escText(s).replace(/\n/g, '<br>');
export function buildSignature(d, o) {
  const [fs, lh] = SIZES[o.size];
  const stack = FONTS[o.font];
  const FS = `font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;color:${o.text};`;
  const sep = `<span style="color:${o.muted};">&nbsp;|&nbsp;</span>`;
  const name = `<span style="font-size:${fs + 2}px;font-weight:bold;color:${o.accent};">${escText(d.name)}</span>`;
  const role = [d.title, d.company].filter(Boolean).join(', ');
  const roleHtml = role ? `<span style="color:${o.muted};">${escText(role)}</span>` : '';
  const phone = d.phone ? (d.phone.href ? a(d.phone.href, d.phone.text, o.text, false, false) : escText(d.phone.text)) : '';
  const email = d.email ? a('mailto:' + d.email, d.email, o.text, false, false) : '';
  const web = d.website ? a(d.website.href, d.website.label, o.accent, true, true) : '';
  const addr = d.address ? (d.mapUrl ? a(d.mapUrl, d.address, o.text, false, true) : multiline(d.address)) : '';
  const socialText = d.social.length && o.socialStyle === 'text' ? d.social.map((s) => a(s.href, s.label, o.accent, false, true)).join(sep) : '';
  const cta = d.cta && d.cta.style === 'link' ? `<span style="font-weight:bold;">${a(d.cta.href, d.cta.text, o.accent, true, true)}</span>` : '';
  const spacer = (n, h) => `<tr><td colspan="${n}" height="${h}" style="height:${h}px;font-size:1px;line-height:1px;">&nbsp;</td></tr>`;
  let after = '';
  if (d.cta && d.cta.style === 'button') {
    after += `${TABLE}${spacer(1, 8)}<tr><td bgcolor="${o.accent}" style="background-color:${o.accent};padding:6px 12px;font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;font-weight:bold;">${a(d.cta.href, d.cta.text, '#ffffff', false, true)}</td></tr></table>`;
  }
  if (d.social.length && o.socialStyle === 'badge') {
    const cells = d.social.map((s) => `<td width="22" height="22" align="center" valign="middle" bgcolor="${o.accent}" style="width:22px;height:22px;background-color:${o.accent};font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:22px;mso-line-height-rule:exactly;font-weight:bold;">${a(s.href, s.badge, '#ffffff', false, true)}</td>`);
    const gap = '<td width="6" style="width:6px;font-size:1px;line-height:1px;">&nbsp;</td>';
    after += `${TABLE}${spacer(cells.length * 2 - 1, 8)}<tr>${cells.join(gap)}</tr></table>`;
  }
  let img = '';
  if (d.image && o.template !== 'compact') {
    const im = d.image;
    if (im.src) {
      const tag = `<img src="${escAttr(im.src)}" width="${im.width}" height="${im.height}" alt="${escAttr(im.alt)}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${im.width}px;height:${im.height}px;font-family:${stack};font-size:12px;line-height:14px;color:${o.muted};">`;
      img = im.linkHref ? `<a href="${escAttr(im.linkHref)}" target="_blank" style="text-decoration:none;">${tag}</a>` : tag;
    } else {
      img = `<span style="font-family:${stack};font-size:11px;line-height:14px;color:${o.muted};">[Put your picture here]</span>`;
    }
  }
  const join = (parts) => parts.filter(Boolean).join('<br>');
  const contactLine = [phone, email].filter(Boolean).join(sep);
  let rows = '';
  let cols = 1;
  if (o.template === 'side') {
    cols = img ? 2 : 1;
    rows = `<tr>${img ? `<td valign="top" style="padding:0 12px 0 0;vertical-align:top;">${img}</td>` : ''}<td valign="top" style="padding:0;vertical-align:top;${FS}">${join([name, roleHtml, contactLine, web, addr, socialText, cta])}${after}</td></tr>`;
  } else if (o.template === 'stacked') {
    rows = `${img ? `<tr><td style="padding:0 0 8px 0;">${img}</td></tr>` : ''}<tr><td style="padding:0;${FS}">${join([name, roleHtml, contactLine, web, addr, socialText, cta])}${after}</td></tr>`;
  } else if (o.template === 'divider') {
    cols = img ? 3 : 2;
    rows = `<tr>${img ? `<td valign="top" style="padding:0 12px 0 0;vertical-align:top;">${img}</td>` : ''}<td valign="top" style="padding:0 12px 0 0;vertical-align:top;${FS}">${join([name, d.title ? `<span style="color:${o.muted};">${escText(d.title)}</span>` : '', d.company ? `<span style="color:${o.muted};">${escText(d.company)}</span>` : ''])}</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid ${o.accent};${FS}">${join([phone, email, web, addr, socialText, cta])}${after}</td></tr>`;
  } else if (o.template === 'bar') {
    cols = img ? 3 : 2;
    rows = `<tr><td width="4" bgcolor="${o.accent}" style="width:4px;background-color:${o.accent};font-size:1px;line-height:1px;">&nbsp;</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;${FS}">${join([name, roleHtml, contactLine, web, addr, socialText, cta])}${after}</td>${img ? `<td valign="top" style="padding:0 0 0 16px;vertical-align:top;">${img}</td>` : ''}</tr>`;
  } else if (o.template === 'compact') {
    const first = [name, roleHtml].filter(Boolean).join(sep);
    const second = [phone, email, web].filter(Boolean).join(sep);
    const text = d.social.length ? d.social.map((s) => a(s.href, s.label, o.accent, false, true)).join(sep) : '';
    rows = `<tr><td style="padding:0;${FS}">${join([first, second, text])}</td></tr>`;
  }
  if (d.disclaimer) rows += `<tr><td${cols > 1 ? ` colspan="${cols}"` : ''} style="padding:10px 0 0 0;font-family:${stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:${o.muted};">${multiline(d.disclaimer)}</td></tr>`;
  return `${TABLE}${rows}</table>`;
}
export const SAMPLE = {
  name: 'Alex Example', title: 'Sales Manager', company: 'Example Co',
  phone: { text: '+1 555 0100', href: 'tel:+15550100' }, email: 'alex@example.com',
  website: { href: 'https://example.com/', label: 'example.com' }, address: '1 Example Street, Springfield', mapUrl: '',
  social: [
    { id: 'linkedin', label: 'LinkedIn', badge: 'in', href: 'https://www.linkedin.com/in/alex-example' },
    { id: 'x', label: 'X', badge: 'X', href: 'https://x.com/alexexample' },
    { id: 'github', label: 'GitHub', badge: 'gh', href: 'https://github.com/alexexample' },
  ],
  cta: { text: 'Book a call', href: 'https://example.com/call', style: 'link' }, disclaimer: '',
  image: { src: 'https://example.com/logo-128.png', width: 64, height: 64, alt: 'Example Co', linkHref: 'https://example.com/' },
};
export const OPTIONS = { template: 'side', font: 'arial', size: 'medium', accent: '#2563eb', text: '#666666', muted: '#767676', socialStyle: 'text' };
