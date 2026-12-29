import { isGoat } from "../../apps/web/src/lib/animal-species";
import { describe, expect, test } from "bun:test";
import {
  coversDetections,
  compatible,
  matchFrames,
  matchWithEvidence,
  matchMoment,
  coherentReferences,
  type Example,
  type Detection,
} from "./matching";
const vector = (index: number) =>
  Array.from({ length: 512 }, (_, i) => (i === index ? 1 : 0));
const detection = (index: number): Detection => ({
  species: "cat",
  box: [0, 0, 100, 100],
  detectionScore: 0.95,
  embedding: vector(index),
});
const example = (
  id: string,
  petId: string,
  index: number,
  source: Example["source"] = "gallery",
): Example => ({
  id,
  petId,
  species: "cat",
  source,
  version: "1",
  embedding: vector(index),
  detectedSpecies: "cat",
});
test("declined pets cannot win a new pass and the alternative still needs visual evidence", async () => {
  const refs = [
    example("a", "first", 0),
    example("b", "first", 0),
    example("c", "other", 1),
    example("d", "other", 1),
  ];
  const d = { ...detection(0), embedding: [0.8, 0.6, ...Array(510).fill(0)] };
  const frames = [[d], [d]];
  const ids = async (excluded: string[]) =>
    (await matchMoment(frames, refs, undefined, excluded)).result.matches.map(
      (m) => m.petId,
    );
  expect(await ids([])).toEqual(["first"]);
  expect(await ids(["first"])).toEqual(["other"]);
  expect(await ids(["first", "other"])).toEqual([]);
  expect(
    (
      await matchMoment([[detection(0)], [detection(0)]], refs, undefined, [
        "first",
      ])
    ).result.matches,
  ).toEqual([]);
});
describe("conservative individual matching", () => {
  test("a stronger middle pose cannot displace two independent detail views", async () => {
    const refs = [example("a", "cat-a", 0), example("b", "cat-a", 0)];
    const endpoint = {
      ...detection(0),
      embedding: [0.8, 0.6, ...Array(510).fill(0)],
    };
    const seed = [[endpoint]];
    for (const middle of [[], [detection(0)]]) {
      const frames: Detection[][] = Array.from({ length: 12 }, () => []);
      frames[0] = [endpoint];
      frames[1] = middle;
      frames[2] = [endpoint];
      const progressive = await matchMoment(
        seed,
        refs,
        async () => seed,
        [],
        async () => frames,
      );
      const retry = await matchMoment(
        frames,
        refs,
        undefined,
        [],
        undefined,
        "detail",
      );
      for (const result of [progressive, retry]) {
        expect(result.result.matches.map((m) => m.petId)).toEqual(["cat-a"]);
        expect(
          result.evidence.get("cat-a")?.observations.map((o) => o.frameIndex),
        ).toEqual([0, 2]);
      }
    }
  });
  test("detail fallback keeps three separated frames and ranks the best preview first", async () => {
    const weak = {
      ...detection(0),
      embedding: [0.8, 0.6, ...Array(510).fill(0)],
    };
    const frames = [[weak], [detection(0)], [weak], [], [detection(0)]];
    const result = await matchMoment(
      frames,
      [example("a", "cat-a", 0)],
      undefined,
      [],
      undefined,
      "detail",
    );
    expect(
      result.evidence.get("cat-a")?.observations.map((o) => o.frameIndex),
    ).toEqual([4, 0, 2]);
  });
  test("a second set can support a brief sighting but must pass independently and agree", async () => {
    const refs = [
      example("a", "cat-a", 0),
      example("b", "cat-a", 0),
      example("c", "cat-b", 1),
      example("d", "cat-b", 1),
    ];
    const one = [[detection(0)]];
    const two = [[detection(0)], [detection(0)]];
    const other = [[detection(1)], [detection(1)]];
    const weak = await matchMoment(one, refs, async () => one);
    expect(weak.result.matches).toEqual([]);
    expect(
      (await matchMoment(one, refs, async () => other)).result.matches,
    ).toEqual([]);
    const good = await matchMoment(one, refs, async () => [[], ...two]);
    expect(good.alternate).toBeTrue();
    expect(good.result.matches.map((m) => m.petId)).toEqual(["cat-a"]);
    expect(
      good.evidence.get("cat-a")?.observations.map((o) => o.frameIndex),
    ).toEqual([1, 2]);
    const unexpected = async (): Promise<Detection[][]> => {
      throw Error("should not resample");
    };
    expect((await matchMoment(two, refs, unexpected)).alternate).toBeFalse();
    expect((await matchMoment([[]], refs, unexpected)).alternate).toBeFalse();
    expect((await matchMoment(one, refs)).result.matches).toEqual([]);
    expect(
      (
        await matchMoment(
          one,
          refs,
          async () => one,
          [],
          async () => two,
        )
      ).result.matches,
    ).toEqual([]);
    expect(
      (await matchMoment(one, refs, async () => [other[0]], [], unexpected))
        .result.matches,
    ).toEqual([]);
    expect(
      (await matchMoment([[detection(2)]], refs, unexpected, [], unexpected))
        .result.matches,
    ).toEqual([]);
    const retryDetail = async (frames: Detection[][]) =>
      (
        await matchMoment(
          frames,
          refs,
          undefined,
          ["cat-b"],
          undefined,
          "detail",
        )
      ).result.matches.map((m) => m.petId);
    expect(await retryDetail(two)).toEqual([]);
    expect(await retryDetail([two[0], [], two[1]])).toEqual(["cat-a"]);
    const recovered = await matchMoment(
      one,
      refs,
      async () => one,
      [],
      async () => [two[0], [], two[1]],
    );
    expect(recovered.result.matches.map((m) => m.petId)).toEqual(["cat-a"]);
    expect(recovered.alternate).toBeTrue();
    expect(
      (await matchMoment(one, refs, async () => other, [], unexpected)).result
        .matches,
    ).toEqual([]);
    expect(
      (await matchMoment(one, refs, async () => two, [], unexpected)).alternate,
    ).toBeTrue();
    expect(
      (
        await matchMoment(
          one,
          refs,
          async () => one,
          [],
          async () => one,
        )
      ).result.matches,
    ).toEqual([]);
    expect(
      (
        await matchMoment(
          one,
          refs,
          async () => one,
          ["cat-a"],
          async () => two,
        )
      ).result.matches,
    ).toEqual([]);
  });
  test("requires repeated frames and independent supporting references", () => {
    const refs = [
      example("a", "cat-a", 0),
      example("b", "cat-a", 0),
      example("c", "cat-b", 1),
    ];
    expect(matchFrames([[detection(0)]], refs).matches).toEqual([]);
    expect(
      matchFrames([[detection(0)], [detection(0)]], refs).matches[0].petId,
    ).toBe("cat-a");
    expect(
      matchFrames([[detection(0)], [detection(0)]], refs.slice(1)).matches,
    ).toEqual([]);
  });
  test("similar cats stay uncertain rather than choosing the nearest arbitrarily", () => {
    const refs = [
      example("a", "cat-a", 0),
      example("b", "cat-a", 0),
      example("c", "cat-b", 0),
      example("d", "cat-b", 0),
    ];
    expect(matchFrames([[detection(0)], [detection(0)]], refs).status).toBe(
      "uncertain",
    );
  });
  test("confirmed moments add useful appearances; revoking them removes that support", () => {
    const photos = [example("a", "cat-a", 0), example("b", "cat-b", 1)];
    const frames = [[detection(2)], [detection(2)]];
    expect(matchFrames(frames, photos).matches).toEqual([]);
    const confirmed = [
      example("visit-a", "cat-a", 2, "confirmed-moment"),
      example("visit-b", "cat-a", 2, "confirmed-moment"),
    ];
    expect(
      matchFrames(frames, [...photos, ...confirmed]).matches[0].petId,
    ).toBe("cat-a");
    expect(matchFrames(frames, [...photos, confirmed[0]]).matches).toEqual([]);
  });
  test("multiple samples from one clip cannot masquerade as independent examples", () => {
    const refs = [
      example("same-visit", "cat-a", 0, "confirmed-moment"),
      example("same-visit", "cat-a", 0, "confirmed-moment"),
    ];
    expect(matchFrames([[detection(0)], [detection(0)]], refs).matches).toEqual(
      [],
    );
  });
  test("unrelated species and empty views never acquire a cat identity", () => {
    const refs = [example("a", "cat-a", 0), example("b", "cat-a", 0)];
    expect(matchFrames([[], []], refs).matches).toEqual([]);
    expect(
      matchFrames(
        [
          [{ ...detection(0), species: "horse" }],
          [{ ...detection(0), species: "horse" }],
        ],
        refs,
      ).matches,
    ).toEqual([]);
  });
});

test("clip labels exclude a passing animal and reject equally ambiguous groups", () => {
  const main = [
    example("visit", "cat-a", 0, "confirmed-moment"),
    example("visit", "cat-a", 0, "confirmed-moment"),
    example("visit", "cat-a", 0, "confirmed-moment"),
  ];
  const passer = [
    example("visit", "cat-a", 1, "confirmed-moment"),
    example("visit", "cat-a", 1, "confirmed-moment"),
  ];
  expect(coherentReferences([...main, ...passer])).toHaveLength(3);
  expect(coherentReferences([...main.slice(0, 2), ...passer])).toEqual([]);
});

test("one reference needs stronger evidence across at least three frames", () => {
  const refs = [example("portrait", "cat-a", 0)];
  expect(matchFrames([[detection(0)], [detection(0)]], refs).matches).toEqual(
    [],
  );
  expect(
    matchFrames([[detection(0)], [detection(0)], [detection(0)]], refs)
      .matches[0],
  ).toMatchObject({ petId: "cat-a", support: 1, frames: 3 });
});

test("invalid zero-feature references are discarded without stalling the worker", () => {
  const invalid = {
    ...example("visit", "cat-a", 0, "confirmed-moment"),
    embedding: Array(512).fill(0),
  };
  expect(coherentReferences([invalid])).toEqual([]);
});

test("a weak vote cannot cancel two independently supported frames or leak into verification", () => {
  const refs = [
    example("a", "cat", 0),
    example("b", "cat", 1),
    example("dog", "other", 2),
  ];
  const strong = {
    ...detection(0),
    embedding: vector(0).map((_, i) => (i === 0 ? 0.8 : i === 1 ? 0.6 : 0)),
  };
  const weak = {
    ...detection(0),
    embedding: vector(0).map((_, i) =>
      i === 0 ? 0.51 : i === 3 ? Math.sqrt(1 - 0.51 ** 2) : 0,
    ),
  };
  const other = { ...detection(2), box: [5, 5, 10, 10] };
  const { result, evidence } = matchWithEvidence(
    [[], [weak], [other, strong], [strong], []],
    refs,
  );
  expect(result.matches).toEqual([
    { petId: "cat", similarity: 0.8, margin: 0.8, support: 2, frames: 2 },
  ]);
  expect(evidence.get("cat")?.observations).toEqual(
    [2, 3].map((frameIndex) => ({
      frameIndex,
      box: strong.box,
      detectionScore: strong.detectionScore,
    })),
  );
  expect(evidence.get("cat")?.references.map((r) => r.id)).toEqual(["a", "b"]);
  expect(JSON.stringify(result)).not.toContain("embedding");
  expect(matchFrames([[strong], [weak], [weak]], refs).matches).toEqual([]);
  expect(matchFrames([[strong, strong], [weak]], refs).matches).toEqual([]);
});
test("a strong single reference still needs three distinct qualifying frames", () => {
  const refs = [example("one", "cat", 0)];
  const weak = {
    ...detection(0),
    embedding: vector(0).map((_, i) =>
      i === 0 ? 0.54 : i === 1 ? Math.sqrt(1 - 0.54 ** 2) : 0,
    ),
  };
  const strong = detection(0);
  expect(matchFrames([[strong], [strong], [weak]], refs).matches).toEqual([]);
  const { result, evidence } = matchWithEvidence(
    [[strong], [weak], [strong], [strong]],
    refs,
  );
  expect(result.matches[0]).toMatchObject({ frames: 3, support: 1 });
  expect(evidence.get("cat")?.observations.map((o) => o.frameIndex)).toEqual([
    0, 2, 3,
  ]);
});

test("a verified goat can match repeated quadruped proposals without conflating sheep and goats", () => {
  const goats = ["a", "b"].map((id) => ({
    ...example(id, "goat-a", 0),
    species: "Pygmy goat",
    detectedSpecies: "goat",
  }));
  const cameras = (species: string) => [
    [{ ...detection(0), species }],
    [{ ...detection(0), species }],
  ];
  expect(compatible("Goat", "sheep")).toBe(false);
  for (const label of ["dog", "cat", "sheep", "cow", "horse", "goat"]) {
    expect(
      matchFrames(cameras(label), goats).matches.map((m) => m.petId),
    ).toEqual(["goat-a"]);
  }
  for (const label of ["bird", "person", "unknown"]) {
    expect(matchFrames(cameras(label), goats).matches).toEqual([]);
  }
  expect(
    matchFrames(
      cameras("sheep"),
      goats.map((g) => ({ ...g, detectedSpecies: "sheep" })),
    ).matches,
  ).toEqual([]);
  expect(
    matchFrames(cameras("cat"), [...goats, example("c", "cat-a", 0)]).matches,
  ).toEqual([]);
  expect(matchFrames(cameras("dog"), goats.slice(0, 1)).matches).toEqual([]);
  expect(
    matchFrames(
      cameras("cat"),
      goats.map((g) => ({ ...g, embedding: vector(2) })),
    ).matches,
  ).toEqual([]);
});

test("goat imports accept common compound names and separators without matching other species", () => {
  for (const species of [
    "Goat",
    "Pygmy goat",
    "billygoat",
    "pygmy_goat",
    "NannyGoats",
    "goat_kid",
  ])
    expect(isGoat(species)).toBe(true);
  for (const species of ["Goatfish", "scapegoat", "goatee", "Cat"])
    expect(isGoat(species)).toBe(false);
});

test("a visitor in different frames prevents early expiry even with a peak count of one", () => {
  const refs = [example("a", "regular", 0), example("b", "regular", 0)];
  const regular = [[detection(0)], [detection(0)]];
  const sequential = [...regular, [detection(1)], [detection(1)]];
  const result = matchFrames(sequential, refs);
  expect(result.maxVisibleAnimals).toBe(1);
  expect(coversDetections(sequential, result.matches)).toBe(false);
  expect(coversDetections(regular, result.matches)).toBe(true);
});
