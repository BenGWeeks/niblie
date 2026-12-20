"use client";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import useSWR from "swr";
import Image from "next/image";

type Frame = {
  index: number;
  seconds: number;
  label?: string;
  source?: "human" | "ai";
};
async function load(url: string): Promise<{ frames: Frame[] }> {
  const r = await fetch(url);
  if (!r.ok) throw Error("Could not load frames.");
  return r.json();
}
export function MomentKeyframes({
  id,
  onSeek,
}: {
  id: string;
  onSeek: (seconds: number) => void;
}) {
  const tr = useTranslate();

  const url = `/api/v1/recordings/${id}/frames`;
  const { data, error } = useSWR(url, load, { revalidateOnFocus: false });
  const [loaded, setLoaded] = useState<number[]>([]);
  const frames = data?.frames ?? [];
  const ready =
    frames.length > 0 && frames.every((f) => loaded.includes(f.index));
  const analyse = ready && frames.some((f) => !f.label);
  const { data: analysed, error: failed } = useSWR(
    analyse ? url + "?analyse=1" : null,
    load,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const result = analysed?.frames ?? frames;
  return (
    <section className="moment-keyframes" aria-label={tr("Moment keyframes")}>
      {error ? (
        <p role="alert">{tr("Keyframes unavailable")}</p>
      ) : !data ? (
        <p role="status">{tr("Loading keyframes…")}</p>
      ) : (
        <div className="keyframe-strip">
          {result.map((f) => (
            <button
              key={f.index}
              type="button"
              aria-label={tr(
                "Jump to {0} seconds{1}",
                f.seconds.toFixed(1),
                f.label ? ", " + f.label : "",
              )}
              onClick={() => onSeek(f.seconds)}
            >
              <Image
                src={url + "?index=" + f.index}
                alt=""
                width={144}
                height={81}
                unoptimized
                loading="eager"
                onLoad={() =>
                  setLoaded((s) => (s.includes(f.index) ? s : [...s, f.index]))
                }
                onError={(e) => {
                  const image = e.currentTarget;
                  const attempts = Number(image.dataset.retry ?? 0);
                  if (attempts < 3) {
                    image.dataset.retry = String(attempts + 1);
                    setTimeout(
                      () => {
                        if (image.isConnected)
                          image.src =
                            url +
                            "?index=" +
                            f.index +
                            "&retry=" +
                            (attempts + 1);
                      },
                      1000 * (attempts + 1),
                    );
                  } else image.alt = tr("Preview unavailable");
                }}
              />
              <time>
                {Math.floor(f.seconds / 60)}:
                {String(Math.floor(f.seconds % 60)).padStart(2, "0")}
              </time>
              {f.label && <span title={f.label}>{f.label}</span>}
            </button>
          ))}
        </div>
      )}
      {result.some((f) => f.source === "ai") ? (
        <small>{tr("AI estimates from sampled frames")}</small>
      ) : failed ? (
        <small>{tr("AI labels unavailable")}</small>
      ) : analyse ? (
        <small role="status">{tr("Checking who appears…")}</small>
      ) : null}
    </section>
  );
}
