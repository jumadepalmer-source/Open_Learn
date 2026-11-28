import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadEnvironment } from "../backend/lib/environment.mjs";
loadEnvironment({ local: process.argv.includes("--local") });
const root = fileURLToPath(new URL("../", import.meta.url));
const action = process.argv[2];
const python =
  process.env.PYTHON_EXECUTABLE ||
  resolve(
    root,
    process.platform === "win32"
      ? ".venv/Scripts/python.exe"
      : ".venv/bin/python",
  );
const pyCommand = existsSync(python) ? python : "python";
const commands = {
  ai: [pyCommand, ["-m", "backend.ai_engine.main"]],
  verify: [pyCommand, ["-m", "backend.ai_engine.main", "--check"]],
  test: [
    pyCommand,
    ["-m", "unittest", "discover", "-s", "backend/ai_engine/tests", "-v"],
  ],
  migrate: [process.execPath, ["scripts/db-setup.mjs"]],
  seed: [process.execPath, ["backend/prisma/seed.mjs"]],
  generate: [
    process.execPath,
    ["node_modules/prisma/build/index.js", "generate"],
  ],
  studio: [process.execPath, ["node_modules/prisma/build/index.js", "studio"]],
};
if (!commands[action])
  throw new Error("Choose ai, test, migrate, seed, generate, or studio.");
const [command, args] = commands[action];
const railway = action === "ai" && process.argv.includes("--railway");
const extra = process.argv
  .slice(3)
  .filter((arg) => !["--railway", "--local"].includes(arg));
const child = spawn(command, [...args, ...extra], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, ...(railway ? { APP_ENV: "production" } : {}) },
});
child.on("error", () => {
  console.error(
    "The backend command could not start. Install its dependencies first.",
  );
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
