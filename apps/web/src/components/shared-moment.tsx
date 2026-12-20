"use client";
import { useTranslate } from "@/components/language";

import useSWR from "swr";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Recording } from "@/lib/types";
import { RecordingPlayer } from "./recording-player";
export function SharedMoment({ id }: { id: string }) {
  const tr = useTranslate();

  const router = useRouter();
  const { data, error } = useSWR<{ recording: Recording }>(
    `/api/v1/recordings/${id}`,
    async (url: string) => {
      const r = await fetch(url);
      if (!r.ok)
        throw Error(
          r.status === 404
            ? tr(
                "This moment is unavailable in your household. Ask the sender to check your family access.",
              )
            : tr("Could not open this moment. Please try again."),
        );
      return r.json();
    },
  );
  if (error)
    return (
      <section className="profile-panel">
        <h1>{tr("A private moment")}</h1>
        <p role="alert">{error.message}</p>
        <Link href="/app/recordings">{tr("Back to moments")}</Link>
      </section>
    );
  return data ? (
    <RecordingPlayer
      recording={data.recording}
      onClose={() => router.push("/app/recordings")}
    />
  ) : (
    <p role="status">{tr("Opening your moment…")}</p>
  );
}
