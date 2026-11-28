# Email notifications

The configured provider is **Brevo's transactional API**. Set `MAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`, `MAIL_CONTACT_RECIPIENT`, and `APP_URL` on web and worker services. A Brevo API key is not an SMTP password. The SMTP example below is an optional alternative provider.

The server IP and active sender were accepted by Brevo, and a sandbox message was accepted. The account reports transactional sending disabled; live delivery remains unverified until that account feature is activated. The admin email connection check reports this state. The queue also handles one-time student welcomes and staff invitation/application decisions. Returning Google sign-ins do not queue another welcome.

Use `npm run worker` on Railway or `npm run worker:remote` from this computer for email, document indexing, push, reminders, and cleanup. The mail-only commands below remain available when only email processing is needed. See [learning workflows](learning-workflows.md).

OpenLearn queues contact receipts, contact alerts for staff, and opted-in new-resource updates in PostgreSQL. Publishing the same resource again does not create duplicate announcements. Before delivery, the worker checks that a student is active, still opted in, and the resource is still published.

Configure these server-side values in ignored `.env` for local use, or Railway environment variables for deployment:

```dotenv
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=OpenLearn <your-sender@example.com>
MAIL_CONTACT_RECIPIENT=your-support@example.com
APP_URL=http://localhost:3000
```

Use port 465 with `SMTP_SECURE=true` for a provider that requires implicit TLS. Use the sender address authorized by your SMTP provider. `MAIL_CONTACT_RECIPIENT` can contain comma-separated support addresses; otherwise, contact alerts use active super-administrator email addresses, excluding local/test domains. Restart the web process after changing its settings.

Start a persistent delivery worker from the repository root:

```powershell
npm run mail:worker
```

For the Railway database while working on your computer:

```powershell
npm run mail:worker:remote
```

Inside Railway, run `NODE_ENV=production node backend/mail-worker.mjs` as a worker service with PostgreSQL, SMTP, and `APP_URL` settings. It does not need an HTTP domain or public TCP proxy. The web service also attempts a small delivery batch after a relevant request; keep the worker running for retries and idle periods.

Without SMTP settings, jobs remain queued and the Activity page shows that delivery needs configuration. The worker leases jobs to avoid concurrent sends, retries failures with increasing delays, and records a safe error code after a failed attempt. Five unsuccessful attempts mark a job failed. Email delivery uses normal SMTP semantics and can be retried; an interrupted provider connection cannot guarantee exactly-once delivery.

Students can turn **Email me about new resources** on or off in their profile. Contact confirmations in the UI acknowledge the saved request; they do not claim that an email has already been delivered. Staff password recovery uses the same SMTP settings.

Integration tests disable real SMTP and inject a local test transport. They verify stored jobs, opt-in filtering, duplicate prevention, retries, cancellation after opting out, and contact receipts without sending test messages to external recipients.
