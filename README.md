# OpenLearn

An educational resource platform with a student library, staff publishing tools, and Cyiper, a contextual platform assistant. The interface keeps the original app's navy palette and light/dark styling. The home page and assistant adapt the owner's Multiplayer design; dashboard statistics follow the supplied unified three-section reference.

Start at `/login` to choose Student or Administrator. Students use Google at `/student/login`, with their Google photo throughout the interface. Administrators sign in at `/admin/login`, can connect Google Authenticator from Security, and receive assigned content responsibilities. Staff accounts begin with an expiring invitation and profile review. Invitees can use a password-manager suggestion, generate a strong password in the form, or choose their own. Super administrators manage account access, notices, mail, and audits.

The homepage includes an interactive sample dashboard with local search, format filters and a left-side Cyiper preview. File-format icons match the original sample materials. PWA controls check browser installation support, invoke the native install prompt directly and offer **Open app** when a browser reports OpenLearn installed. Repeated install controls stay hidden inside the app window. Browser settings control whether the Open app link launches the installed window or a tab.

Cyiper finds resources, explains authorized document content, and helps people navigate OpenLearn. A separate Python LangGraph/Gemini service extracts documents and generates real embeddings; PostgreSQL retains the knowledge index. Chats stay in temporary session memory and clear at sign-out. The UI shows real execution timings, compact verified file links, and an Archi-style recording panel. See [learning workflows](docs/learning-workflows.md) for architecture, native push, privacy, and verification limits.

## Source layout

```text
src/app/                 Next.js pages and thin API route adapters
src/components/          Responsive UI, Cyiper panel, PWA and motion
src/lib/                 Browser API helpers
backend/api/             Authentication and application API implementations
backend/lib/             Authorization, private storage, mail and validation
backend/prisma/          PostgreSQL schema, reviewed migrations and seed
backend/ai_engine/       Independent FastAPI / LangChain / LangGraph service
backend/requirements.txt Python dependency entry point
backend/package.json    Backend JavaScript workspace dependencies
package.json            Frontend dependencies and project commands
tests/                  API boundary and Google identity tests
scripts/test-platform.mjs Installed-Chrome Playwright integration checks
scripts/test-onboarding.mjs Invitation passwords and Google fallback checks
```

The web/API server is one Next.js process. The Python AI service is a second process. Prisma and server implementations live under `backend/`; browser code does not receive database, storage, Google secret, or Gemini credentials.

## Run locally

Use Node.js 24, Python 3.11 or later (CI uses 3.13), and PostgreSQL. From the repository root:

```powershell
npm install
python -m venv .venv
.venv\Scripts\python.exe -m ensurepip --upgrade
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
Copy-Item .env.example .env
```

Fill the root `.env` with the database, storage, Gemini, mail, push, and authentication configuration. This is the only active environment file for Next.js, Prisma, the Python backend, and workers. Deployment-provided variables take precedence. Generate independent `AUTH_SECRET` and `AI_SERVICE_TOKEN` values using `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. Configure the Google client using [the setup guide](docs/google-sign-in.md).

For a dedicated PostgreSQL database:

```powershell
npm run db:migrate
npm run db:seed
```

For an isolated development database, run `npm run db:local` and keep it running. It uses persistent PGlite on `127.0.0.1:55432` and stores its separate `LOCAL_*` settings in the same root `.env`. Use `npm run dev:local` and `npm run ai:local` for that database. Test scripts select these settings explicitly and never reset Railway.

Start these in separate terminals:

```powershell
npm run ai:dev
```

```powershell
npm run dev
```

Open the URL printed by Next.js. Students use Google's popup account picker on `/student/login`. Staff use `/admin/login` with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`. The isolated database uses `LOCAL_SEED_ADMIN_EMAIL` / `LOCAL_SEED_ADMIN_PASSWORD` from that same file.

The dev command allows Next.js to choose the next available port when 3000 is occupied; use the address printed in the terminal. Stop your existing process with Ctrl+C when you want to reuse 3000. In an activated Git Bash virtual environment, use `python -m ensurepip --upgrade` once if pip is missing, then `python -m pip install -r backend/requirements.txt`.

Isolated AI uses `LOCAL_AI_ENGINE_URL` / `LOCAL_AI_ENGINE_PORT` on 8002; the normal application uses `AI_ENGINE_URL` / `AI_ENGINE_PORT` on 8001. Existing explicit settings are preserved by the local setup command.

To run against Railway and S3, use `npm run dev:railway` and `npm run ai:railway`. Both read `.env`; the web launcher selects `DATABASE_PUBLIC_URL` for connections from your computer. Default `npm run dev` also reads that file without selecting any `LOCAL_*` overrides.

`npm run build` verifies the executable Python backend, generates Prisma, and builds Next.js. `npm run build:backend` runs the Python check alone; `npm run build:web` builds only the web service for a deployment where Python has its own container. You can also execute `.venv\Scripts\python.exe backend/run_ai.py --check` or start the service with `python -m backend.ai_engine`. After a build, `npm run preview:railway` serves a production preview at port 3000.

## Resources and administration

- Create a subject and optionally levels, curricula and grades in **Categories**. Subject hierarchies reject cycles.
- In **Manage resources**, add notes, assignments, mock exams, predicted exams, written content, links, or private files. PDF, Word, PowerPoint, Excel, CSV, text, captions, and images support 20 MB; MP4/WebM video supports 100 MB with inline playback and seeking. Colored file icons identify the actual format throughout the library, search, uploads, and Cyiper.
- Draft and archived resources stay hidden from students. Publishing requires usable content and classification.
- Subject-scoped administrators can read and change only their assigned subjects. Super-administrators manage staff access and account suspension.
- Feedback and publication/account events are recorded in the database. Suspending an account or changing credentials invalidates its existing sessions.
- The repeatable seed publishes twelve original university resources: six for bachelor's study and six for master's study across mathematics, statistics and engineering. Word notes, PDF practice papers, Excel labs and PowerPoint revision slides are stored privately. The eleven known school orientation examples are replaced transactionally with per-resource audit records; other uploaded content and existing accounts are preserved. Run `node backend/prisma/seed.mjs --remote --plan` to inspect the exact replacement set.

The public site includes About us, Contact us, Terms & conditions, and Privacy pages. Contact submissions are stored in the super-administrator's Activity page. Resource-update emails are disabled by default; students choose them in their profile. Contact receipts and opted-in resource updates are written to a private email queue in the same transaction as the corresponding action. See [email setup](docs/email-notifications.md) to enable actual delivery.

## GitHub, Vercel and Railway

GitHub Actions checks JavaScript, Python, reviewed migrations, production startup and both backend containers using isolated services. Import the repository into Vercel for the frontend and Node API; deploy the Python engine and persistent worker to Railway with the supplied Docker/TOML files. See [deployment instructions](docs/deployment.md) for exact service settings, environment values, OAuth domains and S3 CORS. Vercel uses public Railway PostgreSQL/Redis endpoints; private `*.railway.internal` addresses are for Railway services only.

```powershell
npm run db:migrate:remote
npm run db:seed:remote
```

Migrations apply reviewed SQL without resetting the database. Historical migrations are retained to support databases upgraded from the original project; property-listing pages, landlord routes and rental integrations have been removed from the application.

## Verification

```powershell
npm test
npm run test:ai
npm run build
npm run test:e2e
```

The browser suite uses `playwright-core` with installed Chrome or Edge; set `CHROME_PATH` for a different executable. It starts its own production preview, requires the isolated local database and running Python service, exercises real API/storage/Gemini integrations, and removes only its own fixtures. Screenshots and the workflow report are written under ignored `test-results/`.

Dashboard tabs retain authenticated API results in session memory and refresh stale data in the background. The backend uses Redis for scoped read caching with a process-memory fallback. Confirmed writes invalidate cached data; PostgreSQL remains authoritative. Setup and verification commands are documented in [dashboard and search caching](docs/search-cache.md).

Hosted chat sessions use encrypted, expiring Redis snapshots so separate Vercel functions can restore the same private conversation. Large attachments upload directly to private S3 under session-bound grants, then undergo backend validation before publication. Vercel download responses redirect to short-lived S3 URLs. Set the deployed app origin with `npm run configure:storage -- --origin=https://YOUR-APP.vercel.app --apply`.

The PWA uses the browser's native install prompt and provides a public offline page. Its service worker caches public app assets only; authenticated pages, API responses and resource attachments are never put in its offline cache. Framer Motion honors reduced-motion preferences. Google login requires real client credentials; staff password recovery emails require a configured mail provider.
