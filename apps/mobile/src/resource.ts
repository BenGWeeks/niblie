import { useCallback, useEffect, useState, useRef } from "react";
import { request } from "./api";

// Mount each resource inside the signed-in household boundary. A superseded
// response must never overwrite a later refresh or restore old private data.
export function useResource<T>(path: string | null) {
  const [result, setResult] = useState<{
    path: string;
    data?: T;
    receivedAt?: number;
    error?: Error;
  }>();
  const [loading, setLoading] = useState(false);
  const active = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (!path) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    try {
      const data = await request<T>(path, { signal: controller.signal });
      if (!controller.signal.aborted)
        setResult({ path, data, receivedAt: Date.now() });
    } catch (e) {
      if (!controller.signal.aborted)
        setResult({
          path,
          error:
            e instanceof Error
              ? e
              : Error("Check your connection and try again."),
        });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
    };
  }, [refresh]);
  const current = result?.path === path ? result : undefined;
  return {
    data: current?.data,
    receivedAt: current?.receivedAt,
    error: current?.error,
    loading: !!path && (!current || loading),
    refresh,
  };
}

// Two native press events can arrive before React renders a disabled button.
// Reserve a submission synchronously, then reflect its progress in the UI.
export function useSubmission() {
  const reserved = useRef(false);
  const [busy, setBusy] = useState(false);
  function begin() {
    if (reserved.current) return false;
    reserved.current = true;
    setBusy(true);
    return true;
  }
  function finish() {
    reserved.current = false;
    setBusy(false);
  }
  return { busy, begin, finish };
}
