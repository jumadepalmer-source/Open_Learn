import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
if (process.env.GITHUB_ACTIONS !== "true" || !process.env.GITHUB_ENV)
  throw new Error(
    "This command only writes an isolated GitHub Actions environment.",
  );
const values = {
  AUTH_SECRET: randomBytes(48).toString("base64url"),
  AI_SERVICE_TOKEN: randomBytes(48).toString("base64url"),
  MFA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
};
for (const [name, value] of Object.entries(values)) {
  process.stdout.write(`::add-mask::${value}\n`);
  appendFileSync(process.env.GITHUB_ENV, `${name}=${value}\n`);
}
console.log(
  "Created fresh test-only authentication, encryption and service credentials.",
);
