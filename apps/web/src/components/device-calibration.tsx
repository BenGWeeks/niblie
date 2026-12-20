"use client";
import { useTranslate } from "@/components/language";

import { gramsPerPortion } from "@/lib/manual-feed";
import { WeighedFoodSample, type FoodSample } from "./weighed-food-sample";
import { useRef, useState } from "react";
import useSWR from "swr";
import { Scale, Pencil, AlertCircle } from "lucide-react";
import { Button } from "./ui/button";
type Portion = {
  id: string;
  samplePortions: number;
  samplePieces: number | null;
  sampleMilligrams: number | null;
};
export function DeviceCalibration({
  deviceId,
  foodId,
  foodName,
  deviceName,
  editable,
  onSaved,
  calibration,
}: {
  calibration?: FoodSample;
  deviceId: string;
  foodId: string;
  foodName: string;
  deviceName?: string;
  editable: boolean;
  onSaved: () => Promise<void>;
}) {
  const tr = useTranslate();

  const url = `/api/v1/devices/${deviceId}/food`;
  const { data, mutate } = useSWR<{
    assignments: {
      endsAt: string | null;
      portionCalibrationId: string | null;
      calibrationId: string | null;
    }[];
    portionCalibrations: Portion[];
  }>(url, async (u: string) => {
    const r = await fetch(u);
    if (!r.ok) throw Error(tr("Could not load calibration."));
    return r.json();
  });
  const dialog = useRef<HTMLDialogElement>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState("portion");
  const [dialogSession, setDialogSession] = useState(0);
  const current = data?.assignments.find((a) => !a.endsAt),
    portion = data?.portionCalibrations?.find(
      (p) => p.id === current?.portionCalibrationId,
    ),
    gramsPerPiece = calibration?.gramsPerPiece;
  const count =
      portion?.samplePieces != null
        ? portion.samplePieces / portion.samplePortions
        : null,
    weight = gramsPerPortion(portion, gramsPerPiece);
  return (
    <div className="device-calibration">
      <h4>
        <Scale size={17} /> {tr("Portion calibration")}
      </h4>
      {portion ? (
        <p>
          {tr("1 portion ≈")}{" "}
          {[
            count != null ? tr("{0} biscuits", Number(count.toFixed(1))) : null,
            weight != null ? `${weight.toFixed(2)} g` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          <small>
            {portion.sampleMilligrams == null && weight != null
              ? tr("Weight estimated from your weighed biscuit sample.")
              : tr("Actual portions can vary.")}
          </small>
        </p>
      ) : (
        <p>{tr("No portion sample saved for this device and food.")}</p>
      )}
      {editable && (
        <Button
          variant="outline"
          onClick={() => {
            setError("");
            setMode("portion");
            setDialogSession((s) => s + 1);
            dialog.current?.showModal();
          }}
        >
          <Pencil size={15} /> {tr("Calibrate food & portions")}
        </Button>
      )}
      <dialog
        ref={dialog}
        className="move-photo-dialog"
        aria-label={tr("Calibrate food and portions")}
      >
        <h2>{tr("Calibrate food & portions")}</h2>
        <div className="calibration-context">
          <span>{tr("Calibrating food")}</span>
          <strong>{foodName}</strong>
          <span>
            {tr("Feeder:")} {deviceName ?? tr("This feeder")}
          </span>
        </div>
        <form
          key={dialogSession}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setError("");
            try {
              const r = await fetch(url + "/calibration", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  foodId,
                  ...(mode === "biscuit"
                    ? {
                        sampleGrams: Number(f.get("grams")),
                        samplePieces: Number(f.get("pieces")),
                      }
                    : {
                        portionCount: Number(f.get("portions")),
                        ...(f.get("pieces")
                          ? { portionPieces: Number(f.get("pieces")) }
                          : {}),
                        ...(f.get("grams")
                          ? { portionGrams: Number(f.get("grams")) }
                          : {}),
                        notes: f.get("notes"),
                      }),
                }),
              });
              if (!r.ok)
                throw Error(
                  (await r.json()).error ?? tr("Could not save calibration."),
                );
              await onSaved();
              await mutate();
              dialog.current?.close();
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : tr("Could not save calibration."),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {tr("What are you measuring?")}
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="portion">{tr("Dispensed portions")}</option>
              <option value="biscuit">{tr("Biscuit weight and count")}</option>
            </select>
          </label>
          <fieldset key={mode} className="calibration-fields">
            {mode === "portion" ? (
              <>
                <label>
                  {tr("Number of portions dispensed")}
                  <input
                    name="portions"
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    defaultValue="1"
                    required
                  />
                </label>
                <label>
                  {tr("Total biscuits counted, across all bowls")}
                  <input
                    name="pieces"
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                  />
                </label>
                <label>
                  {tr("Total measured weight (g), if weighed")}
                  <input
                    name="grams"
                    type="number"
                    min="0.001"
                    max="10000"
                    step="0.001"
                  />
                </label>
                <label>
                  {tr("Notes (optional)")}
                  <textarea name="notes" maxLength={1000} rows={2} />
                </label>
              </>
            ) : (
              <WeighedFoodSample sample={calibration} />
            )}
          </fieldset>
          <p>{tr("Saving a calibration does not dispense food.")}</p>
          {error && (
            <div className="inline-error" role="alert">
              <AlertCircle size={18} />
              {error}
            </div>
          )}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              {tr("Cancel")}
            </Button>
            <Button disabled={busy}>
              {busy ? tr("Saving…") : tr("Save calibration")}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
