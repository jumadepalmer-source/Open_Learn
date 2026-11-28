import { defineConfig } from "prisma/config";
import { loadEnvironment } from "./backend/lib/environment.mjs";
loadEnvironment();
export default defineConfig({
  schema: "backend/prisma/schema.prisma",
  migrations: {
    path: "backend/prisma/migrations",
    seed: "node backend/prisma/seed.mjs",
  },
  datasource: {
    url: process.env.DATABASE_URL || "postgresql://localhost:5432/openlearn",
  },
});
