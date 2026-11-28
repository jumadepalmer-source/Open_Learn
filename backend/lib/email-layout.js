// Email HTML intentionally uses fluid presentation tables and inline styles.
// The small-screen and dark-mode rules enhance clients that support them.
export const escapeEmailHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
export function emailPreviewTheme(html, theme) {
  return html.replace(
    "@media(prefers-color-scheme:dark)",
    theme === "dark" ? "@media all" : "@media not all",
  );
}
export function emailSubject(value) {
  return String(value ?? "")
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, 200);
}
export function emailOrigin(env = process.env) {
  const url = new URL(env.APP_URL || "http://localhost:3000");
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Email links require an HTTP(S) platform origin.");
  return url.origin;
}
export function emailUrl(path, env = process.env) {
  if (typeof path !== "string" || /[\u0000-\u0020\u007f\\]/.test(path))
    throw new Error("Invalid email destination.");
  const origin = emailOrigin(env),
    url = new URL(path, origin);
  if (url.origin !== origin || url.username || url.password)
    throw new Error("Email actions must remain on the learning platform.");
  return url.href;
}
const text = (value) => String(value ?? "").replace(/\u0000/g, "");
function paragraph(value) {
  return `<p class="email-copy" style="margin:0 0 19px;color:#475569;font-size:16px;line-height:27px;word-wrap:break-word;overflow-wrap:anywhere;word-break:break-word;">${escapeEmailHtml(value).replace(/\r?\n/g, "<br>")}</p>`;
}
function detailRows(details) {
  return details
    .filter(
      (item) =>
        item.value !== undefined &&
        item.value !== null &&
        String(item.value) !== "",
    )
    .map(
      (item) =>
        `<tr><td class="email-detail-label" width="116" valign="top" style="padding:9px 12px 9px 0;color:#64748b;font-size:13px;line-height:23px;font-weight:600;vertical-align:top;">${escapeEmailHtml(item.label)}</td><td class="email-detail-value" valign="top" style="padding:9px 0;color:#1e293b;font-size:14px;line-height:23px;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;">${escapeEmailHtml(item.value)}</td></tr>`,
    )
    .join("");
}
export function renderTransactionalEmail({
  title,
  preheader,
  eyebrow = "YOUR LEARNING, TOGETHER",
  greeting,
  paragraphs = [],
  details = [],
  callout,
  action,
  note,
  preferences = false,
  resource,
  env = process.env,
}) {
  const origin = emailOrigin(env),
    href = action ? emailUrl(action.href, env) : null;
  const logoUrl = emailUrl("/brand/openlearn-logo.png", env),
    supportUrl = emailUrl("/contact", env),
    privacyUrl = emailUrl("/privacy", env),
    preferencesUrl = emailUrl("/dashboard/profile", env);
  const preview = text(preheader || paragraphs[0] || title).slice(0, 220),
    heading = text(title);
  const resourceHtml = resource
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-resource" bgcolor="#f4f7fc" style="width:100%;table-layout:fixed;background-color:#f4f7fc;border:1px solid #e0e7f2;border-radius:13px;margin:5px 0 25px;"><tr><td style="padding:20px;"><p style="margin:0 0 8px;color:#1e3a8a;font-size:11px;line-height:19px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">${escapeEmailHtml(resource.label || "LEARNING RESOURCE")}</p><h2 class="email-resource-title" style="margin:0;color:#172033;font-size:20px;line-height:29px;font-weight:700;word-break:break-word;overflow-wrap:anywhere;">${escapeEmailHtml(resource.title)}</h2>${resource.description ? `<p class="email-copy" style="margin:11px 0 0;color:#475569;font-size:14px;line-height:25px;word-break:break-word;overflow-wrap:anywhere;">${escapeEmailHtml(resource.description)}</p>` : ""}${resource.fileName ? `<p class="email-filename" style="margin:16px 0 0;color:#334155;font-size:12px;line-height:23px;word-break:break-word;overflow-wrap:anywhere;"><span style="display:inline-block;margin:0 6px 2px 0;padding:1px 6px;border:1px solid #cbd5e1;border-radius:5px;color:#1e3a8a;font-size:10px;line-height:17px;font-weight:700;">${escapeEmailHtml(resource.extension || "FILE")}</span>${escapeEmailHtml(resource.fileName)}</p>` : ""}</td></tr></table>`
    : "";
  const calloutHtml = callout
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-callout" bgcolor="#f8fafc" style="width:100%;table-layout:fixed;background-color:#f8fafc;border-left:3px solid #1e3a8a;border-radius:4px;margin:4px 0 24px;"><tr><td style="padding:16px 18px;"><p class="email-detail-value" style="margin:0 0 6px;color:#172033;font-size:13px;line-height:22px;font-weight:700;">${escapeEmailHtml(callout.label || "A note for you")}</p><p class="email-copy" style="margin:0;color:#475569;font-size:14px;line-height:25px;word-break:break-word;overflow-wrap:anywhere;">${escapeEmailHtml(callout.text).replace(/\r?\n/g, "<br>")}</p></td></tr></table>`
    : "";
  const actionHtml = action
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;margin:7px 0 23px;"><tr><td align="left"><table role="presentation" cellpadding="0" cellspacing="0" class="email-button-table" style="max-width:100%;"><tr><td align="center" bgcolor="#1c397d" style="background-color:#1c397d;border-radius:10px;mso-padding-alt:15px 23px;"><a class="email-button" data-email-action="primary" href="${escapeEmailHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;box-sizing:border-box;max-width:100%;border:1px solid #1c397d;border-radius:10px;padding:14px 22px;color:#ffffff!important;font-size:15px;line-height:23px;font-weight:700;text-align:center;text-decoration:none;word-break:break-word;overflow-wrap:anywhere;">${escapeEmailHtml(action.label)}</a></td></tr></table></td></tr></table>`
    : "";
  const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeEmailHtml(heading)} | OpenLearn</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0;mso-table-rspace:0}table{border-collapse:collapse}img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}body{width:100%!important;margin:0!important;padding:0!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}.email-body p,.email-body h1,.email-body h2{overflow-wrap:anywhere;word-break:break-word}.email-fallback a{overflow-wrap:anywhere;word-break:break-all}.email-footer a{color:#475569;text-decoration:underline}@media only screen and (max-width:620px){.email-outer{padding:20px 12px!important}.email-brand{padding:0 8px 23px!important}.email-body{padding:30px 24px!important}.email-title{font-size:27px!important;line-height:35px!important}.email-footer{padding:24px 14px!important}.email-button-table{width:100%!important}.email-button{display:block!important;width:100%!important;padding:14px 13px!important}.email-detail-label{width:96px!important}.email-detail-value{font-size:13px!important}.email-eyebrow{letter-spacing:1.1px!important}}@media only screen and (max-width:360px){.email-outer{padding:16px 8px!important}.email-body{padding:27px 20px!important}.email-title{font-size:25px!important;line-height:33px!important}.email-detail-label,.email-detail-value{display:block!important;width:100%!important;padding:3px 0!important}.email-detail-value{padding-bottom:10px!important}}@media(prefers-color-scheme:dark){body,.email-background{background-color:#101722!important}.email-card{background-color:#192230!important;border-color:#344154!important}.email-title,.email-resource-title,.email-detail-value,.email-brand-name{color:#eef3fc!important}.email-copy{color:#ccd5e4!important}.email-muted,.email-detail-label,.email-footer,.email-footer p{color:#b3bfd2!important}.email-footer a,.email-fallback a{color:#b6cbff!important}.email-resource,.email-callout{background-color:#222e41!important;border-color:#3c4c67!important}.email-filename{color:#c8d6ec!important}.email-eyebrow{color:#b6cbff!important}.email-divider{border-color:#344154!important}}
</style></head>
<body class="email-background" style="margin:0;padding:0;background-color:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#172033;"><div style="display:none!important;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;" aria-hidden="true">${escapeEmailHtml(preview)}${"&#8204;&nbsp;".repeat(18)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-background" bgcolor="#f4f6fa" style="width:100%;table-layout:fixed;background-color:#f4f6fa;"><tr><td class="email-outer" align="center" style="padding:38px 20px;"><!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]--><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-shell" style="width:100%;max-width:600px;table-layout:fixed;"><tr><td class="email-brand" style="padding:0 6px 25px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="64" style="width:64px;vertical-align:middle;"><img src="${escapeEmailHtml(logoUrl)}" alt="OpenLearn" width="44" height="44" style="display:block;width:44px;height:44px;object-fit:contain;background-color:#ffffff;border-radius:50%;padding:0;"></td><td class="email-brand-name" style="color:#172033;font-size:21px;line-height:29px;font-weight:700;letter-spacing:-.6px;vertical-align:middle;">OpenLearn<span style="color:#3b6ed4;">.</span></td></tr></table></td></tr><tr><td class="email-card" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e0e6ee;border-radius:18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;"><tr><td class="email-body" style="padding:38px 40px 34px;"><p class="email-eyebrow" style="margin:0 0 17px;color:#1e3a8a;font-size:10px;line-height:18px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;">${escapeEmailHtml(eyebrow)}</p><h1 class="email-title" style="margin:0 0 23px;color:#172033;font-size:32px;line-height:41px;font-weight:700;letter-spacing:-.8px;">${escapeEmailHtml(heading)}</h1>${greeting ? paragraph(greeting) : ""}${paragraphs.map(paragraph).join("")}${resourceHtml}${details.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;margin:0 0 21px;">${detailRows(details)}</table>` : ""}${calloutHtml}${actionHtml}${note ? `<p class="email-muted" style="margin:0;color:#64748b;font-size:13px;line-height:23px;word-break:break-word;overflow-wrap:anywhere;">${escapeEmailHtml(note).replace(/\r?\n/g, "<br>")}</p>` : ""}${action ? `<div class="email-fallback email-divider" style="border-top:1px solid #e6ebf2;margin-top:25px;padding-top:20px;"><p class="email-muted" style="margin:0 0 6px;color:#64748b;font-size:11px;line-height:20px;">If the button does not open, copy this link into your browser:</p><p style="margin:0;font-size:11px;line-height:20px;word-break:break-all;overflow-wrap:anywhere;"><a data-email-action="fallback" href="${escapeEmailHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:#1e3a8a;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">${escapeEmailHtml(href)}</a></p></div>` : ""}</td></tr></table></td></tr><tr><td align="center" class="email-footer" style="padding:25px 20px;color:#64748b;font-size:11px;line-height:22px;word-break:break-word;overflow-wrap:anywhere;"><p style="margin:0 0 6px;font-weight:700;">A little learning, every day.</p><p style="margin:0 0 10px;">${preferences ? `You enabled resource emails in your OpenLearn profile.<br><a href="${escapeEmailHtml(preferencesUrl)}" style="color:#475569;">Manage your email preferences</a>` : "This message relates to your OpenLearn account or a request you made."}</p><p style="margin:0;"><a href="${escapeEmailHtml(supportUrl)}" style="color:#475569;">Contact us</a><span aria-hidden="true">&nbsp; · &nbsp;</span><a href="${escapeEmailHtml(privacyUrl)}" style="color:#475569;">Privacy</a></p></td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  const plain = [
    heading,
    greeting,
    ...paragraphs,
    resource
      ? [
          resource.label,
          resource.title,
          resource.description,
          resource.fileName,
        ]
          .filter(Boolean)
          .join("\n")
      : null,
    details.length
      ? details
          .filter(
            (item) =>
              item.value !== undefined &&
              item.value !== null &&
              String(item.value) !== "",
          )
          .map((item) => `${item.label}: ${item.value}`)
          .join("\n")
      : null,
    callout ? `${callout.label || "A note for you"}\n${callout.text}` : null,
    action ? `${action.label}: ${href}` : null,
    note,
    preferences ? `Manage your email preferences: ${preferencesUrl}` : null,
    `OpenLearn · A little learning, every day.\nContact us: ${supportUrl}\nPrivacy: ${privacyUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { text: plain, html };
}
