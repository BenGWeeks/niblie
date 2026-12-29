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
