import { expect, test } from "bun:test";
import { version } from "../../package.json";
import { serverVersion } from "./server-version";

test("the web label follows the package and only shows a short revision", () => {
  expect(serverVersion("")).toBe(version);
  expect(serverVersion("abc0123")).toBe(version + " · abc0123");
  for (const length of [12, 40, 64]) {
    expect(serverVersion("abc0123".padEnd(length, "f"))).toBe(
      version + " · abc0123",
    );
  }
  for (const invalid of ["main", "abc0123:private", "abc012", "a".repeat(39)]) {
    expect(serverVersion(invalid)).toBe(version);
  }
});
