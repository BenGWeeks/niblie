import { expect, test } from "bun:test";
import { createHlsRelay, mediaPlaylist } from "./hls-relay";
import { openLiveBuffer } from "./hls-buffer";
import { setTimeout as wait } from "node:timers/promises";

const access = {
  deviceId: "d",
  householdId: "h",
  viewer: "s",
  streamKey: "indoor camera",
};
const playlist =
  "#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:4\n#EXT-X-INDEPENDENT-SEGMENTS\n#EXTINF:1.000000,\n4.ts\n";
function fixture(ttl?: number) {
  const paths: string[] = [];
  const relay = createHlsRelay(async (key) => {
    paths.push("open " + key);
    return {
      closed: false,
      close() {
        paths.push("close");
      },
      playlist: async () => {
        paths.push("playlist");
        return playlist;
      },
      segment: async (name) => {
        paths.push(name);
        return new Uint8Array([0x47]);
      },
    };
  }, ttl);
  async function get(file: string, viewer = access) {
    return relay(
      new Request("https://example.test/live/" + file),
      file.split("?")[0],
      viewer,
    );
  }
  async function open(viewer = access) {
    const r = await get("index.m3u8", viewer);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    const body = await r.text();
    expect(body).not.toContain(access.streamKey);
    const child = body.trim().split("\n")[2];
    expect(child).toMatch(/^playlist\.m3u8\?session=[\da-f-]+$/);
    return child;
  }
  return { paths, get, open };
}

test("the player receives relative URLs and private, non-cacheable video", async () => {
  const { paths, get, open } = fixture();
  const child = await open();
  const media = await (await get(child)).text();
  const segment = media.trim().split("\n").at(-1)!;
  expect(segment).toBe(child.replace("playlist.m3u8", "segment.ts") + "&n=4");
  const result = await get(segment);
  expect(result.headers.get("content-type")).toBe("video/mp2t");
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(new Uint8Array(await result.arrayBuffer())).toEqual(
    new Uint8Array([0x47]),
  );
  expect(paths).toEqual(["open indoor camera", "playlist", "4"]);
});

test("playlists and segments stay bound to the original viewer and camera", async () => {
  const { paths, get, open } = fixture();
  const child = await open();
  const segment = child.replace("playlist.m3u8", "segment.ts");
  for (const key of Object.keys(access))
    for (const file of [child, segment + "&n=4"])
      await expect(
        get(file, { ...access, [key]: "other" }),
      ).rejects.toMatchObject({ status: 404 });
  for (const file of [
    child + "x",
    segment,
    segment + "&n=-2",
    segment + "&n=4%26x",
    child.replace("playlist.m3u8", "other"),
  ])
    await expect(get(file)).rejects.toMatchObject({ status: 404 });
  expect(paths).toHaveLength(1);
});

test("one buffer per camera, independent sessions, final viewer expiry stops the stream", async () => {
  const { paths, get, open } = fixture(35);
  const first = await open();
  const second = await open({ ...access, viewer: "second" });
  expect(first).not.toBe(second);
  expect(paths).toHaveLength(1);
  await expect(get(second)).rejects.toMatchObject({ status: 404 });
  await wait(90);
  expect(paths).toEqual(["open indoor camera", "close"]);
  await expect(get(first)).rejects.toMatchObject({ status: 404 });
});

test("no external URLs, directory traversal, encryption keys or non-video responses", async () => {
  for (const value of [
    "https://example.test/",
    "../1.ts",
    '#EXT-X-KEY:URI="foreign"',
    "segment.ts?id=local123&n=1&extra=2",
  ])
    expect(() => mediaPlaylist(playlist + value, "opaque")).toThrow();
  await expect(
    openLiveBuffer("sample", async () => new Response("<html>")),
  ).rejects.toMatchObject({ status: 503 });
});
