"use client";
import { languageInfo } from "@/lib/language";
import { useTranslate, useLanguage } from "@/components/language";

import { createContext, useContext, type ReactNode } from "react";
import useSWR from "swr";
import {
  defaultDisplay,
  type DisplayPreferences,
} from "@/lib/display-preferences";
const Context = createContext(defaultDisplay);
export function DatePreferences({ children }: { children: ReactNode }) {
  const tr = useTranslate();

  const { data } = useSWR<{ preferences: DisplayPreferences }>(
    "/api/v1/preferences",
    async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(tr("Could not load display preferences."));
      return r.json();
    },
  );
  return (
    <Context.Provider value={data?.preferences ?? defaultDisplay}>
      {children}
    </Context.Provider>
  );
}
export function useDates() {
  const preferences = useContext(Context);
  const locale = preferences.dateFormat === "us" ? "en-US" : "en-GB";
  const language = useLanguage();
  const displayLocale =
    language === "en" ? locale : languageInfo(language).locale;
  function date(value: string | Date, options?: Intl.DateTimeFormatOptions) {
    const dateOnly =
      typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const d = new Date(dateOnly ? value + "T12:00:00Z" : value);
    if (!Number.isFinite(d.getTime())) return "—";
    const parts = new Intl.DateTimeFormat(options ? displayLocale : locale, {
      timeZone: dateOnly ? "UTC" : preferences.timeZone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      ...options,
    }).formatToParts(d);
    if (preferences.dateFormat === "iso" && !options) {
      const field = (type: string) =>
        parts.find((p) => p.type === type)?.value ?? "";
      return `${field("year")}-${field("month")}-${field("day")}`;
    }
    return parts.map((p) => p.value).join("");
  }
  function time(value: string | Date) {
    const d = new Date(value);
    return Number.isFinite(d.getTime())
      ? new Intl.DateTimeFormat(displayLocale, {
          timeZone: preferences.timeZone,
          hour: "2-digit",
          minute: "2-digit",
          hour12: preferences.clock === "12",
        }).format(d)
      : "—";
  }
  return {
    preferences,
    date,
    time,
    dateTime: (value: string | Date) => `${date(value)}, ${time(value)}`,
  };
}
