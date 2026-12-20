"use client";

import { Video } from "lucide-react";
import type { Device } from "@/lib/types";
import { CameraPreview } from "./live-camera";

export function hasCamera(device: Device) {
  return Boolean(
    device.streamKey ||
    device.homeAssistantEntityId ||
    device.kind.includes("camera"),
  );
}

export function CameraTile({
  device,
  demo,
  suspended,
  onOpen,
}: {
  device: Device;
  demo: boolean;
  suspended: boolean;
  onOpen: (device: Device) => void;
}) {
  const available =
    device.enabled &&
    (demo || !!(device.streamKey || device.homeAssistantEntityId));
  return (
    <button
      type="button"
      className={`camera-preview${demo ? " illustrated-camera" : ""}`}
      disabled={!available}
      onClick={() => onOpen(device)}
      aria-label={
        available ? `Watch ${device.name}` : `${device.name} camera unavailable`
      }
    >
      {demo ? (
        <>
          <span className="demo-window" />
          <span className="demo-floor" />
          <span className="demo-cat" aria-hidden>
            🐈
          </span>
          <span className="demo-bowl" />
          <span className="camera-time">Illustrated preview</span>
          <span className="camera-play">
            <Video size={23} />
          </span>
        </>
      ) : (
        <CameraPreview device={device} suspended={suspended} />
      )}
    </button>
  );
}
