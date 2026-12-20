import { expect, test } from "bun:test";
import { activityLabels } from "./frame-activity";
test("changes across samples do not invent arrivals or exits around uncertain frames", () => {
  const frames = [[], [0], [0, 1], [1], [], [1]].map((pets, index) => ({
    pets,
    other: false,
    unclear: index === 4,
  }));
  expect(activityLabels(frames, ["A", "B"])).toEqual([
    "No pet visible",
    "A appears",
    "B appears",
    "A leaves view",
    "Unclear",
    "B in view",
  ]);
});
