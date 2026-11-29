# Deploy OpenLearn from GitHub

Source: [jumadepalmer-source/Open_Learn](https://github.com/jumadepalmer-source/Open_Learn). Credentials, uploads, generated clients, local databases, reports and build output are excluded from Git and container contexts.

## Services

| Service                                     | Host                  | Configuration                               |
| ------------------------------------------- | --------------------- | ------------------------------------------- |
| Next.js frontend and authenticated Node API | Vercel                | Root `/`; `vercel.json`; Node 24            |
| Python Cyiper / LangGraph / Gemini engine   | Railway               | Root `/`; `/backend/ai_engine/railway.toml` |
| Email, push, indexing and reminders worker  | Railway               | Root `/`; `/backend/railway.worker.toml`    |
| PostgreSQL and Redis                        | Railway               | Existing managed services                   |
| Resource files and staff photos             | S3-compatible storage | Existing private bucket                     |

API implementations remain in `backend/api`, with Next.js adapters in `src/app/api`. Vercel executes these APIs with the frontend. The persistent Python engine and background worker use separate containers; a Vercel build does not start those permanent processes.

## GitHub pipeline

`.github/workflows/ci.yml` runs for pushes to `main`, pull requests and manual dispatch. It installs Node 24 and Python 3.13; starts isolated PostgreSQL 17 and Redis 7; generates temporary test secrets; applies reviewed migrations; runs JavaScript/Python tests; and performs the full Python/Prisma/Next.js production build. A smoke check starts the production web app and Python engine, verifies private extraction, retrieves an encrypted conversation across independent processes and executes one real worker cycle.

Two further jobs build the AI and worker Docker images and check their executable entry points. CI requires no production credentials. The workflow database password is an isolated test fixture.

Unit-test startup disables live Redis access so controlled cache checks cannot leave a network connection open or modify a shared service. The later integration smoke step still uses the real CI PostgreSQL and Redis containers.

Vercel's Git integration deploys the imported project. Default Vercel Git deployments and GitHub checks run separately: a green Actions run does not configure a Vercel project or enforce a deployment gate. Configure required repository/deployment checks if that release policy is needed.

## 1. Railway Python engine

Create a service from this repository, keep root directory `/`, and select configuration file `/backend/ai_engine/railway.toml`. It selects `backend/ai_engine/Dockerfile` and `/health`. Generate a public HTTPS domain so Vercel can reach the engine.

Set `APP_ENV=production`, `AI_ENGINE_HOST=::`, a private `AI_SERVICE_TOKEN` of at least 32 characters, `GEMINI_API_KEY`, the account's enabled `GEMINI_MODEL`, `LLM_PROVIDER=google_genai`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-001` and optionally `AI_MAX_CONCURRENT=4`. To enable chat failover, also set a server-side `GROQ_API_KEY`; `GROQ_MODEL` defaults to `openai/gpt-oss-20b`. A configured Groq key is used only when Gemini returns an authentication, quota, rate-limit or temporary service error before streaming begins. Gemini remains required for embeddings and transcription. The engine reads Railway's injected `PORT`. Its Docker build runs `python -m backend.ai_engine.main --check`; startup runs `python -m backend.ai_engine.main`.

Only `/health` is public. Assistant, extraction, transcription and embedding endpoints require the service token. Python needs no PostgreSQL, S3 or Google OAuth secret.

## 2. Railway worker

Create another service from the same repository with root `/` and configuration file `/backend/railway.worker.toml`. It selects `backend/Dockerfile.worker`. No public domain or HTTP health check is needed. The pre-deploy command `node scripts/db-setup.mjs` applies reviewed migrations without resetting the database. Startup is `node backend/worker.mjs`.

Set `NODE_ENV=production`, the final public `APP_URL`, Railway's private `DATABASE_URL`, shared `REDIS_URL`, stable `MFA_ENCRYPTION_KEY`, AI URL/token, S3 settings, mail settings and VAPID values. Web and worker must share encryption and VAPID keys. The worker can use the engine's private Railway HTTP address; Vercel must use its public HTTPS address.

For initial setup, migrations can also run from the configured computer using `npm run db:migrate:remote`. Do not seed on every deployment.

## 3. Vercel frontend and API

1. Choose **Add New → Project**, connect GitHub and import `jumadepalmer-source/Open_Learn`.
2. Keep root `./`, framework Next.js, Node **24.x**, production branch `main`.
3. `vercel.json` supplies install `npm ci` and build `npm run build:web`. Python is built independently in its Railway container.
4. Add the following production environment values, then deploy. Use the intended project/custom domain for `APP_URL`; update it to the exact assigned origin and redeploy if it changes.
5. Future pushes trigger Vercel Git deployments. If the repository becomes private, keep the Vercel GitHub installation and commit author authorized for that repository/team.

| Variable                                   | Requirement                                                |
| ------------------------------------------ | ---------------------------------------------------------- |
| `APP_URL`                                  | Exact public HTTPS app origin, without a page path         |
| `AUTH_SECRET`                              | Existing stable independent secret, at least 32 characters |
| `MFA_ENCRYPTION_KEY`                       | Existing stable 32-byte base64 key, same on web/worker     |
| `DATABASE_URL`                             | **Public** PostgreSQL URL: use local `DATABASE_PUBLIC_URL` |
| `REDIS_URL`                                | **Public** Railway Redis TCP proxy URL                     |
| `CHAT_SESSION_STORE`                       | `redis`                                                    |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Existing web OAuth credentials                             |
| `AI_ENGINE_URL`                            | Public HTTPS Railway Python domain                         |
| `AI_SERVICE_TOKEN`                         | Same private token as Python and worker                    |
| `STORAGE_DRIVER`                           | `s3`                                                       |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`    | Existing bucket configuration; region usually `auto`       |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Existing private storage credentials                       |

Vercel cannot reach `*.railway.internal`. Use each database service's public proxy domain and **external** port: PostgreSQL maps to internal 5432; Redis maps to internal 6379. The frontend's port is unrelated.

The Vercel build checks missing variables, weak secrets, local storage and private/loopback service URLs without printing credentials. `npm run verify:deployment` checks the current environment independently; it intentionally rejects a local-development configuration.

For email, set `MAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` and `MAIL_CONTACT_RECIPIENT` on web/worker. Enable transactional sending and required network access in Brevo. Live inbox delivery remains unverified for the configured account; see [email setup](email-notifications.md).

For native notifications, set `WEB_PUSH_ENABLED=true` and matching `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` on web/worker. Keep the pair stable. Students opt in from Profile; browser/OS permission remains under their control. `BUY_ME_A_COFFEE_URL` defaults to the provider homepage until a personal link is supplied.

Production values belong in Vercel/Railway settings. Local commands share the single ignored root `.env`. Never commit that file or put private keys in `NEXT_PUBLIC_` variables. Use isolated services and a configured OAuth domain for preview deployments.

## 4. Large file transfers

Vercel limits function request/response bodies to 4.5 MB. Files above 3 MB use an expiring private S3 grant, browser-to-storage PUT, backend validation and a conditional server-side copy to an immutable final key. Only confirmed changes update PostgreSQL and invalidate caches. Documents/images still support 20 MB; MP4/WebM supports 100 MB. Grants are tied to staff member, login, resource and unchanged resource version.

On Vercel, authorized attachment requests redirect to an expiring private S3 download/preview URL; storage serves the bytes and video ranges. `DIRECT_S3_TRANSFERS=true` enables that download path on other hosts. Permission checks occur before a URL is issued.

Configure the exact final app origin in bucket CORS:

```powershell
node scripts/configure-storage.mjs --origin=https://YOUR-APP.vercel.app --apply
```

The command preserves existing rules and merges GET/PUT/HEAD access plus a one-day expiry for abandoned `pending/resources/` objects. Without `--apply`, it checks configuration. If the provider does not expose lifecycle control, set the staging-prefix expiry in its dashboard. This does not make the bucket public. Add the custom domain too if one is used.

## 5. Google and release verification

In Google Cloud's web OAuth client, add the final HTTPS origin to **Authorized JavaScript origins** and `https://YOUR-APP/api/auth/google/callback` to **Authorized redirect URIs**. Retain localhost settings for development. See [Google sign-in](google-sign-in.md).

Check Actions and both Railway logs. On the public domain, verify Google sign-in/photo, administrator sign-in and Google Authenticator, staff invitations, document/video upload, preview/download, scoped pagination, a streamed Cyiper reply and native notification navigation. Approval and publication must still respect staff permissions.

Twelve university resources already exist in the configured database. For a new empty database, privately set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, then seed once with `npm run db:seed` in Railway or `npm run db:seed:remote` from the configured computer. Reruns are idempotent and do not replace existing passwords.

## Runtime continuity

Redis shares scoped read caches; PostgreSQL is authoritative. Confirmed writes commit before invalidation. Read caching has a bounded local fallback during outages.

Hosted conversations use encrypted Redis snapshots with a 30-minute idle TTL. Separate Vercel functions can restore the same private reply. Sign-out, revocation and explicit deletion remove sessions; conversation text is never stored in PostgreSQL. Shared conversations fail closed while Redis is unavailable rather than silently switching to isolated memory.

## Official references

- [Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github)
- [Vercel function limits](https://vercel.com/docs/functions/limitations)
- [Railway monorepo/configuration paths](https://docs.railway.com/deployments/monorepo)
- [S3 CORS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/enabling-cors-examples.html)
- [AWS SDK v3 signed URLs](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/Package/-aws-sdk-s3-request-presigner/)
