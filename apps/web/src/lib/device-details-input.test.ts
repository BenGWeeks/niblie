import { expect, test } from "bun:test";
import { parseDeviceDetails } from "./device-details";

test("an interrupted or malformed snapshot leaves independent alerts available", () => {
  for (const text of [null, "", "{", "null", "[]", "false"]) {
    expect(parseDeviceDetails(text)("camera")).toEqual({});
  }
  const get = parseDeviceDetails(
    '{"one":{"online":true},"other":{"online":"wrong"}}',
  );
  expect(get("one")).toEqual({ online: true });
  expect(get("other")).toEqual({});
});
