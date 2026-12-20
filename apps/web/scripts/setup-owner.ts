import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { readFileSync } from "node:fs";
import { db, sqlite } from "../src/lib/db";
import { organization, user } from "../src/lib/schema";
import { attachExistingOwner, insertOwner } from "./owner-account";

async function readPassword() {
  if (!process.stdin.isTTY)
    return readFileSync(0, "utf8").replace(/\r?\n$/, "");
  const quiet = new Writable({
    write(_chunk, _enc, done) {
      done();
    },
  });
  const input = createInterface({
    input: process.stdin,
    output: quiet,
    terminal: true,
  });
  try {
    process.stderr.write("Choose a password (12–128 characters) ");
    const password = await input.question("");
    process.stderr.write("\nConfirm your password ");
    if (password !== (await input.question("")))
      throw new Error("Passwords differ.");
    return password;
  } finally {
    input.close();
    process.stderr.write("\n");
  }
}

async function hasOwner(database: Pick<typeof db, "select">) {
  return (
    !!(await database.select({ id: user.id }).from(user).limit(1))[0] ||
    !!(
      await database.select({ id: organization.id }).from(organization).limit(1)
    )[0]
  );
}

const [name, email, household, ...extra] = process.argv.slice(2);
const existing =
  "This installation already has a user or household. Use Family & sharing.";
try {
  if (!name || !email || !household || extra.length) {
    throw new Error(
      'Usage: bun run setup:owner "Your name" "you@example.org" "Family home" or bun run setup:owner --attach-existing "you@example.org" "Family home"',
    );
  }
  const attach = name === "--attach-existing";
  if (!attach && (await hasOwner(db))) throw new Error(existing);
  const password = attach ? "" : await readPassword();
  await db.transaction(
    async (tx) => {
      if (attach) return attachExistingOwner(tx, email, household);
      if (await hasOwner(tx)) throw new Error(existing);
      await insertOwner(tx, { name, email, household, password });
    },
    { behavior: "immediate" },
  );
  console.log(
    "Your household is ready. Sign in and set up your authenticator.",
  );
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  console.error(
    [
      existing,
      "Passwords differ.",
      "A household already exists.",
      "The specified account does not exist.",
    ].includes(message) || message.startsWith("Usage:")
      ? message
      : "Could not set up the owner. Check the database migration, email, names and password length.",
  );
  process.exitCode = 1;
} finally {
  sqlite.close();
}
