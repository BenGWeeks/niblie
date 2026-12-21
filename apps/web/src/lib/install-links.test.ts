import { expect, test } from "bun:test";
import {
  androidDownload,
  androidRelease,
  mobilePlatform,
  testFlightJoin,
} from "./install-links";
test("Android downloads can only select a release tag on Niblie's GitHub", () => {
  expect(androidDownload).toBe(
    "https://github.com/BenGWeeks/niblie/releases/download/v1.0.0-rc.11/Niblie.apk",
  );
  for (const tag of ["v1.0.0", "v1.0.0-rc.10", "v2.0.1-rc.2"]) {
    expect(androidRelease(tag)).toBe(
      `https://github.com/BenGWeeks/niblie/releases/download/${tag}/Niblie.apk`,
    );
  }
  for (const tag of [
    "",
    "https://elsewhere.invalid",
    "v1.0.0?token=x",
    "v1.2.3/../../",
    "v1.0.0-rc.2#secret",
  ])
    expect(androidRelease(tag)).toBe(androidDownload);
});
test("phone downloads distinguish Android, iOS, iPad desktop mode and desktop", () => {
  expect(mobilePlatform("iPhone; CPU iPhone OS")).toBe("ios");
  expect(mobilePlatform("Linux; Android 16; Mobile")).toBe("android");
  expect(mobilePlatform("Mozilla/5.0 (Macintosh)", 5)).toBe("ios");
  expect(mobilePlatform("Mozilla/5.0 (Macintosh)", 0)).toBeNull();
  expect(mobilePlatform("Linux x86_64")).toBeNull();
});
test("only a public Apple beta join URL can replace the TestFlight download", () => {
  const valid = "https://testflight.apple.com/join/Abcd1234";
  expect(testFlightJoin(valid)).toBe(valid);
  for (const link of [
    undefined,
    "",
    valid + "?redirect=other",
    valid + "/more",
    valid.replace("apple.com", "apple.com.invalid"),
    valid.replace("https", "http"),
    "https://testflight.apple.com/",
  ])
    expect(testFlightJoin(link)).toBeUndefined();
});
