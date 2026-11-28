import { spawn } from "node:child_process";
import {
  loadEnvironment,
  REPOSITORY_ROOT,
} from "../backend/lib/environment.mjs";
loadEnvironment();
const production = process.argv.includes("--production");
const extra = process.argv.slice(2).filter((arg) => arg !== "--production");
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", production ? "start" : "dev", ...extra],
  {
    cwd: REPOSITORY_ROOT,
    stdio: "inherit",
    env: process.env,
  },
);
child.on("error", () => {
  console.error("The web server could not start.");
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
