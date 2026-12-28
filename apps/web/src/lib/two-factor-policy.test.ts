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
