"use client";
import { useTranslate } from "@/components/language";

import { useState, type FormEvent } from "react";
import { Bell, BellOff, Clock3, Utensils } from "lucide-react";
import useSWR from "swr";
import { Button } from "./ui/button";
import { FeedingWarnings } from "./feeding-warnings";
import { ActivityNotifications } from "./activity-notifications";
import type { NotificationPreferences } from "@/lib/notification-preferences";

const path = "/api/v1/notifications/preferences";
type Settings = {
  preferences: NotificationPreferences;
  deliveryReady: boolean;
};

export function NotificationSettings() {
  const tr = useTranslate();

  return (
    <section>
      <header className="page-heading">
        <div>
          <p className="eyebrow">{tr("MY ACCOUNT")}</p>
          <h1>{tr("Notifications")}</h1>
          <p>
            {tr(
              "Choose feeding alerts, quiet hours and the activity you follow.",
            )}
          </p>
        </div>
      </header>
      <AccountNotifications />
      <ActivityNotifications />
      <FeedingWarnings showDismissed />
    </section>
  );
}

function AccountNotifications() {
  const tr = useTranslate();

  const { data, error, mutate } = useSWR<Settings>(
    path,
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(tr("Settings unavailable"));
      return response.json();
    },
  );
  if (error)
    return (
      <p role="alert">
        {tr("Could not load notification settings.")}{" "}
        <Button variant="outline" onClick={() => void mutate()}>
          {tr("Try again")}
        </Button>
      </p>
    );
  if (!data) return <p role="status">{tr("Opening notification settings…")}</p>;
  return (
    <PreferencesForm
      {...data}
      onSaved={(preferences) => mutate({ ...data, preferences }, false)}
    />
  );
}

function PreferencesForm({
  preferences,
  deliveryReady,
  onSaved,
}: Settings & {
  onSaved: (preferences: NotificationPreferences) => Promise<unknown>;
}) {
  const tr = useTranslate();

  // Keep unrelated changes (e.g. enabling a phone in the app) when SWR refreshes.
  const [draft, setDraft] = useState<Partial<NotificationPreferences>>({});
  const values = { ...preferences, ...draft };
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function update(next: Partial<NotificationPreferences>) {
    setMessage("");
    setError("");
    setDraft((current) => ({ ...current, ...next }));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const next = { ...values, timeZone: values.timeZone.trim() };
    if (!values.quietHours) {
      // Hidden or disabled invalid entries must never block turning quiet hours off.
      next.quietStart = preferences.quietStart;
      next.quietEnd = preferences.quietEnd;
      next.timeZone = preferences.timeZone;
    } else {
      if (next.quietStart === next.quietEnd) {
        setError(
          tr("Choose different start and end times, or turn off quiet hours."),
        );
        form.querySelector<HTMLInputElement>("[name=quietEnd]")?.focus();
        return;
      }
      try {
        new Intl.DateTimeFormat("en", { timeZone: next.timeZone });
      } catch {
        setError(tr("Enter a valid time zone, such as Europe/London."));
        form.querySelector<HTMLInputElement>("[name=timeZone]")?.focus();
        return;
      }
    }
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!response.ok) {
        setError(
          response.status === 400
            ? tr("Check the times and time zone.")
            : tr("Could not save preferences."),
        );
        return;
      }
      await onSaved(next);
      setDraft({});
      setMessage(
        !deliveryReady
          ? tr("Preferences saved. Server push is still off.")
          : next.feedingProblem
            ? tr(
                "Preferences saved. Enable alerts on each phone in the Niblie app.",
              )
            : tr(
                "Preferences saved. Failed feed alerts are off for this account.",
              ),
      );
    } catch {
      setError(tr("Could not save preferences."));
    } finally {
      setBusy(false);
    }
  }
  const DeliveryIcon = deliveryReady ? Bell : BellOff;
  return (
    <form className="notification-layout" onSubmit={save}>
      <section className="profile-panel notification-delivery">
        <DeliveryIcon size={20} aria-hidden />
        <div>
          <h2>
            {deliveryReady
              ? tr("Server push is available")
              : tr("Server push is off")}
          </h2>
          <p id="delivery-info">
            {tr(
              "Turn on alerts in the Niblie app on each phone. Your phone can check for new alerts in the background even without server push. Alerts may arrive late or be missed. Failed feeds still appear on Home.",
            )}
          </p>
        </div>
      </section>
      <section className="profile-panel">
        <h2>{tr("Alert preferences")}</h2>
        <label className="notification-choice">
          <Utensils size={19} aria-hidden />
          <span>
            <strong>{tr("Feeding problems")}</strong>
            <small id="feed-description">
              {tr("Failed feeds and manual feeds that need checking.")}
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label={tr("Feeding problems")}
            aria-describedby="feed-description delivery-info"
            name="feedingProblem"
            checked={values.feedingProblem}
            disabled={busy}
            onChange={(e) => update({ feedingProblem: e.target.checked })}
          />
        </label>
        <div className="notification-unavailable">
          <h3>{tr("Unavailable on phones")}</h3>
          <p>
            {tr("Low water and offline devices do not send phone alerts yet.")}
          </p>
        </div>
      </section>
      <section className="profile-panel">
        <label className="notification-choice">
          <Clock3 size={19} aria-hidden />
          <span>
            <strong>{tr("Quiet hours")}</strong>
            <small id="quiet-description">
              {tr(
                "Phone alerts during this period are skipped and won’t arrive later.",
              )}
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label={tr("Quiet hours")}
            aria-describedby="quiet-description"
            name="quietHours"
            checked={values.quietHours}
            disabled={busy}
            onChange={(e) => update({ quietHours: e.target.checked })}
          />
        </label>
        <fieldset
          className="notification-times"
          disabled={busy || !values.quietHours}
        >
          <legend className="sr-only">{tr("Quiet hours schedule")}</legend>
          <label>
            {tr("From")}
            <input
              type="time"
              name="quietStart"
              required
              value={values.quietStart}
              onChange={(e) => update({ quietStart: e.target.value })}
            />
          </label>
          <label>
            {tr("Until")}
            <input
              type="time"
              name="quietEnd"
              required
              value={values.quietEnd}
              onChange={(e) => update({ quietEnd: e.target.value })}
            />
          </label>
          <label>
            {tr("Time zone")}
            <input
              name="timeZone"
              required
              maxLength={100}
              placeholder="Europe/London"
              value={values.timeZone}
              onChange={(e) => update({ timeZone: e.target.value })}
            />
          </label>
        </fieldset>
        {values.quietHours &&
          values.quietStart &&
          values.quietEnd &&
          values.quietStart !== values.quietEnd &&
          values.timeZone.trim() && (
            <p className="quiet-overnight">
              {values.quietStart > values.quietEnd &&
                tr("Quiet hours end the following day.") + " "}
              {tr("New alerts can resume at")} {values.quietEnd} (
              {values.timeZone.trim()}).
            </p>
          )}
      </section>
      <div className="notification-save">
        {error && (
          <span role="alert" className="inline-error">
            {error}
          </span>
        )}
        <span role="status">{message}</span>
        <Button disabled={busy}>
          {busy ? tr("Saving…") : tr("Save preferences")}
        </Button>
      </div>
    </form>
  );
}
