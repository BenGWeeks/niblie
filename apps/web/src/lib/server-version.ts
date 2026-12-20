import { version } from "../../package.json";

// A self-hosted installation may only have the package version. Share at most
// the short commit ID when the image was built with a known Git revision.
export function serverVersion(revision = process.env.NIBLIE_REVISION) {
  return revision &&
    /^(?:[a-f0-9]{7,12}|[a-f0-9]{40}|[a-f0-9]{64})$/i.test(revision)
    ? `${version} · ${revision.slice(0, 7)}`
    : version;
}
