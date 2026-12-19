import { useResource } from "./resource";
import { createFormats, type Preferences } from "./calendar";

export function useDateFormats() {
  const state = useResource<{ preferences: Preferences }>(
    "/api/v1/preferences",
  );
  const preferences = state.data?.preferences ?? {
    dateFormat: "uk",
    clock: "24",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
  return {
    ...createFormats(preferences),
    ready: !!state.data || !!state.error,
    error: state.error,
    refresh: state.refresh,
  };
}
export type DateFormats = ReturnType<typeof useDateFormats>;
