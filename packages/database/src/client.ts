import { Prisma, PrismaClient } from "@prisma/client";
import { loadRootEnv, validateDatabaseEnv } from "./env.js";

const globalForPrisma = globalThis as typeof globalThis & {
  __twiggyPrisma?: PrismaClient;
};

/**
 * Creates a Prisma client configured for PostgreSQL / Neon.
 * Loads monorepo root `.env` first so imports from any service/test see DATABASE_URL.
 */
export function createPrismaClient(databaseUrl?: string): PrismaClient {
  loadRootEnv();
  return new PrismaClient({
    ...(databaseUrl ? { datasources: { db: { url: databaseUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"]
  });
}

export const prisma: PrismaClient = globalForPrisma.__twiggyPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__twiggyPrisma = prisma;
}

export async function disconnectPrisma(client: PrismaClient = prisma): Promise<void> {
  await client.$disconnect();
}

/**
 * Maps common Prisma and PostgreSQL connection errors to actionable messages.
 */
export function formatDatabaseError(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P1001":
        return "Cannot reach the PostgreSQL server (P1001). Verify DATABASE_URL host, port, and network/SSL settings.";
      case "P1002":
        return "Timed out connecting to PostgreSQL (P1002). Check if your Neon database is awake and reachable.";
      case "P1003":
        return "Target database does not exist (P1003). Check the database name in DATABASE_URL.";
      case "P2002":
        return `Unique constraint violation (P2002) on: ${String(error.meta?.target ?? "unknown field")}.`;
      case "P2003":
        return `Foreign key constraint violation (P2003) on: ${String(error.meta?.field_name ?? "unknown field")}.`;
      case "P2021":
        return "Database table does not exist (P2021). Run `npm run db:migrate` to apply the Prisma schema first.";
      case "P2025":
        return "Requested database record was not found (P2025).";
      default:
        return `Database error (${error.code}): ${error.message}`;
    }
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    return `Database initialization failed: ${error.message}. Verify DATABASE_URL in your root .env file.`;
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return `Database query validation error: ${error.message}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

/**
 * Verifies DATABASE_URL syntax and confirms a live PostgreSQL query succeeds.
 */
export async function checkDatabaseConnection(client: PrismaClient = prisma): Promise<void> {
  validateDatabaseEnv();
  try {
    await client.$queryRaw`SELECT 1`;
  } catch (error) {
    throw new Error(formatDatabaseError(error));
  }
}

export { PrismaClient, Prisma };
