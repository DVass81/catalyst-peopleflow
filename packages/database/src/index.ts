import { Prisma, PrismaClient } from "@prisma/client";

const globalDatabase = globalThis as unknown as { catalystPrisma?: PrismaClient };

export const database =
  globalDatabase.catalystPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalDatabase.catalystPrisma = database;

export type TenantTransaction = Prisma.TransactionClient;

/**
 * Every tenant-scoped operation runs in a transaction with a PostgreSQL-local
 * tenant setting. RLS policies fail closed when this value is missing.
 */
export async function withTenant<T>(
  tenantId: string,
  operation: (transaction: TenantTransaction) => Promise<T>,
): Promise<T> {
  if (!tenantId) throw new Error("A tenant context is required");
  return database.$transaction(async (transaction) => {
    await transaction.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
    return operation(transaction);
  });
}

export { Prisma } from "@prisma/client";

