import { test, expect } from "bun:test";
import {
  TruncatedAppearanceResult,
  verifyPresence,
  verifyAppearance,
} from "./verify";
async function fixture(
  respond: (images: string[], call: number, content: string) => Response,
) {
  let calls = 0;
  const previous = process.env.LOCAL_VISION_URL;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      const body = (await request.json()) as {
        messages: { images: string[]; content: string }[];
      };
      return respond(
        body.messages[0].images,
        ++calls,
        body.messages[0].content,
      );
    },
  });
  process.env.LOCAL_VISION_URL = `http://127.0.0.1:${server.port}`;
  return {
    calls: () => calls,
    close() {
      server.stop(true);
      if (previous === undefined) delete process.env.LOCAL_VISION_URL;
      else process.env.LOCAL_VISION_URL = previous;
    },
  };
}
const answer = (animalVisible: boolean) =>
  Response.json({ message: { content: JSON.stringify({ animalVisible }) } });
test("presence sees animals between the formerly selected first/middle/last frames", async () => {
  const f = await fixture((images) =>
    answer(images.includes("animal-at-seven")),
  );
  try {
    const images = Array.from({ length: 12 }, (_, i) =>
      i === 7 ? "animal-at-seven" : "empty",
    );
    expect(await verifyPresence(images)).toBe(true);
    expect(f.calls()).toBe(2);
  } finally {
    f.close();
  }
});
test("negative presence requires every candidate batch to return false", async () => {
  const f = await fixture(() => answer(false));
  try {
    expect(await verifyPresence(Array(12).fill("empty"))).toBe(false);
    expect(f.calls()).toBe(3);
  } finally {
    f.close();
  }
});
test("failed verification remains retryable instead of becoming a negative label", async () => {
  const f = await fixture((_, call) =>
    call >= 2 ? new Response("Unavailable", { status: 503 }) : answer(false),
  );
  try {
    await expect(verifyPresence(Array(12).fill("empty"))).rejects.toThrow(
      "unavailable",
    );
  } finally {
    f.close();
  }
});

const verdict = (value: unknown) =>
  Response.json({ message: { content: JSON.stringify(value) } });
const animal = {
  id: "not-for-prompt",
  color: "#b6c8a5",
  species: "cat",
  breed: "Siamese",
};
test("appearance verifier retries busy local service, drops display metadata, preserves veto", async () => {
  let prompt = "";
  const f = await fixture((images, call, text) => {
    prompt = text;
    if (call === 1) return new Response("busy", { status: 429 });
    return verdict({ confirmed: false, reason: "Conflicting appearance" });
  });
  try {
    expect(await verifyAppearance(["one", "two"], ["reference"], animal)).toBe(
      false,
    );
    expect(f.calls()).toBe(2);
    expect(prompt).toContain(animal.breed);
    expect(prompt).not.toContain(animal.color);
    expect(prompt).not.toContain(animal.id);
  } finally {
    f.close();
  }
});
test("a truncated answer cannot become an identity even if it contains a verdict", async () => {
  const f = await fixture((_, call) => {
    const content = JSON.stringify({
      confirmed: true,
      reason: "Same markings",
    });
    return Response.json({
      done_reason: call === 1 ? "length" : "stop",
      message: { content },
    });
  });
  try {
    await expect(
      verifyAppearance(["frame"], ["reference"], animal),
    ).rejects.toBeInstanceOf(TruncatedAppearanceResult);
    expect(await verifyAppearance(["frame"], ["reference"], animal)).toBe(true);
  } finally {
    f.close();
  }
});
test("missing or malformed appearance verdicts are errors, not persistent negatives", async () => {
  const responses = [
    {},
    null,
    { confirmed: "true", reason: "invalid" },
    { confirmed: true },
    { confirmed: true, reason: "" },
    { confirmed: false, reason: "ambiguous", extra: true },
  ];
  const f = await fixture((_, call) => verdict(responses[call - 1]));
  try {
    for (const _ of responses)
      await expect(
        verifyAppearance(["one", "two"], ["ref"], animal),
      ).rejects.toThrow("Invalid appearance result");
  } finally {
    f.close();
  }
});

test("a valid affirmative verdict confirms the proposed match", async () => {
  const f = await fixture(() =>
    verdict({ confirmed: true, reason: "Same markings" }),
  );
  try {
    expect(await verifyAppearance(["one", "two"], ["reference"], animal)).toBe(
      true,
    );
  } finally {
    f.close();
  }
});
test("malformed presence verdicts cannot reclassify a clip", async () => {
  const responses = [
    null,
    {},
    { animalVisible: "false" },
    { animalVisible: false, extra: true },
  ];
  const f = await fixture((_, call) => verdict(responses[call - 1]));
  try {
    for (const _ of responses)
      await expect(verifyPresence(["one"])).rejects.toThrow(
        "Invalid presence result",
      );
  } finally {
    f.close();
  }
});
