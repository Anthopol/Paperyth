/** Simple branded HTML email. No link tracking (it can break magic links). */
export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function baseTemplate(o: { title: string; bodyHtml: string; preheader?: string }) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(o.title)}</title></head>
<body style="margin:0;background:#f4f1ea;font-family:Georgia,'Times New Roman',serif;color:#1d1b17">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(o.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#fffdf8;border:1px solid #e2dccf;border-radius:6px">
<tr><td style="padding:20px 28px;border-bottom:1px solid #e2dccf;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#6b6457">
  Paperyth <span style="color:#a39b8b">/ ${escapeHtml(o.title)}</span>
</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">${o.bodyHtml}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e2dccf;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:11px;color:#a39b8b">
  Sent by Paperyth · turn a research idea into a cited review of real papers
</td></tr>
</table></td></tr></table></body></html>`;
}

export function button(href: string, label: string) {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:#1d1b17;color:#fffdf8;padding:10px 18px;border-radius:4px;text-decoration:none;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:13px">${escapeHtml(label)}</a></p>`;
}
