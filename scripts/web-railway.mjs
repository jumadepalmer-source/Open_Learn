import { loadEnvironment } from "../backend/lib/environment.mjs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const production = process.argv.includes("--production");
loadEnvironment({ remote: true });
const database = process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
if (!database)
  throw new Error("Configure the Railway database in the root .env first.");
if (new URL(database).hostname.endsWith(".railway.internal"))
  throw new Error(
    "Local development needs DATABASE_PUBLIC_URL from the PostgreSQL TCP proxy.",
  );
console.log(
  "Starting OpenLearn with the configured Railway database. Run npm run ai:railway in a second terminal.",
);
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    production ? "start" : "dev",
    ...(production ? ["-p", process.env.PORT || "3000"] : []),
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: database,
      NODE_ENV: production ? "production" : "development",
      ...(!production ? { NEXT_DIST_DIR: ".next-railway-dev" } : {}),
    },
  },
);
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
