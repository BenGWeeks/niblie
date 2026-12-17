import { migrate } from "drizzle-orm/libsql/migrator";
import { db, sqlite } from "../src/lib/db";
await migrate(db, { migrationsFolder: "./drizzle" });
sqlite.close();
console.log("Database migrations applied.");
