import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __aivolaPrisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log: ['error'],
  });

  // --- PREPARED STATEMENT ERROR AUTO-RECOVERY ---
  // Supabase PgBouncer (port 6543) reuses connections, causing "prepared statement already exists/does not exist" errors.
  // This middleware catches those errors, deallocates all statements on that connection, and retries the query once.
  (client as any).$use(async (params: any, next: any) => {
    try {
      return await next(params);
    } catch (e: any) {
      const code = e?.meta?.code || e?.code;
      const isPreparedStmtError =
        code === '42P05' ||
        code === '26000' ||
        (e?.message &&
          e.message.includes('prepared statement') &&
          (e.message.includes('already exists') || e.message.includes('does not exist')));
      if (isPreparedStmtError) {
        console.warn('[DB] Prepared statement conflict detected. Running DEALLOCATE ALL and retrying...');
        try {
          await client.$executeRawUnsafe('DEALLOCATE ALL');
        } catch (_) {
          /* ignore DEALLOCATE errors */
        }
        return await next(params);
      }
      throw e;
    }
  });

  return client;
}

export const prisma: PrismaClient = globalForPrisma.__aivolaPrisma ?? createPrismaClient();

if (!globalForPrisma.__aivolaPrisma) {
  globalForPrisma.__aivolaPrisma = prisma;
}

export default prisma;
