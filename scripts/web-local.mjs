import { spawn } from "node:child_process";
import {
  loadEnvironment,
  REPOSITORY_ROOT,
} from "../backend/lib/environment.mjs";
loadEnvironment({ local: true });
if (
  !process.env.LOCAL_DATABASE_URL ||
  !["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error(
    "Run npm run db:local to configure the isolated database first.",
  );
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev"],
  {
    cwd: REPOSITORY_ROOT,
    stdio: "inherit",
    env: { ...process.env, NEXT_DIST_DIR: ".next-local-dev" },
  },
);
child.on("error", () => {
  console.error("The local development server could not start.");
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
