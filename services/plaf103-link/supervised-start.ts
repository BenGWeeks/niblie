import { lstatSync } from "node:fs";
import { isAbsolute } from "node:path";
import { run, privateConfig } from "./runtime.ts";
import { SupervisedPolicy, supervision } from "./supervised.ts";

// Separate operator entry point. Expiry disables actuation without
// disconnecting the feeder or changing its schedule.
await run(
  "PLAF103 supervised mode. One signed portion at most. Schedule changes blocked.",
  (cfg) => {
    const file = supervision.parse(
      privateConfig(process.env.PLAF103_TRIAL_FILE),
    );
    const state = process.env.PLAF103_TRIAL_STATE;
    if (!state || !isAbsolute(state)) throw Error();
    const stat = lstatSync(state);
    if (
      !stat.isDirectory() ||
      (stat.mode & 0o077) !== 0 ||
      stat.uid !== process.geteuid?.()
    )
      throw Error();
    return new SupervisedPolicy(file, cfg.serial, state);
  },
);
