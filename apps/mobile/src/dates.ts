import { languageInfo } from "../../web/src/lib/language";
import { useLanguage } from "./language";
import { useResource } from "./resource";
import { createFormats, type Preferences } from "./calendar";

export function useDateFormats() {
  const language = useLanguage();
  const state = useResource<{ preferences: Preferences }>(
    "/api/v1/preferences",
  );
  const preferences = state.data?.preferences ?? {
    dateFormat: "uk",
    clock: "24",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
  return {
    ...createFormats(
      preferences,
      language === "en" ? undefined : languageInfo(language).locale,
    ),
    ready: !!state.data || !!state.error,
    error: state.error,
    refresh: state.refresh,
  };
}
export type DateFormats = ReturnType<typeof useDateFormats>;
