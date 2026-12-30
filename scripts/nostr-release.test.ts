import { expect, test } from "bun:test";
import {
  generateSecretKey,
  getPublicKey,
  finalizeEvent,
  type EventTemplate,
} from "nostr-tools/pure";
import { linkedReleaseBody, note, publish, targets } from "./nostr-release";

const release = {
  id: 7,
  tag_name: "v1.2.3",
  published_at: "2026-01-01T00:00:00Z",
  prerelease: false,
  draft: false,
  body: "## What changed\n- **Show** visits\n- Improve [profiles](https://example.org)\n## Upgrading\n- Backup instructions",
};
const event = note(release, "org/project", false)!;
test("summarizes only highlights and uses a repeatable event for the same release", () => {
  expect(event.content).toBe(
    "Niblie v1.2.3 is out!\n\n• Show visits\n• Improve profiles\n\nhttps://github.com/org/project/releases/tag/v1.2.3\n#Niblie",
  );
  expect(note(release, "org/project", true)).toEqual(event);
  expect(
    note({ ...release, draft: true }, "org/project", true),
  ).toBeUndefined();
  expect(
    note(
      { ...release, body: "<!-- niblie-nostr-release -->" },
      "org/project",
      true,
    ),
  ).toBeUndefined();
  expect(
    note({ ...release, prerelease: true }, "org/project", false),
  ).toBeUndefined();
  expect(
    note({ ...release, prerelease: true }, "org/project", true)?.content,
  ).toContain("testing");
  expect(() =>
    note({ ...release, tag_name: "bad\nname" }, "org/project", true),
  ).toThrow();
});
const relays = ["wss://one.example", "wss://two.example"];
test("requires distinct secure relay targets", () => {
  expect(() => targets([relays[0], relays[0] + "/"])).toThrow();
  expect(() => targets([...relays, "ws://other.example"])).toThrow();
});
test("requires Amber approval for the expected author and exact event", async () => {
  const k = generateSecretKey(),
    author = getPublicKey(k);
  const signer = {
    connect: async () => {},
    getPublicKey: async () => author,
    signEvent: async (e: EventTemplate) => finalizeEvent({ ...e }, k),
  };
  let sent = 0;
  const send = async () => {
    sent++;
  };
  await expect(publish(event, "wrong", signer, relays, send)).rejects.toThrow();
  await expect(
    publish(
      event,
      author,
      {
        ...signer,
        signEvent: async (e) => finalizeEvent({ ...e, content: "altered" }, k),
      },
      relays,
      send,
    ),
  ).rejects.toThrow();
  expect(sent).toBe(0);
  await expect(
    publish(event, author, signer, relays, async (url) => {
      if (url.includes("one")) throw Error();
    }),
  ).rejects.toThrow();
  expect(await publish(event, author, signer, relays, send)).toStartWith(
    "https://njump.me/nevent1",
  );
  expect(sent).toBe(2);
});

test("never announces unsectioned bullets or upgrade notes", () => {
  const plain = note(
    { ...release, body: "- Skip this\n## Upgrading\n- Also skip this" },
    "org/project",
    true,
  )!;
  expect(plain.content).toBe(
    "Niblie v1.2.3 is out!\n\nhttps://github.com/org/project/releases/tag/v1.2.3\n#Niblie",
  );
});

test("only links to a complete Android asset on the exact release", () => {
  const apk = { name: "Niblie.apk", state: "uploaded", size: 123 };
  for (const asset of [
    { ...apk, size: 0 },
    { ...apk, state: "starter" },
    { ...apk, name: "Niblie.apk.sha256" },
  ]) {
    expect(
      note({ ...release, assets: [asset] }, "org/project", true, true),
    ).toEqual(event);
  }
  const stable = { ...release, assets: [apk] };
  const rc = { ...stable, tag_name: "v1.2.3-rc.14", prerelease: true };
  const beta = note(rc, "org/project", true, true)!.content;
  expect(beta).toContain(
    "https://github.com/org/project/releases/download/v1.2.3-rc.14/Niblie.apk",
  );
  expect(beta).not.toContain("zapstore.dev");
  expect(
    note({ ...rc, prerelease: false }, "org/project", true, true)!.content,
  ).not.toContain("zapstore.dev");
  expect(note(stable, "org/project", true)!.content).not.toContain(
    "zapstore.dev",
  );
  const text = note(stable, "org/project", false, true)!.content;
  expect(text).toContain(
    "https://github.com/org/project/releases/download/v1.2.3/Niblie.apk",
  );
  expect(text).toContain("https://github.com/org/project/releases/tag/v1.2.3");
  expect(text).toContain("https://zapstore.dev/apps/org.niblie.app");
});

test("a late APK still records the signed post once and preserves release edits", () => {
  const current = {
    ...release,
    body: release.body + "\nUpdated instructions",
    assets: [{ name: "Niblie.apk", state: "uploaded", size: 123 }],
  };
  const link = "https://njump.me/example";
  const body = linkedReleaseBody(
    release,
    current,
    "org/project",
    false,
    event,
    link,
  );
  expect(body).toContain(current.body);
  expect(body).toContain(link);
  expect(note({ ...current, body }, "org/project", true)).toBeUndefined();
  for (const changed of [
    body,
    current.body.replace("**Show** visits", "Delete visits"),
  ]) {
    expect(() =>
      linkedReleaseBody(
        release,
        { ...current, body: changed },
        "org/project",
        false,
        event,
        link,
      ),
    ).toThrow("Release changed");
  }
});
