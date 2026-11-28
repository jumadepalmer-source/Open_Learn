# One environment file

The root `.env` is the only active local configuration file. Next.js, Prisma, backend commands, Python, mail and push workers read it. `.env.example` is a template and contains no credentials. Vercel/Railway-provided environment variables take precedence; do not commit `.env`.

Normal `npm run dev` and `npm run ai:dev` use the main settings. `npm run dev:railway`, `npm run preview:railway`, remote migrations and remote workers select `DATABASE_PUBLIC_URL` for connections from this computer. Railway services can supply their private `DATABASE_URL` directly.

The optional isolated database uses `LOCAL_*` values in that **same file**. Start `npm run db:local`, then `npm run ai:local` and `npm run dev:local`. The setup command fills missing local values without replacing main credentials. Automated workflow scripts explicitly choose these local settings, including disabled external mail/push delivery. Genuine native-push tests run against a dedicated stage with push enabled.

Configuration values are read literally; launchers preload the file before starting Next.js. Keep `AI_ENGINE_URL` / `AI_ENGINE_PORT` consistent, and do the same for their `LOCAL_*` equivalents. Restart affected services after changing credentials or ports.

`REDIS_URL` configures shared read caching for the web and Node worker. Use the same instance on both services. Its private Railway hostname works inside that Railway environment; an unreachable Redis connection uses a bounded process-memory fallback. Optional `LOCAL_REDIS_URL` applies only to isolated commands and is also stored in this root `.env`. See [caching behavior and checks](search-cache.md).

For Vercel, use public PostgreSQL/Redis endpoints, a public HTTPS `AI_ENGINE_URL`, `STORAGE_DRIVER=s3` and `CHAT_SESSION_STORE=redis`. Hosted temporary conversations are encrypted with the stable `MFA_ENCRYPTION_KEY`; they require reachable Redis and do not use the read-cache fallback. `npm run verify:deployment` reports missing or incompatible values without printing secrets. See [deployment](deployment.md) for the complete service mapping and upload configuration.
