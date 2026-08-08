import { createServerOnlyFn } from "@tanstack/react-start";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";

type DatabaseGlobal = typeof globalThis & {
  __aronnooDatabasePool?: Pool;
};

const databaseGlobal = globalThis as DatabaseGlobal;

const getDatabasePool = createServerOnlyFn(async (): Promise<Pool> => {
  if (databaseGlobal.__aronnooDatabasePool) {
    return databaseGlobal.__aronnooDatabasePool;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for server database access");
  }

  const { Pool: PostgresPool } = await import("pg");
  const pool = new PostgresPool({
    connectionString: databaseUrl,
    max: 4,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    query_timeout: 10_000,
    statement_timeout: 10_000,
    allowExitOnIdle: true,
    ssl:
      process.env.NODE_ENV === "production"
        ? {
            rejectUnauthorized: true,
          }
        : undefined,
  });

  databaseGlobal.__aronnooDatabasePool = pool;
  return pool;
});

export const databasePool = {
  async connect(): Promise<PoolClient> {
    return (await getDatabasePool()).connect();
  },
  async query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values: ReadonlyArray<unknown> = [],
  ): Promise<QueryResult<Row>> {
    return (await getDatabasePool()).query<Row>(text, [...values]);
  },
};

export async function withDatabase<T>(operation: (pool: Pool) => Promise<T>): Promise<T> {
  return operation(await getDatabasePool());
}

export async function withDatabaseClient<T>(
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await databasePool.connect();

  try {
    return await operation(client);
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withDatabaseClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
}

export async function queryDatabase<Row extends QueryResultRow = QueryResultRow>(
  text: string,
  values: ReadonlyArray<unknown> = [],
): Promise<QueryResult<Row>> {
  return databasePool.query<Row>(text, values);
}
