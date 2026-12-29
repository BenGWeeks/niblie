"use client";
import { useState } from "react";
import useSWR from "swr";
import { chartMax, displayRange, type Intake } from "@/lib/intake";
import { useTranslate } from "./language";
import { Button } from "./ui/button";
import styles from "./intake-chart.module.css";

export function IntakeChart({
  base,
  zone,
  edit,
  species,
}: {
  base: string;
  zone: string;
  edit: boolean;
  species: string;
}) {
  const [selected, select] = useState("");
  const tr = useTranslate();
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const { data, error, mutate } = useSWR<Intake>(
    base + "/intake?timeZone=" + encodeURIComponent(zone),
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw Error();
      return response.json();
    },
    { refreshInterval: 60000 },
  );
  if (error) return <p role="alert">{tr("Could not load intake.")}</p>;
  if (!data?.days?.length) return null;
  const { target, plan, foods, weight } = data;
  const max = chartMax(data);
  const cat = species.toLowerCase() === "cat";
  const auto = plan && "activity" in plan ? plan : null;
  return (
    <div className={styles.panel}>
      <strong>{tr("Last 7 days · grams")}</strong>
      <div className={styles.plot}>
        <div className={styles.axis}>
          {[4, 3, 2, 1, 0].map((t) => (
            <span key={t}>{(max * t) / 4} g</span>
          ))}
        </div>
        {data.days.map((d) => (
          <button
            type="button"
            onClick={() => select(selected === d.day ? "" : d.day)}
            aria-pressed={selected === d.day}
            key={d.day}
            className={styles.day}
            aria-label={d.day + " · " + displayRange(d) + " g"}
          >
            <span className={styles.track}>
              {d.visits.length ? (
                d.visits.map((v, i) => (
                  <span
                    key={i}
                    className={styles.bar}
                    style={{ height: (v.high / max) * 100 + "%" }}
                  >
                    <span style={{ height: (v.low / v.high) * 100 + "%" }} />
                  </span>
                ))
              ) : (
                <span>—</span>
              )}
            </span>
            <span>
              {d.day.slice(8)}/{d.day.slice(5, 7)}
            </span>
            <small>
              {displayRange(d)}
              {d.provisional ? "*" : ""}
            </small>
          </button>
        ))}
        {target != null && (
          <div
            className={styles.guide}
            style={{ bottom: (target / max) * 100 + "%" }}
          />
        )}
      </div>
      {target != null && (
        <strong className={styles.key}>
          {tr("Daily guide")} · {target} g
        </strong>
      )}
      <p>
        {tr(
          "Partial estimates only. A dash means unknown. The lighter band shows the possible range.",
        )}
      </p>
      <p>{tr("Select a day to see each visit.")}</p>
      <div aria-live="polite">
        {data.days
          .filter((d) => d.day === selected)
          .map((d) => (
            <div key={d.day}>
              <strong>{d.day}</strong>
              {d.visits.length ? (
                d.visits.map((v, i) => (
                  <div key={i}>
                    {v.time} · {displayRange(v)} g{v.provisional ? "*" : ""}
                  </div>
                ))
              ) : (
                <p>{tr("Intake not estimated")}</p>
              )}
            </div>
          ))}
      </div>
      {data.days.some((d) => d.provisional) && (
        <p>{tr("* Uses a provisional eating rate.")}</p>
      )}
      {edit && (
        <details>
          <summary>{tr("Set daily guide")}</summary>
          <form
            key={JSON.stringify(plan)}
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              const mode = fields.get("mode");
              // A disabled automatic plan is absent from FormData. Only an
              // explicit Off selection may clear the existing guide.
              if (mode !== "off" && mode !== "manual" && mode !== "auto") {
                setFailed(true);
                return;
              }
              const next =
                mode === "manual"
                  ? { manual: Number(fields.get("manual")) }
                  : mode === "auto"
                    ? {
                        foodId: fields.get("food"),
                        activity: fields.get("activity"),
                        adult: fields.has("adult"),
                      }
                    : null;
              setFailed(false);
              setBusy(true);
              try {
                const response = await fetch(base + "/intake", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(next),
                });
                if (!response.ok) throw Error();
                await mutate();
              } catch {
                setFailed(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              <input
                name="mode"
                type="radio"
                value="off"
                defaultChecked={!plan}
              />
              {tr("Off")}
            </label>
            <label>
              <input
                name="mode"
                type="radio"
                value="manual"
                defaultChecked={!!plan && !auto}
              />
              {tr("Manual guide (g/day)")}{" "}
              <input
                name="manual"
                type="number"
                min="0.1"
                max="100000"
                step="0.1"
                defaultValue={plan && "manual" in plan ? plan.manual : ""}
              />
            </label>
            {(cat || species.toLowerCase() === "dog") && (
              <>
                <label>
                  <input
                    name="mode"
                    type="radio"
                    value="auto"
                    defaultChecked={!!auto}
                    disabled={!weight || !foods.length}
                  />
                  {tr("Adult maintenance guide")}
                  {weight ? " · " + weight / 1000 + " kg" : ""}
                </label>
                {weight && foods.length ? (
                  <>
                    <label>
                      {tr("Food")}{" "}
                      <select name="food" defaultValue={auto?.foodId ?? ""}>
                        <option value="">—</option>
                        {foods.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} · {f.energy} kcal/100 g
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr("Activity")}{" "}
                      <select
                        name="activity"
                        defaultValue={auto?.activity ?? ""}
                      >
                        <option value="">—</option>
                        <option value="lower">
                          {cat
                            ? tr("Indoor or neutered")
                            : tr("Low (under 1 h/day)")}
                        </option>
                        <option value="regular">
                          {cat
                            ? tr("Active")
                            : tr("Moderate (1–3 h/day, low impact)")}
                        </option>
                      </select>
                    </label>
                    <label>
                      <input
                        name="adult"
                        type="checkbox"
                        defaultChecked={!!auto}
                      />
                      {tr(
                        "Healthy adult at ideal weight, eating only this food. Excludes pregnancy and nursing.",
                      )}
                    </label>
                  </>
                ) : (
                  <p>
                    {tr(
                      "Add a weight and a food with reviewed calories first.",
                    )}
                  </p>
                )}
              </>
            )}
            <Button disabled={busy} type="submit">
              {tr("Save")}
            </Button>
            {failed && (
              <p role="alert">{tr("Check the daily guide settings.")}</p>
            )}
          </form>
        </details>
      )}
    </div>
  );
}
