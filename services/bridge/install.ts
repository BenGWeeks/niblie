import { mkdir, writeFile, chmod } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
const version = "v1.9.15-petlibro.1";
if (process.platform !== "linux" || !["x64", "arm64"].includes(process.arch))
  throw new Error(
    "The pinned bridge installer currently supports Linux x64 and arm64. See docs/bridge.md for other hosts.",
  );
const asset = `go2rtc_${version}_linux_${process.arch === "x64" ? "amd64" : "arm64"}.tar.gz`;
const base = `https://github.com/tannerln7/go2rtc/releases/download/${version}/`;
async function download(name: string) {
  const r = await fetch(base + name);
  if (!r.ok) throw new Error(`Release download failed (${r.status}).`);
  return r;
}
const sums = await (await download("SHA256SUMS")).text();
const expected = sums
  .split("\n")
  .find((line) => line.trim().split(/\s+/).at(-1)?.replace(/^\*/, "") === asset)
  ?.split(/\s+/)[0];
if (!expected || !/^[a-f0-9]{64}$/.test(expected))
  throw new Error("Release checksum is missing.");
const bytes = new Uint8Array(await (await download(asset)).arrayBuffer());
if (createHash("sha256").update(bytes).digest("hex") !== expected)
  throw new Error("Release checksum did not match.");
const dir = resolve(".bridge", version);
await mkdir(dir, { recursive: true });
await writeFile(resolve(dir, asset), bytes);
const result = Bun.spawnSync([
  "tar",
  "-xzf",
  resolve(dir, asset),
  "-C",
  dir,
  "go2rtc",
  "petlibro-resolve",
  "LICENSE-go2rtc",
  "LICENSE-petlibro-local",
]);
if (result.exitCode !== 0)
  throw new Error("Could not unpack verified bridge release.");
await chmod(resolve(dir, "go2rtc"), 0o755);
await chmod(resolve(dir, "petlibro-resolve"), 0o755);
console.log(
  `Installed checksum-verified ${version}. Its licenses are in .bridge/${version}.`,
);
