"use client";
import { useTranslate } from "@/components/language";

import { useRef, useState } from "react";
import Image from "next/image";
import { Camera } from "lucide-react";
import type { Pet } from "@/lib/types";
export function PetPortrait({
  pet,
  eager = false,
  editable = false,
}: {
  pet: Pet;
  eager?: boolean;
  editable?: boolean;
}) {
  const tr = useTranslate();

  const input = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div
      className={`pet-portrait${pet.photoFilename || version ? " has-photo" : ""}`}
      style={{ background: pet.color }}
    >
      {pet.photoFilename || version ? (
        <Image
          src={`/api/v1/pets/${pet.id}/photo?v=${version}`}
          alt={pet.name}
          width={640}
          height={640}
          loading={eager || editable ? "eager" : undefined}
          unoptimized
          className="pet-photo"
        />
      ) : (
        <span>
          {pet.species.toLowerCase() === "goat"
            ? "🐐"
            : pet.species.toLowerCase() === "cat"
              ? "🐈"
              : "♡"}
        </span>
      )}
      {editable && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label={tr("Choose a photo for {0}", pet.name)}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setBusy(true);
              setError("");
              try {
                const form = new FormData();
                form.set("photo", file);
                const r = await fetch(`/api/v1/pets/${pet.id}/photo`, {
                  method: "POST",
                  body: form,
                });
                if (!r.ok)
                  throw new Error(
                    (await r.json()).error ?? tr("Could not save photo."),
                  );
                setVersion(Date.now());
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : tr("Could not save photo."),
                );
              } finally {
                setBusy(false);
              }
            }}
          />
          <button
            type="button"
            className="pet-photo-upload"
            onClick={() => input.current?.click()}
            disabled={busy}
            aria-label={tr("Change photo for {0}", pet.name)}
          >
            <Camera size={16} />
            {busy ? tr("Saving…") : tr("Photo")}
          </button>
        </>
      )}
      {error && (
        <span className="pet-photo-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
