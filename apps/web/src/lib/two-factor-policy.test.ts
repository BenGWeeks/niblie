import { expect, test } from "bun:test";
import { requiresTwoFactor } from "./two-factor-policy";

test("only an explicit server opt-out makes enrolment optional", () => {
  const previous = process.env.NIBLIE_REQUIRE_2FA;
  try {
    delete process.env.NIBLIE_REQUIRE_2FA;
    expect(requiresTwoFactor()).toBe(true);
    for (const value of ["true", "", "0", "False", " false", "no"]) {
      process.env.NIBLIE_REQUIRE_2FA = value;
      expect(requiresTwoFactor()).toBe(true);
    }
    process.env.NIBLIE_REQUIRE_2FA = "false";
    expect(requiresTwoFactor()).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.NIBLIE_REQUIRE_2FA;
    else process.env.NIBLIE_REQUIRE_2FA = previous;
  }
});

import { checkAccess, selectMembership, requireEditor } from "./access-policy";
import { safeNext } from "./safe-next";

test("optional enrolment keeps authentication, household and role checks", () => {
  const previous = process.env.NIBLIE_REQUIRE_2FA;
  const session = { user: { twoFactorEnabled: false } };
  try {
    delete process.env.NIBLIE_REQUIRE_2FA;
    expect(() => checkAccess(session)).toThrow("Set up two-factor");
    checkAccess({ user: { twoFactorEnabled: true } });
    process.env.NIBLIE_REQUIRE_2FA = "false";
    checkAccess(session);
    expect(() => checkAccess(null)).toThrow("Sign in");
    expect(() => selectMembership([], null)).toThrow("invitation");
    const memberships = [{ organizationId: "demo", role: "viewer" }];
    expect(() => selectMembership(memberships, "other")).toThrow("invitation");
    expect(() =>
      requireEditor(selectMembership(memberships, "demo").role),
    ).toThrow("editor");
    expect(safeNext("//external")).toBe("/app");
    expect(safeNext("/invite/abc")).toBe("/invite/abc");
  } finally {
    if (previous === undefined) delete process.env.NIBLIE_REQUIRE_2FA;
    else process.env.NIBLIE_REQUIRE_2FA = previous;
  }
});
