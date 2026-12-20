"use client";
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
  return (
    <div>
      <h2>{name}’s moments</h2>
      {!recordings.length ? (
        <p>
          No moments identified yet. <Link href="/app">Browse Today</Link> to
          add an identity.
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
