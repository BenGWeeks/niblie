"use client";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import useSWR from "swr";
import { CalendarClock } from "lucide-react";
import {
  defaultDisplay,
  type DisplayPreferences,
} from "@/lib/display-preferences";
import { Button } from "./ui/button";
export function DisplaySettings() {
  const tr = useTranslate();

  const { data, mutate } = useSWR<{ preferences: DisplayPreferences }>(
    "/api/v1/preferences",
  );
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const preferences = data?.preferences ?? defaultDisplay;
  return (
    <section className="display-settings">
      <h2>
        <CalendarClock size={20} /> {tr("Dates and times")}
      </h2>
      <p>{tr("Choose how dates and times appear throughout Niblie.")}</p>
      <form
        key={JSON.stringify(preferences)}
        onSubmit={async (e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          setBusy(true);
          setMessage("");
          try {
            const r = await fetch("/api/v1/preferences", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                dateFormat: fields.get("dateFormat"),
                clock: fields.get("clock"),
                timeZone: fields.get("timeZone"),
              }),
            });
            if (!r.ok)
              throw new Error(
                (await r.json()).error ??
                  tr("Could not save display preferences."),
              );
            await mutate();
            setMessage(tr("Date and time preferences saved."));
          } catch (e) {
            setMessage(
              e instanceof Error
                ? e.message
                : tr("Could not save preferences."),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="display-settings-fields">
          <label>
            {tr("Date format")}
            <select name="dateFormat" defaultValue={preferences.dateFormat}>
              <option value="uk">{tr("United Kingdom · DD/MM/YYYY")}</option>
              <option value="us">{tr("United States · MM/DD/YYYY")}</option>
              <option value="iso">{tr("ISO · YYYY-MM-DD")}</option>
            </select>
          </label>
          <label>
            {tr("Clock")}
            <select name="clock" defaultValue={preferences.clock}>
              <option value="24">{tr("24 hour · 18:30")}</option>
              <option value="12">{tr("12 hour · 6:30 pm")}</option>
            </select>
          </label>
          <label>
            {tr("Timezone")}
            <input
              name="timeZone"
              defaultValue={preferences.timeZone}
              list="niblie-timezones"
              required
            />
            <datalist id="niblie-timezones">
              <option value="Europe/London" />
              <option value="Europe/Dublin" />
              <option value="UTC" />
            </datalist>
          </label>
        </div>
        <Button disabled={busy}>
          {busy ? tr("Saving…") : tr("Save date and time settings")}
        </Button>
        <p role="status">{message}</p>
      </form>
    </section>
  );
}
