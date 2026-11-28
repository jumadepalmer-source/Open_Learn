/**
 * Share one connection pool across Next.js route bundles and development reloads.
 */
import { createDatabaseClient } from "./database-client.js";

const globalForPrisma = globalThis;

export const prisma = globalForPrisma.prisma ?? createDatabaseClient();

globalForPrisma.prisma = prisma;
