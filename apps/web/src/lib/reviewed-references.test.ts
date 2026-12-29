import { test, expect } from "bun:test";
import { reviewedReferences } from "./reviewed-references";
function clip(i: number, deviceId = "a", minute = i * 60) {
  return {
    id: String(i),
    deviceId,
    startedAt: new Date(minute * 60000),
    petId: null,
    petIds: ["p"],
    recognition: { stillLabels: [{ petId: "p", preview: { frame: 1 } }] },
  };
}
test("balances cameras and time bands even when one camera has a backlog", () => {
  const clips = Array.from({ length: 300 }, (_, i) => clip(i));
  clips.push(
    ...Array.from({ length: 100 }, (_, i) => clip(i + 300, "b", i * 1440)),
  );
  const picked = reviewedReferences(clips, "p");
  expect(picked).toHaveLength(60);
  expect(picked.filter((c) => c.deviceId === "b")).toHaveLength(30);
  expect(
    new Set(
      picked
        .filter((c) => c.deviceId === "a")
        .map((c) => Math.floor(c.startedAt.getUTCHours() / 4)),
    ).size,
  ).toBe(6);
  expect(reviewedReferences([...clips].reverse(), "p")).toEqual(picked);
});
test("spaces adjacent clips even across a UTC time boundary, independently for each camera", () => {
  const picks = reviewedReferences(
    [
      clip(1, "a", 239),
      clip(2, "a", 240),
      clip(3, "b", 241),
      clip(4, "a", 250),
    ],
    "p",
  );
  expect(picks.map((c) => c.id).sort()).toEqual(["1", "3", "4"]);
});
test("requires the right reviewed crop when two animals share a recording", () => {
  const shared = { ...clip(1), petIds: ["p", "q"] };
  expect(reviewedReferences([shared], "p")).toEqual([shared]);
  expect(reviewedReferences([shared], "q")).toEqual([]);
  expect(reviewedReferences([{ ...shared, recognition: null }], "q")).toEqual(
    [],
  );
  expect(reviewedReferences([{ ...shared, petIds: ["q"] }], "p")).toEqual([]);
});
test("keeps the full video decode budget and supports single-pet legacy reviews", () => {
  const clips = Array.from({ length: 50 }, (_, i) => ({
    ...clip(i),
    petId: "p",
    petIds: [],
    recognition: null,
  }));
  expect(reviewedReferences(clips, "p")).toHaveLength(12);
  expect(reviewedReferences(clips, "q")).toHaveLength(0);
});
test("prefers a labelled crop over an unmarked full clip within a time band", () => {
  const still = clip(1);
  expect(
    reviewedReferences(
      [still, { ...clip(2, "a", 62), recognition: null }],
      "p",
    ),
  ).toEqual([still]);
});
test("a missing reviewed crop cannot fall back to whole-clip decoding", () => {
  const incomplete = {
    ...clip(1),
    petIds: ["p", "q"],
    recognition: { stillLabels: [{ petId: "p" }] },
  };
  expect(reviewedReferences([incomplete], "p")).toEqual([]);
});
