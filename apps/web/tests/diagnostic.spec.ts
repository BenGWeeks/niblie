import { test, expect } from "@playwright/test";
test("bad sign-in retains generic error", async ({ request }) => {
  const r = await request.post("/api/auth/sign-in/email", {
    headers: { Origin: process.env.TEST_BASE_URL ?? "http://localhost:3001" },
    data: {
      email: "diagnostic-test@example.org",
      password: "fixture-password-never-log",
    },
  });
  expect(r.status()).toBe(401);
  expect((await r.json()).code).toBe("INVALID_EMAIL_OR_PASSWORD");
});
