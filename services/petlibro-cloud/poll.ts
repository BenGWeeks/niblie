import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

type Binding = { deviceId: string; serial: string };
const config = JSON.parse(
  await readFile(
    process.env.PETLIBRO_DEVICE_CONFIG ??
      "services/petlibro-cloud/devices.local.json",
    "utf8",
  ),
) as { fountains: Binding[] };
const savedCredentials = process.env.PETLIBRO_CREDENTIALS_FILE
  ? (JSON.parse(
      await readFile(process.env.PETLIBRO_CREDENTIALS_FILE, "utf8"),
    ) as { email: string; password: string })
  : undefined;
const email = savedCredentials?.email ?? process.env.PETLIBRO_EMAIL,
  password = savedCredentials?.password ?? process.env.PETLIBRO_PASSWORD,
  ingest = process.env.BRIDGE_INGEST_TOKEN;
if (
  !email ||
  !password ||
  !ingest ||
  ingest.length < 32 ||
  !Array.isArray(config.fountains)
)
  throw new Error(
    "Configure private PETLIBRO credentials, fountain bindings and bridge ingest token.",
  );
for (const b of config.fountains)
  if (
    !/^[a-f0-9-]{36}$/.test(b.deviceId) ||
    !/^[A-Za-z0-9]{1,80}$/.test(b.serial)
  )
    throw new Error("Invalid private fountain binding.");
let token: string | undefined;
class SessionExpiredError extends Error {}
async function post(
  path: string,
  body: unknown,
): Promise<Record<string, unknown>> {
  const response = await fetch(new URL(path, "https://api.us.petlibro.com"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      source: "ANDROID",
      language: "EN",
      timezone: "UTC",
      version: "1.9.90",
      ...(token ? { token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(`PETLIBRO request failed (HTTP ${response.status}).`);
  const result = (await response.json()) as {
    code: number;
    data: Record<string, unknown>;
  };
  if (result.code === 1009) {
    throw new SessionExpiredError(
      "PETLIBRO session expired. Polling stopped to avoid signing the mobile app out. Do not restart until a separate account or compatible session strategy is configured.",
    );
  }
  if (result.code !== 0)
    throw new Error(`PETLIBRO request failed (code ${result.code}).`);
  return result.data;
}
function number(value: unknown, max: number) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= max
    ? Math.round(value)
    : null;
}
async function poll() {
  if (!token) {
    const auth = await post("/member/auth/login", {
      appId: 1,
      appSn: "c35772530d1041699c87fe62348507a8",
      country: "US",
      email,
      password: createHash("md5").update(password!).digest("hex"),
      phoneBrand: "",
      phoneSystemVersion: "",
      timezone: "UTC",
      thirdId: null,
      type: null,
    });
    if (typeof auth.token !== "string")
      throw new Error("PETLIBRO authentication did not return a session.");
    token = auth.token;
  }
  for (const binding of config.fountains) {
    const query = { id: binding.serial, deviceSn: binding.serial };
    const info = await post("/device/device/realInfo", query),
      drink = await post("/data/deviceDrinkWater/todayDrinkData", query);
    const capturedAt = new Date().toISOString();
    const response = await fetch(
      new URL(
        "/api/bridge/telemetry",
        process.env.NIBLIE_API_URL ?? "http://localhost:3000",
      ),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ingest}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          deviceId: binding.deviceId,
          capturedAt,
          day: capturedAt.slice(0, 10),
          source: "petlibro-cloud",
          online: typeof info.online === "boolean" ? info.online : null,
          waterPercent: number(info.weightPercent, 100),
          todayWaterMl: number(drink.todayTotalMl, 100000),
          todayDrinkCount: number(drink.todayTotalTimes, 100000),
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok)
      throw new Error(
        `Fountain reading could not be saved (HTTP ${response.status}).`,
      );
  }
  console.log(
    `Updated ${config.fountains.length} fountain reading(s) from PETLIBRO cloud. No settings were changed.`,
  );
}
if (process.env.PETLIBRO_ALLOW_LOGIN !== "true")
  throw new Error(
    "Cloud login is disabled by default: PETLIBRO may invalidate another app session. Configure a separate account or explicitly enable PETLIBRO_ALLOW_LOGIN for a supervised test.",
  );
do {
  try {
    await poll();
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Fountain polling failed.",
    );
    if (
      error instanceof SessionExpiredError ||
      !process.argv.includes("--watch")
    )
      process.exit(1);
  }
  if (process.argv.includes("--watch")) await Bun.sleep(60000);
} while (process.argv.includes("--watch"));
