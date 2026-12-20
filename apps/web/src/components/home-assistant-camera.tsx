"use client";
import { useTranslate } from "@/components/language";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { Camera, Maximize2, Pause, Play, RefreshCw } from "lucide-react";
import { CameraPanel } from "./camera-panel";
import { Button } from "./ui/button";
import type { Device } from "@/lib/types";
export function HomeAssistantCamera({
  device,
  inline = false,
  onClose,
  preview = false,
}: {
  device: Device;
  inline?: boolean;
  preview?: boolean;
  onClose?: () => void;
}) {
  const tr = useTranslate();

  const recorded = !!device.recordedPreview;
  const label = recorded ? tr("Last recording") : tr("Snapshots · 2s");
  const image = useRef<HTMLImageElement>(null);
  const [url, setUrl] = useState(""),
    [paused, setPaused] = useState(false),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let stopped = false,
      timer: ReturnType<typeof setTimeout>,
      loading = false,
      previous = "";
    async function refresh() {
      if (document.hidden || stopped || loading) return;
      loading = true;
      let delay = recorded ? 30_000 : 2000;
      try {
        const r = await fetch(`/api/v1/devices/${device.id}/snapshot`, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!r.ok) {
          const d = await r.json();
          throw Error(d.error ?? tr("Camera images unavailable."));
        }
        if (!r.headers.get("content-type")?.startsWith("image/"))
          throw Error(tr("Camera returned an unsupported image."));
        const next = URL.createObjectURL(await r.blob());
        if (stopped) {
          URL.revokeObjectURL(next);
          return;
        }
        const old = previous;
        previous = next;
        setUrl(next);
        setError("");
        if (old) URL.revokeObjectURL(old);
      } catch (e) {
        // Avoid waking an offline battery camera every two seconds.
        delay = 30_000;
        if (!stopped)
          setError(
            e instanceof Error ? e.message : tr("Camera images unavailable."),
          );
      } finally {
        loading = false;
        if (!stopped && !document.hidden) timer = setTimeout(refresh, delay);
      }
    }
    function visibility() {
      clearTimeout(timer);
      if (!document.hidden) void refresh();
    }
    document.addEventListener("visibilitychange", visibility);
    void refresh();
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", visibility);
      clearTimeout(timer);
      controller.abort();
      if (previous) URL.revokeObjectURL(previous);
    };
  }, [device.id, recorded, paused, attempt, tr]);
  const frame = url && (
    <img
      ref={image}
      src={url}
      alt={device.name}
      onError={() => setError(tr("Could not display this camera image."))}
    />
  );
  if (preview)
    return (
      <>
        {frame}
        <span className="camera-time" data-live={!recorded && !!url && !error}>
          {!recorded && <Camera size={14} />}
          {error ? tr("Unavailable") : url ? label : tr("Connecting")}
        </span>
      </>
    );
  return (
    <CameraPanel
      name={device.name}
      inline={inline}
      onClose={onClose}
      source="Home Assistant camera"
    >
      <div className="live-stage">
        {frame}
        {(!url || error) && (
          <div className="camera-message">
            <Camera size={34} />
            <p role={error ? "alert" : "status"}>
              {error || tr("Waiting for camera images…")}
            </p>
          </div>
        )}
      </div>
      <footer>
        <span
          className={`camera-live-badge ${url && !error && !paused && !recorded ? "is-live" : "is-waiting"}`}
          role="status"
        >
          <Camera size={16} />
          {error
            ? tr("Unavailable")
            : paused
              ? tr("Paused")
              : url
                ? label
                : tr("Connecting")}
        </span>
        <div className="actions">
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setPaused(false);
              setAttempt((n) => n + 1);
            }}
            aria-label={tr("Refresh camera")}
          >
            <RefreshCw size={16} />
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void image.current?.requestFullscreen().catch(() => {})
            }
          >
            <Maximize2 size={16} /> {tr("Full screen")}
          </Button>
          <Button variant="outline" onClick={() => setPaused((p) => !p)}>
            {paused ? <Play size={16} /> : <Pause size={16} />}{" "}
            {paused ? tr("Resume") : tr("Pause")}
          </Button>
        </div>
      </footer>
      <p className="camera-source-note">
        {recorded ? (
          tr(
            "Still from the latest Home Assistant recording. Niblie checks for a newer preview every 30 seconds.",
          )
        ) : (
          <>
            {tr("Home Assistant images refresh every 2 seconds without audio.")}{" "}
            {device.recordMotion
              ? tr("Pausing this preview keeps animal and motion recording on.")
              : device.recordSightings
                ? tr("Pausing this preview keeps animal detection on.")
                : tr("Live view only.")}
          </>
        )}
      </p>
    </CameraPanel>
  );
}
