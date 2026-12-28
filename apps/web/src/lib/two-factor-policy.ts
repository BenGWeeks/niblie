// Only the server operator can relax enrolment. Better Auth still challenges enrolled users.
export function requiresTwoFactor() {
  return process.env.NIBLIE_REQUIRE_2FA !== "false";
}
