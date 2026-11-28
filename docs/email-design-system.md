# Transactional email designs and verification

`backend/lib/email-layout.js` renders one shared branded layout with a fluid 600px maximum width, presentation tables, inline fallback styles, Outlook container hints, readable body copy, large actions, a hidden preheader, dark-mode styles and matching HTML/plain-text destinations. The supplied charcoal logo has its own light backing. No client script or external font is required.

`backend/lib/email-templates.js` covers student welcome, new resource, contact receipt, contact alert, staff invitation, application review alert, application receipt, approval, rejection, administrator password reset and confirmed support receipt. Password recovery now explicitly states its 30-minute single-use limit in both alternatives. Known queued messages are reconstructed at delivery so earlier layouts are replaced and recipient/account/publication/invitation/decision state is checked again. Private token links are generated only when needed. Names, messages and reviewer notes are escaped; email-header and destination validation prevent injection.

Super administrators can review all eleven examples at `/dashboard/admin/emails`, with desktop/phone widths, light/dark rendering, keyboard selection and a plain-text version. Examples contain illustrative names and inactive links. The sandboxed preview cannot send a message or open a private token.

- `node scripts/test-email-designs.mjs`: 81 installed-Chrome render cases at 320/390/760px, light/dark, inline-only fallback, long unbroken text, escaped content, action geometry, links and logo.
- `node scripts/test-mail-delivery.mjs`: all eleven designs through an actual loopback SMTP server as multipart alternatives, plus a real API-generated password-reset email. Its hashed token expires, works once, revokes sessions and retains Google Authenticator/recovery configuration. Student/suspended/unknown accounts receive the same response and do not emit a reset email. The transport refuses external recipients.
- `node scripts/test-release-additions.mjs`: owner-only gallery, mobile behavior, delivery-time checks and a controlled verified-payment receipt. Payment tests use an injected provider and never charge a card or wallet.

These checks do not prove rendering in every Gmail/Outlook client. A real-inbox check remains separate. Brevo accepts the connection and sender, but its account reports transactional sending disabled. No arbitrary real recipient was emailed during testing.

Design references: [Brevo mobile guidance](https://help.brevo.com/hc/en-us/articles/360017383919-Optimize-your-email-design-for-mobile-devices-mobile-responsive), [Brevo transactional guidance](https://help.brevo.com/hc/en-us/articles/10741760560914-Best-practices-for-transactional-emails), and [Litmus presentation-table guidance](https://www.litmus.com/blog/email-design-with-html-tables).
