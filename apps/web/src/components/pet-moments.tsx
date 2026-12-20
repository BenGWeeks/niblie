"use client";
import { useTranslate } from "@/components/language";

import Link from "next/link";
import { MomentGrid } from "./moment-grid";
import type { Pet, Recording } from "@/lib/types";
export function PetMoments({
  name,
  recordings,
  pets,
  editable,
  onSaved,
}: {
  name: string;
  recordings: Recording[];
  pets: Pet[];
  editable: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const tr = useTranslate();

  return (
    <div>
      <h2>
        {name}
        {tr("’s moments")}
      </h2>
      {!recordings.length ? (
        <p>
          {tr("No moments identified yet.")}{" "}
          <Link href="/app">{tr("Browse Today")}</Link>{" "}
          {tr("to add an identity.")}
        </p>
      ) : (
        <MomentGrid
          recordings={recordings}
          pets={pets}
          editable={editable}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
