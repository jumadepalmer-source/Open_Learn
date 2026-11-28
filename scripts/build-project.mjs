import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadEnvironment } from "../backend/lib/environment.mjs";
loadEnvironment();
if (process.env.VERCEL === "1") {
  const { deploymentIssues } =
    await import("../backend/lib/deployment-environment.mjs");
  const issues = deploymentIssues(process.env);
  if (issues.length)
    throw new Error(
      "Configure Vercel’s production environment before building:\n" +
        issues.join("\n"),
    );
}
const root = fileURLToPath(new URL("../", import.meta.url));
async function run(command, args) {
  const code = await new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      stdio: "inherit",
    });
    child.once("error", fail);
    child.once("exit", done);
  });
  if (code !== 0) throw new Error(`Build step failed (${code}).`);
}
try {
  if (!process.argv.includes("--web")) {
    const localPython = resolve(
      root,
      process.platform === "win32"
        ? ".venv/Scripts/python.exe"
        : ".venv/bin/python",
    );
    const python =
      process.env.PYTHON_EXECUTABLE ||
      (existsSync(localPython) ? localPython : "python");
    console.log("Checking the Python AI backend…");
    await run(python, ["-m", "backend.ai_engine.main", "--check"]);
  }
  await run(process.execPath, [
    "node_modules/prisma/build/index.js",
    "generate",
    "--schema",
    "backend/prisma/schema.prisma",
  ]);
  await run(process.execPath, ["node_modules/next/dist/bin/next", "build"]);
} catch (error) {
  console.error(error.message);
  if (!process.argv.includes("--web"))
    console.error(
      "Install Python dependencies with: python -m pip install -r backend/requirements.txt",
    );
  process.exitCode = 1;
}
