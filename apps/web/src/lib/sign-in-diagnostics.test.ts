import { test, expect } from "bun:test";
import { rejectedSignIn } from "./sign-in-diagnostics";
const failed = "INVALID_EMAIL_OR_PASSWORD";
const path = "/sign-in/email",
  name = "tester+2@example.org";
test("failed email sign-in logs only a bounded address with explicit opt-in", () => {
  const line = rejectedSignIn(true, path, failed, name, "secret fixture");
  expect(JSON.parse(line!)).toEqual({ event: "sign_in_rejected", email: name });
  expect(rejectedSignIn(false, path, failed, name, "x")).toBeUndefined();
  for (const route of [
    "/two-factor/verify-totp",
    "/sign-up/email",
    "/reset-password",
  ])
    expect(rejectedSignIn(true, route, failed, name, "x")).toBeUndefined();
  for (const code of [undefined, "INVALID_OTP", "TOO_MANY_REQUESTS"])
    expect(rejectedSignIn(true, path, code, name, "x")).toBeUndefined();
  for (const bad of [
    null,
    123456,
    {},
    ["secret"],
    "a".repeat(260) + name,
    name + "\n",
    "secret fixture",
    "123456",
  ])
    expect(rejectedSignIn(true, path, failed, bad, "x")).toBeUndefined();
  expect(rejectedSignIn(true, path, failed, name, name)).toBeUndefined();
});

// Run the real handler in its own process to isolate the database, logger
// and startup configuration from other tests and any local developer data.
test("the auth handler logs just the email once, only when enabled", async () => {
  for (const enabled of ["false", "true"]) {
    const child = Bun.spawn(
      [
        process.execPath,
        "-e",
        `
 import {auth} from "./src/lib/auth";
 import {db} from "./src/lib/db";
 import {migrate} from "drizzle-orm/libsql/migrator";
 await migrate(db,{migrationsFolder:"./drizzle"});
 const r=await auth.handler(new Request("http://localhost:3001/api/auth/sign-in/email",{
 method:"POST",headers:{"Content-Type":"application/json",Origin:"http://localhost:3001"},
 body:JSON.stringify({email:"tester+2@example.org",password:"fixture-password-never-log"})
 }));
 if(r.status!==401)process.exit(1);
 `,
      ],
      {
        cwd: import.meta.dir + "/../..",
        env: {
          ...process.env,
          DATABASE_URL: "file::memory:",
          BETTER_AUTH_SECRET: crypto.randomUUID(),
          BETTER_AUTH_URL: "http://localhost:3001",
          NIBLIE_LOG_FAILED_SIGNINS: enabled,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const output =
      (await new Response(child.stdout).text()) +
      (await new Response(child.stderr).text());
    expect(await child.exited).toBe(0);
    expect(output).not.toContain("fixture-password-never-log");
    const lines = output
      .split("\n")
      .filter((line) => line.includes("sign_in_rejected"));
    expect(lines).toEqual(
      enabled === "true"
        ? [JSON.stringify({ event: "sign_in_rejected", email: name })]
        : [],
    );
    if (enabled === "false") expect(output).not.toContain(name);
  }
});
