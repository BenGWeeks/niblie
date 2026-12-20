import { expect, test } from "bun:test";
import { animalRegion } from "./review-image";
test("close-ups keep the complete animal in bounds at all four corners", () => {
  for (const [x, y, r, b] of [
    [0, 0, 200, 260],
    [760, 280, 960, 540],
    [400, 0, 580, 540],
    [100, 320, 960, 540],
  ]) {
    const crop = animalRegion([x, y, r, b], 960, 540)!;
    expect(crop.left).toBeGreaterThanOrEqual(0);
    expect(crop.top).toBeGreaterThanOrEqual(0);
    expect(crop.left).toBeLessThanOrEqual(x);
    expect(crop.top).toBeLessThanOrEqual(y);
    expect(crop.left + crop.width).toBeGreaterThanOrEqual(r);
    expect(crop.top + crop.height).toBeGreaterThanOrEqual(b);
    expect(crop.left + crop.width).toBeLessThanOrEqual(960);
    expect(crop.top + crop.height).toBeLessThanOrEqual(540);
  }
  expect(animalRegion([0, 0, 50, 30], 960, 540)).toBeUndefined();
  expect(animalRegion([200, 20, 160, 380], 960, 540)).toBeUndefined();
});
