import { SimplePool } from "nostr-tools/pool";
import { BunkerSigner, parseBunkerInput } from "nostr-tools/nip46";
import { decode, neventEncode } from "nostr-tools/nip19";
import { getPublicKey, verifyEvent, type Event } from "nostr-tools/pure";
import { normalizeURL } from "nostr-tools/utils";

type Release = {
  id: number;
  assets?: { name: string; state: string; size: number }[];
  tag_name: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string;
};
const marker = "<!-- niblie-nostr-release -->";
export function summary(body: string) {
  const lines = body.replace(/<!--[^]*?-->/g, "").split(/\r?\n/);
  const start = lines.findIndex((line) =>
    /^#+\s+what(?: changed|['’]s (?:changed|new))\s*$/i.test(line),
  );
  if (start < 0) return "";
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#+\s/.test(line)) break;
    if (!/^[-*] /.test(line)) continue;
    const text = line
      .slice(2)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+by @\S+ in https?:.*/i, "")
      .replace(/(?:https?:\/\/|nostr:)\S+/gi, "")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const first = text.split(/(?<=[.!?])\s+/)[0];
    const item =
      first.length > 140
        ? first.slice(0, 137).replace(/\s+\S*$/, "") + "…"
        : first;
    if (item && !items.includes(item)) items.push(item);
    if (items.length === 4) break;
  }
  return items.map((t) => "• " + t).join("\n");
}
export function note(
  release: Release,
  repo: string,
  manual: boolean,
  listed = false,
) {
  const { tag_name: tag, body, draft, prerelease, published_at } = release;
  if (
    draft ||
    !published_at ||
    (!manual && prerelease) ||
    body?.includes(marker)
  )
    return;
  if (!/^v?\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.+-]+)?$/.test(tag))
    throw Error("Unexpected release tag");
  const url =
    "https://github.com/" + repo + "/releases/tag/" + encodeURIComponent(tag);
  const apk = release.assets?.some(
    (asset) =>
      asset.name === "Niblie.apk" &&
      asset.state === "uploaded" &&
      asset.size > 0,
  );
  const install = apk
    ? [
        "Download Android APK\nhttps://github.com/" +
          repo +
          "/releases/download/" +
          encodeURIComponent(tag) +
          "/Niblie.apk",
        listed && !prerelease && /^v\d+\.\d+\.\d+$/.test(tag)
          ? "Niblie on Zapstore\nhttps://zapstore.dev/apps/org.niblie.app"
          : "",
      ]
        .filter(Boolean)
        .join("\n\n")
    : "";
  return {
    kind: 1,
    created_at: Math.floor(Date.parse(published_at) / 1000),
    tags: [
      ["t", "niblie"],
      ["r", url],
    ],
    content: [
      `Niblie ${tag} ${prerelease ? "is available for testing." : "is out!"}`,
      summary(body ?? ""),
      install,
      url + "\n#Niblie",
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}
export function targets(values: string[]) {
  const result = new Set<string>();
  for (const value of values) {
    const url = new URL(value);
    if (
      url.protocol !== "wss:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw Error("Invalid relay");
    result.add(normalizeURL(url.href));
  }
  if (result.size < 2 || result.size > 10)
    throw Error("Configure 2–10 distinct relays");
  return [...result];
}
type Note = NonNullable<ReturnType<typeof note>>;
export async function publish(
  event: Note,
  author: string,
  signer: Pick<BunkerSigner, "connect" | "getPublicKey" | "signEvent">,
  relays: string[],
  send: (url: string, event: Event) => Promise<unknown>,
) {
  const expected = JSON.stringify(event);
  await signer.connect();
  if ((await signer.getPublicKey()) !== author) throw Error("Wrong account");
  const signed: Event = JSON.parse(
    JSON.stringify(await signer.signEvent(event)),
  );
  const { kind, created_at, tags, content } = signed;
  if (
    signed.pubkey !== author ||
    JSON.stringify({ kind, created_at, tags, content }) !== expected ||
    !verifyEvent(signed)
  )
    throw Error("Unexpected signature");
  const urls = targets(relays);
  const results = await Promise.allSettled(
    urls.map(async (url) => send(url, signed)),
  );
  const accepted = urls.filter((_, i) => results[i].status === "fulfilled");
  if (accepted.length < 2) throw Error("Insufficient acknowledgements");
  return (
    "https://njump.me/" +
    neventEncode({ id: signed.id, author, relays: accepted.slice(0, 3) })
  );
}
async function sign(event: Note) {
  const env = process.env;
  const key = env.NOSTR_RELEASE_CLIENT_KEY ?? "";
  const uri = env.NOSTR_RELEASE_BUNKER_URI ?? "";
  const author = env.NOSTR_RELEASE_PUBKEY ?? "";
  if (!/^[a-f0-9]{64}$/.test(author) || !uri.startsWith("bunker://"))
    throw Error();
  const decoded = key.startsWith("nsec1") ? decode(key) : null;
  const secret =
    decoded?.type === "nsec"
      ? decoded.data
      : /^[a-f0-9]{64}$/i.test(key)
        ? new Uint8Array(Buffer.from(key, "hex"))
        : null;
  if (!secret || getPublicKey(secret) === author) throw Error();
  const pointer = await parseBunkerInput(uri);
  if (
    !pointer?.relays.length ||
    pointer.relays.some((url) => !url.startsWith("wss://"))
  )
    throw Error();
  const relays = targets(
    (
      env.NOSTR_RELEASE_RELAYS ||
      "wss://relay.primal.net,wss://relay.damus.io,wss://nos.lol"
    )
      .split(",")
      .map((s) => s.trim()),
  );
  const pool = new SimplePool();
  const signer = BunkerSigner.fromBunker(secret, pointer, {
    pool,
    onauth: () => {},
  });
  try {
    return await publish(event, author, signer, relays, async (url, signed) => {
      const relay = await pool.ensureRelay(url, { connectionTimeout: 15000 });
      relay.publishTimeout = 20000;
      await relay.publish(signed);
    });
  } finally {
    pool.destroy();
    secret.fill(0);
  }
}

async function main() {
  const env = process.env;
  if (env.GITHUB_ACTIONS !== "true") throw Error();
  const tag = env.RELEASE_TAG ?? "";
  const repo = env.GITHUB_REPOSITORY!;
  const api = "https://api.github.com/repos/" + repo + "/releases";
  async function request(path: string, body?: string): Promise<Release> {
    const response = await fetch(api + path, {
      method: body === undefined ? "GET" : "PATCH",
      headers: {
        Authorization: "Bearer " + env.GH_TOKEN,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify({ body }),
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  const release = await request("/tags/" + encodeURIComponent(tag));
  if (release.tag_name !== tag) throw Error();
  const event = note(
    release,
    repo,
    env.GITHUB_EVENT_NAME === "workflow_dispatch",
    env.ZAPSTORE_ENABLED === "true",
  );
  if (!event) {
    console.log("Skipped draft, prerelease or previously linked note.");
    return;
  }
  if (env.PUBLISH !== "true") {
    console.log("Preview only");
    await Bun.write(
      env.GITHUB_STEP_SUMMARY!,
      event.content
        .split("\n")
        .map((line) => "    " + line)
        .join("\n") + "\n",
    );
    return;
  }
  console.log("Waiting for approval in Amber.");
  // Keep library diagnostics and remote signing responses out of Actions logs.
  console.debug = console.warn = console.log = console.error = () => {};
  const link = await sign(event);
  process.stdout.write("Published " + link + "\n");
  const path = "/" + release.id;
  const current = await request(path);
  await request(
    path,
    linkedReleaseBody(
      release,
      current,
      repo,
      env.ZAPSTORE_ENABLED === "true",
      event,
      link,
    ),
  );
}
export function linkedReleaseBody(
  release: Release,
  current: Release,
  repo: string,
  listed: boolean,
  event: NonNullable<ReturnType<typeof note>>,
  link: string,
) {
  // Assets may finish uploading during approval. Compare the editable release
  // text against the asset snapshot used for the already-published event.
  if (
    JSON.stringify(
      note({ ...current, assets: release.assets }, repo, true, listed),
    ) !== JSON.stringify(event)
  )
    throw Error("Release changed after signing");
  return (
    (current.body ?? "").trimEnd() +
    "\n\n" +
    marker +
    "\nNostr release note: " +
    link +
    "\n"
  );
}
if (import.meta.main) {
  setTimeout(() => process.exit(1), 660000);
  main()
    .then(() => process.exit(0))
    .catch(() => {
      process.stderr.write(
        "Release note failed. Check the tag, Amber connection, relay acceptance and release permissions. Check for an existing post before retrying.\n",
      );
      process.exit(1);
    });
}
