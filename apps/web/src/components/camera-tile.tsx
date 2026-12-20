"use client";
import { useTranslate } from "@/components/language";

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
  const tr = useTranslate();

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
        available
          ? tr("Watch {0}", device.name)
          : tr("{0} camera unavailable", device.name)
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
          <span className="camera-time">{tr("Illustrated preview")}</span>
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
