"use client";
import useSWR, { useSWRConfig } from "swr";
import type { Household, Pet, Recording } from "@/lib/types";
import { MomentDialog } from "./moment-animals";
async function read<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? "Could not load moment details.");
  return data;
}
/** Thumbnails and identity buttons use the same player and review dialog. */
export function RecordingPlayer({
  recording,
  onClose,
}: {
  recording: Recording;
  onClose: () => void;
}) {
  const { data: pets } = useSWR<{ pets: Pet[] }>("/api/v1/pets", read);
  const { data: home } = useSWR<Household>("/api/v1/household", read);
  const { mutate } = useSWRConfig();
  return (
    <MomentDialog
      recording={recording}
      pets={pets?.pets ?? []}
      editable={["owner", "admin", "editor"].includes(home?.role ?? "")}
      onClose={onClose}
      onSaved={() =>
        mutate(
          (key) =>
            (typeof key === "string" && key.startsWith("/api/v1/recordings")) ||
            (Array.isArray(key) && key[0] === "household-dashboard"),
        )
      }
    />
  );
}
