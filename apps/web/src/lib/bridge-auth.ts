import { timingSafeEqual } from "node:crypto";
import { HttpError } from "./access";
export function requireBridgeKey(request: Request) {
  const expected = process.env.BRIDGE_INGEST_TOKEN;
  const actual = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (
    !expected ||
    expected.length < 32 ||
    !actual ||
    Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  )
    throw new HttpError(401, "Invalid bridge credentials.");
}
