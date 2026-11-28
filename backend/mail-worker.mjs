import { loadEnvironment } from "./lib/environment.mjs";
import { createDatabaseClient } from "./lib/database-client.js";
import { deliverMailBatch } from "./lib/mail-outbox.js";
loadEnvironment({ local: process.argv.includes("--local"), remote: process.argv.includes("--remote") });
if (process.argv.includes("--remote"))
  process.env.DATABASE_URL =
    process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
const db = createDatabaseClient();
let stopped = false;
process.on("SIGINT", () => {
  stopped = true;
});
process.on("SIGTERM", () => {
  stopped = true;
});
try {
  do {
    const result = await deliverMailBatch(db);
    if (result.sent)
      console.log(`Delivered ${result.sent} queued notification(s).`);
    if (process.argv.includes("--once")) {
      if (result.deferred)
        console.log("Email jobs remain queued until an email provider is configured.");
      break;
    }
    await new Promise((resolve) =>
      setTimeout(resolve, result.sent ? 500 : 5000),
    );
  } while (!stopped);
} finally {
  await db.$disconnect();
}
