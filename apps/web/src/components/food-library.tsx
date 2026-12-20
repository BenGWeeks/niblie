"use client";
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
  const router = useRouter(),
    [adding, setAdding] = useState(false);
  const { data, error } = useSWR<{ foods: Food[] }>(
    "/api/v1/foods",
    async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw Error("Could not load foods.");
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
          <p className="eyebrow">THE GOOD STUFF IN THEIR BOWL</p>
          <h1>Food cupboard</h1>
          <p>Packaging, ingredients and nutrition for the food you use.</p>
        </div>
        {editable && (
          <Button
            onClick={() => {
              setMessage("");
              setAdding(true);
            }}
          >
            <Plus size={17} /> Add food
          </Button>
        )}
      </header>
      <SettingsTabs view="foods" />
      {error ? (
        <p role="alert">Could not load foods. Please refresh to try again.</p>
      ) : !data ? (
        <p role="status">Opening the cupboard…</p>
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
                      alt={`${food.name} packaging`}
                      width={400}
                      height={360}
                      unoptimized
                    />
                  ) : (
                    <Wheat size={60} />
                  )}
                </div>
                <div className="food-card-copy">
                  <p className="tiny-label">{food.brand || "FOOD"}</p>
                  <h2>{food.name}</h2>
                  <p>
                    {food.flavour || "Add packaging to identify the flavour"}
                  </p>
                  <span
                    className={`food-review-status ${food.nutrition?.reviewed ? "is-reviewed" : ""}`}
                  >
                    {food.nutrition?.reviewed ? (
                      <>
                        <CheckCircle2 size={14} /> Nutrition reviewed
                      </>
                    ) : (
                      "Nutrition needs review"
                    )}
                  </span>
                </div>
              </Link>
            );
          })}
          {!data.foods.length && (
            <p>
              No foods yet.{" "}
              {editable
                ? "Add one to upload packaging and nutrition."
                : "A household editor or admin can add food."}
            </p>
          )}
        </div>
      )}
      {adding && (
        <ModalDialog
          busy={busy}
          onClose={() => setAdding(false)}
          className="move-photo-dialog"
          aria-label="Add food"
        >
          <h2>Add food</h2>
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
                if (!r.ok) throw Error(d.error ?? "Could not add food.");
                setAdding(false);
                router.push(`/app/foods/${d.foodId}`);
              } catch (e) {
                setMessage(
                  e instanceof Error ? e.message : "Could not add food.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Food name
              <input name="name" maxLength={100} required />
            </label>
            <label>
              Brand (optional)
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
                Cancel
              </Button>
              <Button disabled={busy}>{busy ? "Adding…" : "Add food"}</Button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
