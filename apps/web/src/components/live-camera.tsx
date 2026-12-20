"use client";
import { useTranslate } from "@/components/language";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Maximize2,
  Play,
  Pause,
  Radio,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CameraPanel } from "./camera-panel";
import { Button } from "./ui/button";
import type { Device } from "@/lib/types";
import { HomeAssistantCamera } from "./home-assistant-camera";
import { playHttpsCamera } from "./https-camera";
type CameraProps = {
  device: Device;
  onClose?: () => void;
  inline?: boolean;
  preview?: boolean;
};
export function LiveCamera(props: CameraProps) {
  return props.device.homeAssistantEntityId ? (
    <HomeAssistantCamera {...props} />
  ) : (
    <BridgeLiveCamera {...props} />
  );
}
export function CameraPreview({
  device,
  suspended,
}: {
  device: Device;
  suspended: boolean;
}) {
  const tr = useTranslate();

  const tile = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let onScreen = false;
    const update = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      update();
    });
    if (tile.current) observer.observe(tile.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return (
    <span className="camera-preview-stage" ref={tile}>
      {!device.enabled ||
      (!device.streamKey && !device.homeAssistantEntityId) ? (
        <span className="camera-time">{tr("Camera unavailable")}</span>
      ) : (
        visible && !suspended && <LiveCamera device={device} preview />
      )}
    </span>
  );
}
function BridgeLiveCamera({
  device,
  onClose,
  inline = false,
  preview = false,
}: CameraProps) {
  const tr = useTranslate();

  const video = useRef<HTMLVideoElement>(null);
  const [https, setHttps] = useState(false);
  const [attempt, setAttempt] = useState(0),
    [error, setError] = useState("");
  const [connected, setConnected] = useState(false),
    [hasFrames, setHasFrames] = useState(false),
    [playing, setPlaying] = useState(false),
    [hasAudio, setHasAudio] = useState(false),
    [muted, setMuted] = useState(true);
  function retry() {
    setHttps(false);
    setHasAudio(false);
    setError("");
    setConnected(false);
    setHasFrames(false);
    setPlaying(false);
    setAttempt((n) => n + 1);
  }
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (https) {
      let timer: ReturnType<typeof setTimeout>;
      const fail = () => {
        clearTimeout(timer);
        setPlaying(false);
        setConnected(false);
        setError(
          tr("Live video is unavailable. Reconnect the camera to try again."),
        );
      };
      const waiting = () => {
        clearTimeout(timer);
        timer = setTimeout(fail, 15000);
      };
      const started = () => {
        clearTimeout(timer);
        setConnected(true);
        setHasFrames(true);
        setError("");
      };
      player.addEventListener("playing", started);
      player.addEventListener("waiting", waiting);
      waiting();
      const close = playHttpsCamera(player, device.id, fail, () =>
        setHasAudio(true),
      );
      return () => {
        clearTimeout(timer);
        player.removeEventListener("playing", started);
        player.removeEventListener("waiting", waiting);
        close();
      };
    }
    function fallback() {
      setConnected(false);
      setHasFrames(false);
      setPlaying(false);
      setHasAudio(false);
      setError("");
      setHttps(true);
    }
    if (typeof RTCPeerConnection === "undefined") {
      const timer = setTimeout(fallback, 0);
      return () => clearTimeout(timer);
    }
    const pc = new RTCPeerConnection(),
      controller = new AbortController(),
      remote = new MediaStream();
    let disposed = false,
      frames = 0,
      lastProgress = Date.now();
    pc.addTransceiver("video", { direction: "recvonly" });
    if (!preview) pc.addTransceiver("audio", { direction: "recvonly" });
    pc.ontrack = (e) => {
      if (!video.current) return;
      if (!remote.getTracks().some((t) => t.id === e.track.id))
        remote.addTrack(e.track);
      video.current.srcObject = remote;
      if (e.track.kind === "audio") setHasAudio(true);
      void video.current.play().catch(() => setPlaying(false));
    };
    pc.onconnectionstatechange = () => {
      if (disposed) return;
      setConnected(pc.connectionState === "connected");
      if (pc.connectionState === "failed") fallback();
    };
    async function connect() {
      try {
        await pc.setLocalDescription(await pc.createOffer());
        if (pc.iceGatheringState !== "complete")
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 2500);
            pc.onicegatheringstatechange = () => {
              if (pc.iceGatheringState === "complete") {
                clearTimeout(timer);
                resolve();
              }
            };
          });
        if (disposed) return;
        const response = await fetch(`/api/v1/devices/${device.id}/live`, {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          body: pc.localDescription?.sdp,
          signal: controller.signal,
        });
        if (!response.ok) {
          const body = await response.json();
          throw new Error(body.error ?? tr("The camera is unavailable."));
        }
        await pc.setRemoteDescription({
          type: "answer",
          sdp: await response.text(),
        });
      } catch {
        if (!disposed) fallback();
      }
    }
    void connect();
    const watchdog = setInterval(() => {
      if (disposed) return;
      const count =
        player.getVideoPlaybackQuality?.().totalVideoFrames ||
        player.currentTime;
      if (count > frames) {
        frames = count;
        lastProgress = Date.now();
        setHasFrames(true);
        return;
      }
      // A deliberate pause keeps its last frame. An empty player is still waiting for video.
      if (player.paused && frames > 0) return;
      if (Date.now() - lastProgress >= (frames ? 10000 : 5000)) fallback();
    }, 1000);
    return () => {
      disposed = true;
      clearInterval(watchdog);
      controller.abort();
      pc.close();
      player.srcObject = null;
      remote.getTracks().forEach((t) => t.stop());
    };
  }, [device.id, attempt, preview, https, tr]);
  const live = connected && hasFrames && playing && !error;
  const status = error
    ? tr("Video unavailable")
    : hasFrames && !playing
      ? tr("Paused")
      : live
        ? tr("Live")
        : attempt
          ? tr("Reconnecting")
          : tr("Connecting");
  if (preview)
    return (
      <>
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <span className="camera-time" data-live={live}>
          <Radio size={14} />
          {status}
        </span>
      </>
    );
  return (
    <CameraPanel
      name={device.name}
      inline={inline}
      onClose={onClose}
      source="Local camera"
    >
      <div className="live-stage">
        <video
          ref={video}
          autoPlay
          playsInline
          muted={muted}
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        {(!hasFrames || error) && (
          <div className="camera-message">
            <Camera size={34} />
            <p role={error ? "alert" : "status"}>
              {error ||
                (attempt
                  ? tr("Reconnecting to your camera…")
                  : tr("Waiting for live video…"))}
            </p>
            {error && (
              <Button variant="outline" onClick={retry}>
                <RefreshCw size={16} /> {tr("Reconnect camera")}
              </Button>
            )}
          </div>
        )}
      </div>
      <footer>
        <span
          className={`camera-live-badge ${live ? "is-live" : hasFrames && !playing ? "is-paused" : "is-waiting"}`}
          role="status"
        >
          <Radio size={16} />
          {status}
        </span>
        <div className="actions">
          <Button
            variant="outline"
            disabled={!hasAudio}
            title={
              hasAudio
                ? tr(
                    "Listen to camera audio. Talk-back is not available in Niblie yet.",
                  )
                : tr("This stream has no audio track.")
            }
            onClick={() => setMuted(!muted)}
            aria-label={muted ? tr("Unmute camera") : tr("Mute camera")}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void video.current?.requestFullscreen().catch(() => {})
            }
          >
            <Maximize2 size={16} /> {tr("Full screen")}
          </Button>
          <Button
            variant="outline"
            disabled={!connected || !hasFrames}
            onClick={() => {
              const player = video.current;
              if (!player) return;
              if (player.paused)
                void player
                  .play()
                  .catch(() =>
                    setError(tr("Press Play to resume the camera.")),
                  );
              else player.pause();
            }}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}{" "}
            {playing ? tr("Pause") : tr("Play")}
          </Button>
        </div>
      </footer>
    </CameraPanel>
  );
}
