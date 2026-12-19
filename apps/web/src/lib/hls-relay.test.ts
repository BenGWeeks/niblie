import { describe, expect, test } from "bun:test";
import { createHlsRelay, mediaPlaylist } from "./hls-relay";

const access = { deviceId: "d", viewer: "s", householdId: "h", streamKey: "indoor camera" };
const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=192000,CODECS="avc1.420029"\nhls/playlist.m3u8?id=local123\n';
const playlist = "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:4\n#EXTINF:0.500,\nsegment.ts?id=local123&n=4\n";
const url = "https://example.test/api/v1/devices/d/live/";
function fixture(type = "video/mp2t", index = master) {
  const paths: string[] = [];
  const relay = createHlsRelay(async (path) => {
    paths.push(path);
    if (path.startsWith("/api/stream.")) return new Response(index);
    if (path.startsWith("/api/hls/playlist.")) return new Response(playlist);
    return new Response(new Uint8Array([0x47]), { headers: { "Content-Type": type } });
  });
  function get(file: string, viewer = access) {
    return relay(new Request(url + file), file.split("?")[0], viewer);
  }
  async function open() {
    const response = await get("index.m3u8");
    const body = await response.text();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(body).not.toContain("local123");
    expect(body).not.toContain(access.streamKey);
    const child = body.trim().split("\n")[2];
    expect(child).toMatch(/^playlist\.m3u8\?session=[\da-f-]+$/);
    return child;
  }
  return { paths, get, open };
}

describe("authenticated camera relay", () => {
  test("only exposes relative paths and streams private video through the same origin", async () => {
    const { paths, get, open } = fixture();
    const child = await open();
    const media = await (await get(child)).text();
    expect(media).not.toContain("local123");
    const segment = media.trim().split("\n").at(-1)!;
    expect(segment).toBe(child.replace("playlist.m3u8", "segment.ts") + "&n=4");
    const result = await get(segment);
    expect(result.headers.get("content-type")).toBe("video/mp2t");
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(new Uint8Array([0x47]));
    expect(paths).toEqual([
      "/api/stream.m3u8?src=indoor%20camera",
      "/api/hls/playlist.m3u8?id=local123",
      "/api/hls/segment.ts?id=local123&n=4",
    ]);
  });

  test("every playlist and segment is confined to one signed-in viewer and camera", async () => {
    const { paths, get, open } = fixture();
    const child = await open();
    const segment = child.replace("playlist.m3u8", "segment.ts");
    for (const key of Object.keys(access)) {
      for (const file of [child, segment + "&n=4"])
        await expect(get(file, { ...access, [key]: "other" })).rejects.toMatchObject({ status: 404 });
    }
    for (const file of [child + "x", segment, segment + "&n=-2", segment + "&n=4%26x", child.replace("playlist.m3u8", "other")])
      await expect(get(file)).rejects.toMatchObject({ status: 404 });
    expect(paths).toHaveLength(1);
  });

  test("rejects malformed playlists, unrelated streams and non-video responses", async () => {
    for (const value of ["https://example.test/", "segment.ts?id=other&n=1", '#EXT-X-KEY:URI="foreign"', "segment.ts?id=local123&n=1&extra=2"])
      expect(() => mediaPlaylist(playlist + value, "local123", "opaque")).toThrow();
    await expect(fixture("video/mp2t", master.replace("hls/", "https://example.test/")).get("index.m3u8"))
      .rejects.toMatchObject({ status: 502 });
    const { get, open } = fixture("text/html");
    await expect(get((await open()).replace("playlist.m3u8", "segment.ts") + "&n=4"))
      .rejects.toMatchObject({ status: 502 });
  });
});
