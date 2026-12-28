// Only the server operator can relax enrolment. Better Auth still challenges enrolled users.
export function requiresTwoFactor() {
  const required = process.env.NIBLIE_REQUIRE_2FA !== "false";
  if (!required && !warned) {
    console.warn(
      "Two-factor enrolment is optional on this gateway. Use only with isolated synthetic data.",
    );
    warned = true;
  }
  return required;
}
let warned = false;
