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

export const sqlite = createClient({
  url: databaseUrl,
});
export const db = drizzle(sqlite, { schema });
