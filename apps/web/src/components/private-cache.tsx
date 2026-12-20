"use client";
import { useEffect, useState, type ReactNode } from "react";
import { SWRConfig } from "swr";
function SessionCache({ children }: { children: ReactNode }) {
  const [cache] = useState(() => new Map());
  useEffect(() => () => cache.clear(), [cache]);
  return <SWRConfig value={{ provider: () => cache }}>{children}</SWRConfig>;
}
/** Each authenticated session/household receives its own private in-memory cache. */
export function PrivateCache({
  cacheKey,
  children,
}: {
  cacheKey: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", reload);
    return () => window.removeEventListener("pageshow", reload);
  }, []);
  return <SessionCache key={cacheKey}>{children}</SessionCache>;
}
