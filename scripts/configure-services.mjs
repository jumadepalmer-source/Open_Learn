import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import readline from "node:readline";
if (process.stdin.isTTY) process.stdin.setRawMode(true);
const input = readline.createInterface({
  input: process.stdin,
  terminal: false,
});
console.log("Ready for server configuration on stdin (input hidden).");
input.once("line", async (line) => {
  try {
    const supplied = JSON.parse(line);
    const allowed = [
      "DATABASE_URL",
      "DATABASE_PUBLIC_URL",
      "GEMINI_API_KEY",
      "S3_ENDPOINT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
    ];
    let text = "";
    try {
      text = await readFile(".env", "utf8");
    } catch {}
    // Retire obsolete provider credentials from the active configuration.
    text = text
      .split(/\r?\n/)
      .filter(
        (entry) =>
          !/^(GROQ_|REALTY_|APIFY_|GOOGLE_CSE_|CLOUDINARY_)/.test(entry),
      )
      .join("\n");
    const defaults = {
      AUTH_SECRET: randomBytes(48).toString("hex"),
      AI_SERVICE_TOKEN: randomBytes(32).toString("hex"),
      AI_ENGINE_URL: "http://127.0.0.1:8001",
      APP_URL: "http://localhost:3000",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      STORAGE_DRIVER: "s3",
      SEED_ADMIN_EMAIL: "admin@openlearn.local",
      SEED_ADMIN_PASSWORD: randomBytes(18).toString("base64url"),
    };
    for (const [key, value] of Object.entries(defaults))
      if (!new RegExp(`^${key}=`, "m").test(text))
        text += `\n${key}="${value}"`;
    for (const key of allowed)
      if (typeof supplied[key] === "string") {
        if (/[\r\n"]/.test(supplied[key]))
          throw new Error("Invalid configuration value");
        const entry = `${key}="${supplied[key]}"`;
        text = new RegExp(`^${key}=.*$`, "m").test(text)
          ? text.replace(new RegExp(`^${key}=.*$`, "m"), () => entry)
          : text + "\n" + entry;
      }
    await writeFile(".env", text.trim() + "\n", { mode: 0o600 });
    console.log(
      "Server credentials saved in the ignored root .env. No credentials were printed.",
    );
  } catch {
    console.error("Configuration could not be saved.");
    process.exitCode = 1;
  } finally {
    input.close();
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
  }
});
