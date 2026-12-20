"use client";
import { useTranslate } from "@/components/language";

import { ModalDialog } from "./modal-dialog";
import { WeighedFoodSample, type FoodSample } from "./weighed-food-sample";
import { useState } from "react";
import useSWR from "swr";
import { AlertCircle, Scale } from "lucide-react";
import { Button } from "./ui/button";
export function FoodCalibration({
  id,
  name,
  editable,
}: {
  id: string;
  name: string;
  editable: boolean;
}) {
  const tr = useTranslate();

  const path = `/api/v1/foods/${id}/calibrations`;
  const { data, error, mutate } = useSWR<{ calibrations: FoodSample[] }>(
    path,
    async (u: string) => {
      const r = await fetch(u);
      if (!r.ok) throw Error();
      return r.json();
    },
  );
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const current = data?.calibrations[0];
  return (
    <section
      className="food-weight-calibration"
      id="food-calibration"
      tabIndex={-1}
    >
      <h3>
        <Scale size={18} /> {tr("Food calibration")}
      </h3>
      {error ? (
        <p role="alert">{tr("Could not load food calibration.")}</p>
      ) : !data ? (
        <p role="status">{tr("Loading calibration…")}</p>
      ) : current ? (
        <p>
          {current.sampleGrams} g = {current.samplePieces}{" "}
          {tr("biscuits · approximately")} {current.gramsPerPiece.toFixed(3)}{" "}
          {tr("g each.")}
        </p>
      ) : (
        <p>{tr("No weighed and counted sample recorded yet.")}</p>
      )}
      <p className="muted">
        {tr(
          "Weigh and count the same sample. Portion sizes are calibrated separately on each feeder.",
        )}
      </p>
      {editable && (
        <Button
          variant="outline"
          disabled={!data || !!error}
          onClick={() => {
            setMessage("");
            setOpen(true);
          }}
        >
          <Scale size={16} /> {tr("Calibrate food")}
        </Button>
      )}
      {open && (
        <ModalDialog
          busy={busy}
          onClose={() => setOpen(false)}
          className="move-photo-dialog food-calibration-dialog"
          aria-label={tr("Calibrate food")}
        >
          <h2>{tr("Calibrate food")}</h2>
          <div className="calibration-context">
            <span>{tr("Food being calibrated")}</span>
            <strong>{name}</strong>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setBusy(true);
              setMessage("");
              try {
                const r = await fetch(path, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    sampleGrams: Number(f.get("grams")),
                    samplePieces: Number(f.get("pieces")),
                  }),
                });
                if (!r.ok)
                  throw Error(
                    (await r.json()).error ?? tr("Could not save calibration."),
                  );
                await mutate();
                setOpen(false);
              } catch (e) {
                setMessage(
                  e instanceof Error
                    ? e.message
                    : tr("Could not save calibration."),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <WeighedFoodSample sample={current} />
            <p>
              {tr(
                "This sample applies to this food in every feeder currently using it. Previous measurements are retained. Saving does not dispense food.",
              )}
            </p>
            {message && (
              <div role="alert" className="inline-error">
                <AlertCircle size={18} />
                {message}
              </div>
            )}
            <div className="dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                {tr("Cancel")}
              </Button>
              <Button disabled={busy}>
                {busy ? tr("Saving…") : tr("Save calibration")}
              </Button>
            </div>
          </form>
        </ModalDialog>
      )}
    </section>
  );
}
