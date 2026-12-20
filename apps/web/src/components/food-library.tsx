"use client";
import { useTranslate } from "@/components/language";

import { ModalDialog } from "./modal-dialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SettingsTabs } from "./settings-tabs";
import Image from "next/image";
import useSWR from "swr";
import { Plus, Wheat, CheckCircle2 } from "lucide-react";
import { Button } from "./ui/button";
import type { Food } from "@/lib/food-types";
export function FoodLibrary() {
  const tr = useTranslate();

  const router = useRouter(),
    [adding, setAdding] = useState(false);
  const { data, error } = useSWR<{ foods: Food[] }>(
    "/api/v1/foods",
    async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw Error(tr("Could not load foods."));
      return r.json();
    },
  );
  const { data: home } = useSWR<{ role: string }>(
    "/api/v1/household",
    async (url: string) => (await fetch(url)).json(),
  );
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const editable = home?.role
    .split(",")
    .some((r) => ["owner", "admin", "editor"].includes(r));
  return (
    <div className="animal-profile food-library">
      <header className="page-heading">
        <div>
          <p className="eyebrow">{tr("THE GOOD STUFF IN THEIR BOWL")}</p>
          <h1>{tr("Food cupboard")}</h1>
          <p>
            {tr("Packaging, ingredients and nutrition for the food you use.")}
          </p>
        </div>
        {editable && (
          <Button
            onClick={() => {
              setMessage("");
              setAdding(true);
            }}
          >
            <Plus size={17} /> {tr("Add food")}
          </Button>
        )}
      </header>
      <SettingsTabs view="foods" />
      {error ? (
        <p role="alert">
          {tr("Could not load foods. Please refresh to try again.")}
        </p>
      ) : !data ? (
        <p role="status">{tr("Opening the cupboard…")}</p>
      ) : (
        <div className="food-library-grid">
          {data.foods.map((food, index) => {
            const photo = (food.photos ?? []).find((p) => p.role === "front");
            return (
              <Link
                key={food.id}
                href={`/app/foods/${food.id}`}
                className="food-library-card"
              >
                <div className="food-packshot">
                  {photo ? (
                    <Image
                      loading={index < 3 ? "eager" : "lazy"}
                      src={`/api/v1/foods/${food.id}/photos/${photo.id}`}
                      alt={tr("{0} packaging", food.name)}
                      width={400}
                      height={360}
                      unoptimized
                    />
                  ) : (
                    <Wheat size={60} />
                  )}
                </div>
                <div className="food-card-copy">
                  <p className="tiny-label">{food.brand || tr("FOOD")}</p>
                  <h2>{food.name}</h2>
                  <p>
                    {food.flavour ||
                      tr("Add packaging to identify the flavour")}
                  </p>
                  <span
                    className={`food-review-status ${food.nutrition?.reviewed ? "is-reviewed" : ""}`}
                  >
                    {food.nutrition?.reviewed ? (
                      <>
                        <CheckCircle2 size={14} /> {tr("Nutrition reviewed")}
                      </>
                    ) : (
                      tr("Nutrition needs review")
                    )}
                  </span>
                </div>
              </Link>
            );
          })}
          {!data.foods.length && (
            <p>
              {tr("No foods yet.")}{" "}
              {editable
                ? tr("Add one to upload packaging and nutrition.")
                : tr("A household editor or admin can add food.")}
            </p>
          )}
        </div>
      )}
      {adding && (
        <ModalDialog
          busy={busy}
          onClose={() => setAdding(false)}
          className="move-photo-dialog"
          aria-label={tr("Add food")}
        >
          <h2>{tr("Add food")}</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              setBusy(true);
              setMessage("");
              try {
                const r = await fetch("/api/v1/foods", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: fields.get("name"),
                    brand: fields.get("brand"),
                  }),
                });
                const d = await r.json();
                if (!r.ok) throw Error(d.error ?? tr("Could not add food."));
                setAdding(false);
                router.push(`/app/foods/${d.foodId}`);
              } catch (e) {
                setMessage(
                  e instanceof Error ? e.message : tr("Could not add food."),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              {tr("Food name")}
              <input name="name" maxLength={100} required />
            </label>
            <label>
              {tr("Brand (optional)")}
              <input name="brand" maxLength={100} />
            </label>
            {message && (
              <p role="alert" className="inline-error">
                {message}
              </p>
            )}
            <div className="dialog-actions">
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                {tr("Cancel")}
              </Button>
              <Button disabled={busy}>
                {busy ? tr("Adding…") : tr("Add food")}
              </Button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
