import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { format, getFileInfo } from "prettier";

// Git supplies literal paths, including Next and Expo [id] routes. Never use
// a recursive glob against a working tree containing private household data.
function paths(...args: string[]) {
  return execFileSync("git", [...args, "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

const write = process.argv[2] === "--write";
const source = /\.(?:[cm]?[jt]sx?|css|scss|html|json[c5]?|ya?ml|mdx?)$/i;
const files: string[] = [];
for (const file of paths("ls-files", "--cached")) {
  if (!source.test(file)) continue;
  const { ignored } = await getFileInfo(file, {
    ignorePath: [".gitignore", ".prettierignore"],
    resolveConfig: false,
  });
  if (ignored) continue;
  const stat = lstatSync(file);
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    realpathSync(file) !== resolve(file)
  ) {
    throw Error(
      "Expected a regular file without symbolic or hard links at " + file,
    );
  }
  files.push(file);
}
if (!files.length) throw Error("No tracked source files found.");

if (write) {
  const modified = new Set(paths("diff", "--no-ext-diff", "--name-only"));
  if (files.some((file) => modified.has(file))) {
    throw Error("Commit or stage source edits before running bun run format.");
  }
}

const changes = new Map<string, { before: string; after: string }>();
for (const file of files) {
  const before = readFileSync(file, "utf8");
  const after = await format(before, { filepath: file });
  if (after === before) continue;
  // Prettier can reflow a long chain of calls again once a minified source
  // has line breaks. Stabilise those files before touching the working tree.
  const output = write ? await format(after, { filepath: file }) : after;
  changes.set(file, { before, after: output });
}
for (const [file, { before, after }] of changes) {
  if (write) {
    if (readFileSync(file, "utf8") !== before) {
      throw Error("Source changed during formatting at " + file);
    }
    writeFileSync(file, after);
  }
  console.log(file);
}
console.log(`Checked ${files.length} tracked source files with Prettier.`);
if (!write && changes.size) {
  console.error(`${changes.size} files need formatting. Run bun run format.`);
  process.exitCode = 1;
}
