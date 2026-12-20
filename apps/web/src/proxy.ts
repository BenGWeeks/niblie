import { NextResponse, type NextRequest } from "next/server";

// The shared private layout does not receive the requested pathname.
// Only the TV entry point needs a dedicated return path after sign-in.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-niblie-tv", "1");
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/app/tv" };
