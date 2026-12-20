"use client";
import { useTranslate } from "@/components/language";

import { maxRetentionDays } from "@/lib/recording-settings";
import { useState } from "react";
import useSWR from "swr";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "./ui/button";
export function RecordingSettings({ editable }: { editable: boolean }) {
  const tr = useTranslate();

  const { data, error, mutate } = useSWR<{
    motionSensitivity: string;
    retentionDays: number;
    protectedBefore?: string;
  }>("/api/v1/recording-settings", async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw Error(tr("Could not load recording settings."));
    return r.json();
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const retentionDays = Number(fields.get("retentionDays"));
    const includeOlder =
      !!data?.protectedBefore && fields.get("includeOlder") === "on";
    if (
      data &&
      (includeOlder || retentionDays < data.retentionDays) &&
      !window.confirm(
        tr(
          "Permanently delete camera moments older than {0} days{1} at the next cleanup?",
          retentionDays,
          includeOlder ? ", including moments saved before the upgrade," : "",
        ),
      )
    )
      return;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const r = await fetch("/api/v1/recording-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          motionSensitivity: fields.get("sensitivity"),
          retentionDays,
          ...(includeOlder ? { includeOlder: true } : {}),
        }),
      });
      if (!r.ok) throw Error(tr("Could not save recording settings."));
      await mutate();
      setMessage(tr("Recording settings saved."));
    } catch {
      setFailed(true);
      setMessage(tr("Could not save recording settings. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="recording" tabIndex={-1} className="panel recording-settings">
      <div className="section-title">
        <h2>
          <SlidersHorizontal size={20} /> {tr("Recording settings")}
        </h2>
      </div>
      <p>
        {tr(
          "Motion sensitivity controls how much movement creates a moment. Lower sensitivity reduces small changes and shadows; it can miss subtle movement.",
        )}
      </p>
      {error ? (
        <p role="alert">{tr("Could not load recording settings.")}</p>
      ) : data ? (
        <form
          key={data.motionSensitivity + "-" + data.retentionDays}
          onSubmit={save}
        >
          <label>
            {tr("Motion sensitivity")}
            <select
              name="sensitivity"
              defaultValue={data.motionSensitivity}
              disabled={!editable || busy}
            >
              <option value="low">{tr("Low · fewer motion moments")}</option>
              <option value="medium">{tr("Medium")}</option>
              <option value="high">
                {tr("High · captures smaller movements")}
              </option>
            </select>
          </label>
          <label>
            {tr("Keep camera moments for (days)")}
            <input
              type="number"
              name="retentionDays"
              min={1}
              max={maxRetentionDays}
              step={1}
              required
              defaultValue={data.retentionDays}
              disabled={!editable || busy}
              aria-describedby="retention-help"
            />
          </label>
          <p id="retention-help" className="muted">
            {tr(
              "After this many days, Niblie permanently removes video clips, thumbnails and keyframes, including reviewed moments. Uploaded pet and food photos are kept separately.",
            )}
          </p>
          {data.protectedBefore && (
            <div className="muted">
              <p>
                {tr(
                  "Moments saved before the upgrade are protected. This limit currently applies to new recordings only.",
                )}
              </p>
              {editable && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="includeOlder" disabled={busy} />
                  {tr("Apply this limit to older moments too")}
                </label>
              )}
            </div>
          )}
          {editable && (
            <Button disabled={busy}>
              {busy ? tr("Saving…") : tr("Save recording settings")}
            </Button>
          )}
          {message && (
            <p
              role={failed ? "alert" : "status"}
              className={failed ? "inline-error" : ""}
            >
              {message}
            </p>
          )}
        </form>
      ) : (
        <p>{tr("Loading recording settings…")}</p>
      )}
    </section>
  );
}
