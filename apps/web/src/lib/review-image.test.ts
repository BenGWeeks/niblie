import { expect, test } from "bun:test";
import { animalRegion, reviewLayout } from "./still-review";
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

test("leave context in the still without enlarging small detections to twice the source scale", () => {
  const small = animalRegion([430, 210, 550, 330], 960, 540)!;
  expect(small.width).toBeGreaterThanOrEqual(528);
  expect(small.height).toBeGreaterThanOrEqual(442);
  const wide = animalRegion([240, 60, 760, 520], 960, 540)!;
  expect(wide.width).toBeGreaterThanOrEqual(858);
  expect(wide.height).toBe(540);
});

test("the outline follows the same source pixels in both views at different camera ratios", () => {
  for (const h of [480, 540, 720, 960, 1280]) {
    for (const box of [
      [0, 0, 260, 220],
      [740, h - 270, 960, h],
      [300, 140, 530, 400],
      [2, 2, 29, 29],
    ]) {
      for (const full of [true, false]) {
        const layout = reviewLayout(box, 960 / h, full)!;
        const { photo, outline } = layout;
        const [x, y, r, b] = box;
        const n = parseFloat;
        expect(
          ((n(outline.left) - n(photo.left)) * 960) / n(photo.width),
        ).toBeCloseTo(x);
        expect(
          ((n(outline.top) - n(photo.top)) * h) / n(photo.height),
        ).toBeCloseTo(y);
        expect((n(outline.width) * 960) / n(photo.width)).toBeCloseTo(r - x);
        expect((n(outline.height) * h) / n(photo.height)).toBeCloseTo(b - y);
        expect(n(outline.left) + n(outline.width)).toBeLessThanOrEqual(100.001);
        expect(n(outline.top) + n(outline.height)).toBeLessThanOrEqual(100.001);
        if (full) expect(n(photo.width)).toBe(100);
      }
    }
  }
  expect(reviewLayout([0, 0, 10, 10], NaN, false)).toBeUndefined();
  expect(reviewLayout([0, 400, 160, 200], 16 / 9, false)).toBeUndefined();
  expect(reviewLayout([40, 38, 46, 46], 16 / 9, false)?.canZoom).toBe(false);
});
