import { randomUUID } from "node:crypto";
import { version } from "../package.json";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

import {
  androidRelease,
  testFlightApp,
  testFlightJoin,
} from "../src/lib/install-links";

export async function checkInvitation(
  page: Page,
  settings: Page,
  owner: APIRequestContext,
  other: APIRequestContext,
  origin: string,
  totp: (uri: string) => string,
  householdId: string,
) {
  const email = `guest-${randomUUID()}@example.test`;
  const password = randomUUID();
  const invitation = await owner.post("/api/v1/family", {
    headers: { Origin: origin },
    data: { email, role: "viewer" },
  });
  expect(invitation.status()).toBe(201);
  const first = await invitation.json();
  expect(first.emailSent).toBe(false);
  const original = `/api/v1/family/${first.id}`;
  const headers = { Origin: origin };
  expect(
    (await page.request.delete(origin + original, { headers })).status(),
  ).toBe(401);
  expect((await other.delete(original, { headers })).status()).toBe(404);
  expect(
    (
      await owner.delete(original, {
        headers: { Origin: "https://unrelated.invalid" },
      })
    ).status(),
  ).toBe(403);
  await settings.goto(origin + "/app/settings");
  await expect(
    settings.getByRole("definition").filter({ hasText: version }),
  ).toBeVisible();
  await expect(settings.getByLabel("Motion sensitivity")).toBeEnabled();
  const trash = settings.getByRole("button", {
    name: "Cancel invitation for " + email,
  });
  await expect(trash).toBeVisible();
  await expect(
    settings.getByRole("button", { name: "Copy link" }),
  ).toBeVisible();
  expect(
    await settings.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  settings.once("dialog", (dialog) => dialog.dismiss());
  await trash.click();
  await expect(trash).toBeVisible();
  settings.once("dialog", (dialog) => dialog.accept());
  const cancelled = settings.waitForResponse(
    (r) => r.request().method() === "DELETE" && r.url() === origin + original,
  );
  await trash.click();
  expect((await cancelled).status()).toBe(204);
  await expect(trash).toHaveCount(0);
  await expect(
    settings.getByLabel("Email address", { exact: true }),
  ).toHaveValue(email);
  await expect(
    settings.getByRole("combobox", { name: "Access", exact: true }),
  ).toHaveValue("viewer");
  expect((await owner.delete(original, { headers })).status()).toBe(404);
  await page.goto(first.url);
  await expect(page.getByRole("link", { name: "Open Niblie" })).toHaveCount(0);
  const register = (invitationId: string, address: string) =>
    page.request.post(origin + "/api/auth/sign-up/email", {
      headers: { ...headers, "x-niblie-invitation": invitationId },
      data: { email: address, name: "Test relative", password },
    });
  expect((await register(first.id, email)).status()).toBe(403);
  await expect(
    page.getByRole("heading", { name: "This invitation is no longer active." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Set up family access" }),
  ).toHaveCount(0);
  const created = settings.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url() === origin + "/api/v1/family",
  );
  await settings.getByRole("button", { name: "Invite", exact: true }).click();
  const replacement = await created;
  expect(replacement.status()).toBe(201);
  const { id, url, emailSent } = await replacement.json();
  expect(emailSent).toBe(false);
  expect(id).not.toBe(first.id);
  expect(url).not.toBe(first.url);
  await expect(trash).toBeVisible();
  const publicOrigin = new URL(url).origin;
  expect(publicOrigin).toBe("http://127.0.0.1:3001");
  const accept = `/api/v1/family/${id}/accept`;
  expect(
    (await other.post(accept, { headers: { Origin: origin } })).status(),
  ).toBe(403);

  const fitsPhone = async (view = page) =>
    expect(
      await view.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  expect(
    (await register(id, `wrong-${randomUUID()}@example.test`)).status(),
  ).toBe(403);
  await page.goto(url);
  const checkDownloads = async (view: Page, mobile: boolean) => {
    const apps = view.getByRole("region", { name: "Niblie phone app" });
    const open = apps.getByRole("link", { name: "Open Niblie" });
    if (mobile) await expect(open).toHaveAttribute("href", "niblie:///");
    else await expect(open).toHaveCount(0);
    const android = apps.getByRole("link", { name: /Android APK/ });
    const apple = apps.getByRole("link", { name: /TestFlight/ });
    await expect(android).toBeVisible();
    await expect(android).toHaveAttribute(
      "href",
      androidRelease(process.env.NIBLIE_ANDROID_RELEASE),
    );
    await expect(apple).toBeVisible();
    const join = testFlightJoin(process.env.TESTFLIGHT_JOIN_URL);
    await expect(apple).toHaveAttribute("href", join ?? testFlightApp);
    await expect(apps.getByText(/separate TestFlight invitation/)).toHaveCount(
      join ? 0 : 1,
    );
    await expect(apps.getByRole("link")).toHaveCount(mobile ? 3 : 2);
    for (const link of await apps.getByRole("link").all()) {
      await expect(link).toHaveAttribute("referrerpolicy", "no-referrer");
      expect(await link.getAttribute("href")).not.toContain(id);
    }
    await fitsPhone(view);
  };
  await checkDownloads(page, false);
  const browser = page.context().browser();
  if (!browser)
    throw new Error("A browser is required to check mobile invitations.");
  for (const agent of [
    "Linux; Android 16; Mobile",
    "iPhone; CPU iPhone OS 18_5 like Mac OS X",
  ]) {
    const mobile = await browser.newPage({
      userAgent: `Mozilla/5.0 (${agent}) AppleWebKit/605.1.15 Mobile`,
      viewport: { width: 320, height: 740 },
      hasTouch: true,
    });
    try {
      await mobile.goto(url);
      await checkDownloads(mobile, true);
    } finally {
      await mobile.close();
    }
  }
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Set up family access" }).click();
  await page.getByRole("link", { name: "Sign in" }).click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("link", { name: "Set up family access" }).click();
  await page.getByLabel("Your name").fill("Test relative");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await fitsPhone();
  const signup = page.waitForResponse((r) =>
    r.url().endsWith("/sign-up/email"),
  );
  await button("Continue to security").click();
  expect((await signup).status()).toBe(200);
  await expect(page.getByLabel("Confirm your password")).toBeVisible();
  expect(
    (
      await page.request.post(publicOrigin + accept, {
        headers: { Origin: publicOrigin },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post(
        publicOrigin + "/api/auth/organization/accept-invitation",
        {
          headers: { Origin: publicOrigin },
          data: { invitationId: id },
        },
      )
    ).status(),
  ).toBe(403);
  await page.getByLabel("Confirm your password").fill(password);
  await button("Set up authenticator").click();
  await expect(page.locator(".qr svg")).toBeVisible();
  await page.getByText("Can’t scan the code?").click();
  const secret = await page.locator(".secret-code").innerText();
  await fitsPhone();
  const code = totp("otpauth://totp/Test?secret=" + encodeURIComponent(secret));
  await page.getByLabel("Six-digit code").fill(code);
  await button("Verify authenticator").click();
  await expect(page.locator(".backup-codes code").first()).toBeVisible();
  await fitsPhone();
  const proceed = button("Return to invitation");
  await expect(proceed).toBeDisabled();
  await page
    .getByRole("checkbox", { name: /stored my recovery codes/ })
    .check();
  await proceed.click();
  await expect(page).toHaveURL(url);
  expect(
    (
      await page.request.post(publicOrigin + accept, {
        headers: { Origin: "https://unrelated.invalid" },
      })
    ).status(),
  ).toBe(403);
  const publicHeaders = { Origin: publicOrigin };
  expect(
    (
      await page.request.post(publicOrigin + original + "/accept", {
        headers: publicHeaders,
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await page.request.post(publicOrigin + "/api/v1/household", {
        headers: publicHeaders,
        data: { name: "Unapproved household" },
      })
    ).status(),
  ).toBe(409);
  await button("Join household").click();
  await expect(page).toHaveURL(publicOrigin + "/app");
  const household = await page.request.get(publicOrigin + "/api/v1/household");
  expect(household.status()).toBe(200);
  expect(await household.json()).toMatchObject({
    id: householdId,
    role: "viewer",
    serverVersion: expect.stringContaining(version),
  });
  expect(
    (await owner.delete(`/api/v1/family/${id}`, { headers })).status(),
  ).toBe(404);
  expect(
    (
      await page.request.post(publicOrigin + "/api/v1/household", {
        headers: publicHeaders,
        data: { name: "Unapproved household" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post(publicOrigin + "/api/auth/organization/create", {
        headers: publicHeaders,
        data: { name: "Unapproved household", slug: "unapproved" },
      })
    ).status(),
  ).toBe(403);
  const second = await owner.post("/api/v1/family", {
    headers,
    data: { email: `second-${randomUUID()}@example.test`, role: "editor" },
  });
  expect(second.status()).toBe(201);
  const pending = `/api/v1/family/${(await second.json()).id}`;
  expect(
    (
      await page.request.delete(publicOrigin + pending, {
        headers: publicHeaders,
      })
    ).status(),
  ).toBe(403);
  expect((await owner.delete(pending, { headers })).status()).toBe(204);
  // A viewer can change personal preferences, but household controls stay read-only.
  await page.goto(publicOrigin + "/app/settings");
  await expect(
    page.getByText("Web app version", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Motion sensitivity")).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Save recording settings" }),
  ).toHaveCount(0);
  const personal = page.getByRole("navigation", { name: "Personal settings" });
  await personal.getByRole("link", { name: "Notifications" }).click();
  await expect(
    page.getByRole("heading", { name: "Notifications", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await personal
    .getByRole("link", { name: "Profile, dates and time zone" })
    .click();
  await expect(page.getByRole("heading", { name: "My profile" })).toBeVisible();
  await page.context().clearCookies();
  await page.goto(publicOrigin + "/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button("Sign in").click();
  await expect(page.getByLabel("Authenticator code")).toBeVisible();
}
