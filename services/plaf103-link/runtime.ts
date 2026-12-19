import {
  readFileSync,
  openSync,
  closeSync,
  constants,
  fstatSync,
} from "node:fs";
import { isAbsolute } from "node:path";
import { openLink, configSchema, type Config } from "./link.ts";
import type { CommissioningPolicy } from "./policy.ts";

export function privateConfig(file?: string): unknown {
  if (!file || !isAbsolute(file)) throw Error();
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size > 4096)
      throw Error();
    return JSON.parse(readFileSync(fd, "utf8"));
  } finally {
    closeSync(fd);
  }
}

export async function run(
  label: string,
  policy?: (cfg: Config) => CommissioningPolicy,
) {
  try {
    const cfg = configSchema.parse(privateConfig(process.env.PLAF103_CONFIG));
    const link = await openLink(cfg, 1883, 1883, policy?.(cfg));
    console.info(label);
    const stop = () => {
      void link.close();
    };
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  } catch {
    console.error(
      "Unable to start. Check the private configuration and isolated interface.",
    );
    process.exitCode = 1;
  }
}
