import { PrismaClient } from "../generated/prisma/index.js";
import { PrismaPg } from "@prisma/adapter-pg";
export function createDatabaseClient() {
  const connectionString = process.env.DATABASE_URL;
  const local = connectionString?.includes("127.0.0.1:55432");
  const singleConnection = local || process.env.DATABASE_POOL_MAX === "1";
  const adapter = new PrismaPg({
    connectionString,
    max: singleConnection ? 1 : 5,
    connectionTimeoutMillis: local ? 8000 : 30000,
    idleTimeoutMillis: 30000,
    query_timeout: 30000,
  });
  return new PrismaClient({
    adapter,
    transactionOptions: {
      maxWait: local ? 10000 : 30000,
      timeout: local ? 15000 : 60000,
    },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}
