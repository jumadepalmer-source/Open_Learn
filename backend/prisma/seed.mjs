import { loadEnvironment } from "../lib/environment.mjs";
import { createDatabaseClient } from "../lib/database-client.js";
import bcrypt from "bcryptjs";
import { seedUniversity } from "./seed-university.mjs";
import { closeSharedCache } from "../lib/data-cache.js";
loadEnvironment({
  local: process.argv.includes("--local"),
  remote: process.argv.includes("--remote"),
});
const db = createDatabaseClient();
try {
  const email = process.env.SEED_ADMIN_EMAIL;
  if (!email) throw Error("Set SEED_ADMIN_EMAIL in the root environment file.");
  let author = await db.user.findUnique({ where: { email } });
  if (!author) {
    if (process.argv.includes("--plan"))
      throw Error(
        "Create the seed administrator before planning the resource replacement.",
      );
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!password || password.length < 10)
      throw Error("Set SEED_ADMIN_PASSWORD to at least ten characters.");
    author = await db.user.create({
      data: {
        email,
        name: "Platform Administrator",
        role: "super_admin",
        passwordHash: await bcrypt.hash(password, 12),
      },
    });
  }
  const result = await seedUniversity(db, author, {
    planOnly: process.argv.includes("--plan"),
  });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await db.$disconnect();
  await closeSharedCache();
}
