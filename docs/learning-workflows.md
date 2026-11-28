# Learning workflows and verification

OpenLearn keeps the original navy palette. Dashboard and navbar content share a centered 1210px maximum width, about 10% narrower at a 1920px desktop viewport. Smaller viewports, including those produced by browser zoom, use most of the available width without a sudden breakpoint jump. Cyiper is on the **left**, following the latest requested placement. Resource views include cards, compact grids, and lists. Skeletons use a moving wave and respect reduced-motion preferences.

## Sign-in and staff security

`/login` offers Student and Administrator choices. Students continue at `/student/login` through Google's account picker; administrators use `/admin/login`. The student's verified Google picture is displayed wherever available, with initials as a fallback.

Administrators connect **Google Authenticator** from **Security → Connect Google Authenticator**. Confirm the account password, scan the QR in Google Authenticator, and enter its six-digit OpenLearn code. Save the one-time recovery codes separately. Future sign-ins require the password and a fresh authenticator code; a recovery code is a backup. Secrets are encrypted with a separate `MFA_ENCRYPTION_KEY`. Codes cannot be reused, attempts are limited, and security changes revoke previous sessions. Set a stable 32-byte base64 encryption key on the web and worker services; preserve it across deployments.

Staff invitations have assigned responsibilities, subject scope, and expiration. An invitation recipient creates their own profile and password, then waits for an authorized administrator to approve it. No sign-in session or active account access is granted during submission. API permissions remain authoritative even if somebody opens a restricted route directly.

## Documents, exams, and video

Staff can publish notes, revision material, assignments, mock exams, predicted exams, videos, documents, and images. Metadata includes grade, subject, curriculum, course, topic, subtopic, target group, learning category, objectives, optional exam duration/marks/year, and assignment deadline. Documents and images support 20 MB; MP4/WebM videos support 100 MB. Video previews support authenticated byte-range requests for seeking. Students can filter, save, open, report, and rate resources.

The repeatable seed now publishes twelve original university resources: six bachelor's and six master's resources across mathematics, statistics and engineering, with Word notes, PDF practice papers, Excel labs and PowerPoint slides. Known school orientation examples are replaced transactionally; unrelated uploaded resources remain intact. MP4/WebM support remains available for administrators' own videos.

## Search and Cyiper knowledge

Search adapts the owner's Multiplayer Help Center pattern: normalized terms, filler-word removal, title/metadata ranking, matching excerpts, highlighted suggestions, and keyboard selection. `grade 10 resources` searches grade metadata. Subjects, courses, topics, document text, and file formats are discoverable without knowing an exact filename. Student preferences persist in PostgreSQL and can be applied to library filters.

The Python service extracts PDF pages, Word paragraphs/tables, PowerPoint slides, Excel sheets, CSV rows, text/Markdown, VTT/SRT captions, and safe public linked pages. It splits sections and requests **real Gemini embeddings** with LangChain. PostgreSQL stores the extracted document chunks and 768-dimensional vectors. Retrieval combines scoped vector similarity and text search; the server supplies only authorized material to LangGraph. Source cards are enriched from server-verified filenames and MIME types. Source excerpts preserve page/slide/sheet locations. The current small-library implementation uses exact similarity over PostgreSQL arrays and GIN text indexes; larger installations should benchmark and introduce an indexed vector extension when needed.

Videos and scanned images require an administrator-provided transcript or written content for grounded Q&A. Cyiper does not pretend to read missing captions or inaccessible links. The indexing worker retries transient failures and invalidates old chunks after relevant edits. Administrators can retry processing from resource management. Backend execution stages report actual elapsed time; token rates appear only when the provider returns usage.

**Conversation transcripts are not stored in PostgreSQL.** Hosted services use encrypted Redis snapshots scoped to the current login session, with a 30-minute idle TTL, deletion on sign-out/revocation and cancellation of in-flight replies. This works across separate Vercel functions. Single-process local development can use bounded process memory. Hosted conversations fail closed if Redis is unavailable. LangSmith tracing stays disabled; document text and embeddings remain persistent. Provider-side retention is governed by Gemini's own policies.

Voice input uses real microphone samples for the waveform and MediaRecorder for the recording. Users can pause, resume, finish, review/edit the Gemini transcript, insert it, or discard it. No message is sent automatically, and recordings are not written to platform storage.

Cyiper now uses compact icon/name links inside its Markdown response; unmentioned resources appear as short rows rather than repeated oversized cards. File types come from server-verified metadata. The expand control is removed. Short display buffers smooth provider bursts without altering the answer or inventing a generation speed, and Stop preserves already received text. Inline and display equations use KaTeX with accessible MathML; untrusted TeX cannot enable trusted HTML/URL commands.

Staff can upload an optional private S3 profile photo during invitation acceptance and update/remove it after approval. Images are limited, decoded, resized and stripped of metadata before storage. Students retain their Google photos. The profile security link is available to both administrator roles. Feedback authors can remove their own messages, and authorized staff moderate only the feedback in their scope.

Installed users no longer see an Installed badge or repeat installation actions. Students and staff have a visible Home link. Shared workspace footers remain after the page content at the bottom of the scroll area. The latest mobile public-page typography keeps body copy readable while tightening headings, line heights and paragraph spacing on Home/About/Contact/policy pages.

## Native push and background processing

The existing `/sw.js` handles PWA assets, push delivery, notification clicks, and a capability-token delivery receipt. It never caches private pages, APIs, or files. Permission is requested only after **Enable desktop notifications** is clicked in the overview offer or Profile. Install state and notification permission are independent. Profile settings cover blocked/unsupported states, categories, device removal, disabling all devices, and a backend **Send test notification** action. The profile links to paginated notification history retained for 90 days; the header bell is removed. Push subscriptions are encrypted and private per account/device; logout deactivates and unsubscribes the current device.

Configure `WEB_PUSH_ENABLED`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on web and worker services. Public/private VAPID pairs must match and remain stable across deployments. Never expose the private key to the frontend. The web and worker must share `MFA_ENCRYPTION_KEY`. Run a persistent worker with `npm run worker` (Railway) or `npm run worker:remote` (local connection to Railway). It independently handles email, indexing, push retries, expired subscriptions/invitations, assignment reminders, and retention cleanup. Next.js also attempts small immediate batches after eligible actions.

Real resource publication/updates, announcements, assignment deadlines, feedback replies, and saved-document readiness can create notifications. Category preferences and audience eligibility are rechecked at delivery. Native previews use generic OpenLearn wording to keep full account/document content off lock screens. Temporary provider failures retry; HTTP 404/410 unregister expired subscriptions.

## File icons

The colored PDF, Word, PowerPoint, Excel, CSV, video, image, and text icons are local copies of Microsoft's Fluent **file type** assets. Their colors are preserved and they identify actual file formats. They appear in uploads, resource cards/lists, search suggestions, attachments, and compact verified Cyiper file links. The central resolver uses validated MIME metadata and the actual filename. File icons use wave placeholders while loading and have an extension fallback if an image fails.

Sources: [Microsoft Fluent file icons](https://fluent2.microsoft.design/iconography), [official file-type mapping](https://github.com/microsoft/fluentui/blob/master/packages/react-file-type-icons/src/FileTypeIconMap.ts), [asset license](https://res-1.cdn.office.net/files/fabric/assets/microsoft_fabric_assets_license_agreement_may_2019.pdf). Attribution and a copy of the asset agreement are bundled in `public/file-icons/`.

## Checks

Run `npm test`, `npm run test:ai`, and `npm run build`. `scripts/test-platform.mjs` exercises the main browser workflows with the installed Chrome, real S3, and real Gemini. `scripts/test-admin-security.mjs` checks Google Authenticator enrollment and replay/recovery/session security. `scripts/test-learning-workflows.mjs` checks invitations, welcome deduplication, RAG, actual slide/sheet vectors, MP4 seeking, temporary-chat deletion, controlled push retries, centered responsive desktop width, left-side Cyiper, recording controls, file icons, search suggestions, and mobile layouts. Test scripts require the isolated local database and never migrate or reset Railway.

`scripts/test-native-push.mjs` obtained a genuine browser-service subscription and confirmed native notification registration plus backend receipts with the app open and all its tabs closed. The latest initial connection needed the tested retry path. Windows banner visibility was not visually inspected; iOS/macOS notification centres have not been tested. Controlled transport tests also verify encryption, retry, privacy, ownership and expired-device cleanup. See [desktop notifications](desktop-notifications.md) for event triggers and device controls.

Brevo now accepts the configured server IP and active sender. A sandbox transaction was accepted, but the account reports transactional sending disabled; live email delivery remains unverified until that account feature is activated. The admin email status screen reports this configuration state. Welcome emails are queued once using an atomic first-sign-in database flag; ordinary returning logins do not queue another welcome.

Search suggestions now share a permission-filtered memory cache instead of querying per letter; see [search caching](search-cache.md). All services and isolated test settings are configured in the [single root environment file](environment.md).
