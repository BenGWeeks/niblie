import { expect, test } from "@playwright/test";
import sharp from "sharp";

test("the installed app opens Home and keeps private links behind sign-in", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  const link = page.locator('link[rel="manifest"]');
  await expect(link).toHaveCount(1);
  const response = await request.get(
    await link.evaluate((el: HTMLLinkElement) => el.href),
  );
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain(
    "application/manifest+json",
  );
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: "Niblie",
    start_url: "/app",
    scope: "/",
    display: "standalone",
  });

  for (const size of [192, 512]) {
    const icon = manifest.icons.find(
      (entry: { sizes: string }) => entry.sizes === `${size}x${size}`,
    );
    expect(icon.type).toBe("image/png");
    const image = await request.get(icon.src);
    expect(image.ok()).toBe(true);
    expect(await sharp(await image.body()).metadata()).toMatchObject({
      width: size,
      height: size,
      format: "png",
    });
  }

  for (const { url } of manifest.shortcuts) {
    expect(url).toMatch(/^\/app\//);
    const shortcut = await request.get(url, { maxRedirects: 0 });
    expect(shortcut.headers().location).toBe("/login");
  }
  await page.goto(manifest.start_url);
  await expect(page).toHaveURL(/\/login$/);
});
