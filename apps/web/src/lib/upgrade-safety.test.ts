import { expect, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema";
import { expireRecordings } from "./recording-retention";
import { attachExistingOwner } from "../../scripts/owner-account";

test("an upgrade protects old files and labels until the owner explicitly applies expiry", async () => {
  const dir = await mkdtemp(join(tmpdir(), "niblie-upgrade-"));
  const client = createClient({ url: "file:" + join(dir, "upgrade.db") });
  const db = drizzle(client, { schema });
  try {
    const full = resolve(import.meta.dir, "../../drizzle");
    const old = join(dir, "before");
    await cp(full, old, { recursive: true });
    const journal = join(old, "meta", "_journal.json");
    const j = JSON.parse(await readFile(journal, "utf8"));
    j.entries = j.entries.filter((e: { idx: number }) => e.idx < 25);
    await writeFile(journal, JSON.stringify(j));
    await migrate(db, { migrationsFolder: old });
    const now = Date.now();
    const id = crypto.randomUUID();
    await client.execute({
      sql: "INSERT INTO organization (id, name, slug, created_at) VALUES (?, 'Fixture', 'fixture', ?)",
      args: [id, now],
    });
    await client.execute({
      sql: "INSERT INTO device (id, name, household_id, kind, created_at) VALUES (?, 'Porch', ?, 'camera', ?)",
      args: [id, id, now],
    });
    await client.execute({
      sql: "INSERT INTO recording (id, household_id, device_id, filename, started_at, source, duration_seconds, reviewed) VALUES (?, ?, ?, 'prior.mp4', ?, 'motion-camera', 5, true)",
      args: [id, id, id, now - 90 * 86400000],
    });
    await writeFile(join(dir, "prior.mp4"), "original");
    await migrate(db, { migrationsFolder: full });
    await db
      .update(schema.recordingSettings)
      .set({ motionSensitivity: "high" });
    await db.insert(schema.recordings).values({
      id: "newer",
      deviceId: id,
      householdId: id,
      filename: "newer.mp4",
      source: "motion-camera",
      durationSeconds: 10,
      startedAt: new Date(now + 5000),
    });
    await expireRecordings(db, dir, now + 32 * 86400000);
    expect(
      (await db.select().from(schema.recordings)).map((r) => [
        r.id,
        r.reviewed,
      ]),
    ).toEqual([[id, true]]);
    expect(await readFile(join(dir, "prior.mp4"), "utf8")).toBe("original");
    await db.update(schema.recordingSettings).set({ protectedBefore: null });
    await expireRecordings(db, dir, now + 32 * 86400000);
    expect(await db.select().from(schema.recordings)).toHaveLength(0);
    expect(await Bun.file(join(dir, "prior.mp4")).exists()).toBe(false);
  } finally {
    client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("local first-household recovery is explicit and keeps the existing authenticator", async () => {
  const client = createClient({ url: "file::memory:?cache=shared" });
  const db = drizzle(client, { schema });
  try {
    await migrate(db, {
      migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
    });
    const now = new Date();
    await db.insert(schema.user).values({
      id: "member",
      name: "Demo",
      email: "example@example.org",
      twoFactorEnabled: true,
      createdAt: now,
      updatedAt: now,
    });
    const attach = (email: string) =>
      db.transaction((tx) => attachExistingOwner(tx, email, "Example home"), {
        behavior: "immediate",
      });
    await expect(attach("nobody@example.org")).rejects.toThrow();
    await attach("example@example.org");
    await expect(attach("example@example.org")).rejects.toThrow();
    expect(await db.select().from(schema.member)).toMatchObject([
      { userId: "member", role: "owner" },
    ]);
    expect((await db.select().from(schema.user))[0].twoFactorEnabled).toBe(
      true,
    );
  } finally {
    client.close();
  }
});
