import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";
import { expireRecordings } from "./recording-retention";

test("camera expiry honours household limits, shared files and cached frames", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-expiry-"));
  const client = createClient({ url: "file:" + join(dir, "test.db") });
  const db = drizzle(client, { schema });
  try {
    await migrate(db, {
      migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
    });
    const now = new Date();
    for (const id of ["a", "b"]) {
      await db
        .insert(schema.organization)
        .values({ id, name: id, slug: id, createdAt: now });
      await db
        .insert(schema.devices)
        .values({
          id,
          householdId: id,
          name: id,
          kind: "camera",
          createdAt: now,
        });
    }
    await db
      .insert(schema.recordingSettings)
      .values({ householdId: "a", retentionDays: 7 });
    const record = (id: string, home: string, days: number, file = id) =>
      db.insert(schema.recordings).values({
        id,
        deviceId: home,
        householdId: home,
        filename: file + ".mp4",
        source: "camera",
        durationSeconds: 20,
        startedAt: new Date(now.getTime() - days * 86400000),
      });
    await record("old", "a", 7);
    await record("recent", "a", 6);
    await record("expired", "a", 10, "shared");
    await record("shared", "b", 10);
    await record("pastDefault", "b", 31);
    await mkdir(join(dir, "frames"));
    for (const file of [
      "old.mp4",
      "old.jpg",
      "recent.mp4",
      "shared.mp4",
      "shared.jpg",
      "frames/old-5.jpg",
      "frames/expired-1.jpg",
      "frames/shared-0.jpg",
      "unrelated.jpg",
    ])
      await writeFile(join(dir, file), "test");
    await expireRecordings(db, dir, now.getTime());
    expect(
      (await db.select().from(schema.recordings)).map((r) => r.id).sort(),
    ).toEqual(["recent", "shared"]);
    expect(await db.select().from(schema.recordingCleanup)).toHaveLength(0);
    expect(
      (await readdir(dir)).filter((f) => /\.(mp4|jpg)$/.test(f)).sort(),
    ).toEqual(["recent.mp4", "shared.jpg", "shared.mp4", "unrelated.jpg"]);
    expect(await readdir(join(dir, "frames"))).toEqual(["shared-0.jpg"]);
  } finally {
    client.close();
    await rm(dir, { recursive: true, force: true });
  }
});
