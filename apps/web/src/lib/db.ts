import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const databaseUrl = process.env.DATABASE_URL ?? "file:./data/pets.db";
if (databaseUrl.startsWith("file:") && !databaseUrl.includes(":memory:")) {
  const filename = decodeURIComponent(databaseUrl.slice(5).split("?")[0]);
  mkdirSync(dirname(resolve(filename)), { recursive: true });
}

function openClient() {
  return createClient({
    url: databaseUrl,
    // Apply a short wait on every pooled SQLite connection, including web workers.
    timeout: 250,
  });
}
export const sqlite = openClient();
export const db = drizzle(sqlite, { schema });

// Drizzle includes parameters in its error message. Use the underlying error
// code for diagnostics so logs never contain a full query or its arguments.
export function sqliteCode(error: unknown) {
  for (let i = 0; i < 4 && error instanceof Error; i++) {
    if (
      "code" in error &&
      typeof error.code === "string" &&
      /^SQLITE_[A-Z_]{1,32}$/.test(error.code)
    )
      return error.code;
    error = error.cause;
  }
}

// Only for an idempotent database write. Never wrap an external side effect.
export async function saveOnContention<T>(
  write: (writer: typeof db) => Promise<T>,
) {
  // A pooled libSQL connection that hit SQLITE_BUSY can return an update
  // which another connection cannot see. Discard the affected handle before
  // retrying. Never replace the one connection holding an in-memory database.
  const privateWriter =
    databaseUrl.startsWith("file:") && !databaseUrl.includes(":memory:");
  for (const wait of [50, 150, 350, 0]) {
    let client: ReturnType<typeof openClient> | undefined;
    try {
      if (privateWriter) client = openClient();
      return await write(client ? drizzle(client, { schema }) : db);
    } catch (error) {
      const code = sqliteCode(error);
      if (!wait || (code !== "SQLITE_BUSY" && code !== "SQLITE_LOCKED"))
        throw error;
    } finally {
      client?.close();
    }
    await delay(wait);
  }
  throw new Error("Database write unavailable");
}
