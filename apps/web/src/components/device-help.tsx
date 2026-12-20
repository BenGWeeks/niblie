"use client";
import { useTranslate } from "@/components/language";

import { useRef, useState } from "react";
import { Check, CircleHelp, Copy, Sparkles, X } from "lucide-react";
import { Button } from "./ui/button";

const steps = [
  {
    title: "Identify the feeder",
    text: "Check the model on the feeder label or zoom in on a photo of it. The printed serial number and QR code are different from the camera UID.",
  },
  {
    title: "Find the camera UID on Android",
    text: "Open the feeder’s live view in PETLIBRO. If the app’s diagnostic files are accessible, look for UID[…] in Temp/IOTC.txt. Match the 20 characters inside the brackets to cameraId for the same feeder in the latest app log.",
  },
  {
    title: "Connect the local bridge",
    text: "Keep the UID in the private bridge configuration. Choose a stream key such as kitchen and enter that same key in Niblie when adding the device.",
  },
  {
    title: "Check the picture",
    text: "Open the camera in Devices and confirm that the live view shows the right feeder. There’s no need to reset it or change its feeding schedule.",
  },
];

const sections = [
  [
    "Check compatibility",
    "Help me connect a PETLIBRO camera feeder to my self-hosted Niblie server using the tannerln7/go2rtc bridge. Ask for the model and server operating system. Help me identify the model from a label photo with private details covered. Check whether the model has a supported camera.",
  ],
  [
    "Find the camera UID privately",
    "Guide me through opening live view in PETLIBRO on Android. With an authorised USB connection, check whether the app’s diagnostic files are readable under /sdcard/Android/data/com.designlibro.petlibro/files/. Help me locate UID[…] in Temp/IOTC.txt or Temp/IOTC.txt.1 and compare it locally with cameraId for this feeder in the latest logger/ file. I need the 20-character camera UID. If the files are inaccessible, explain the alternatives. Keep logs, identifiers, network addresses and credentials out of the chat.",
  ],
  [
    "Configure and test",
    "Walk me through storing the UID privately on my server, choosing a stream key and using the same key in the bridge and Niblie. Bind the stream to my household and verify an authenticated snapshot before live playback.",
  ],
  [
    "Keep the feeder running",
    "Use read-only checks. Leave the firmware, MQTT and feeding schedule unchanged. Avoid resetting the device, dispensing food or starting another PETLIBRO cloud session that could sign my phone out.",
  ],
];
const prompt = sections
  .map(([title, text]) => title + "\n" + text)
  .join("\n\n");

export function DeviceHelp() {
  const tr = useTranslate();

  const dialog = useRef<HTMLDialogElement>(null);
  const promptDialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  return (
    <>
      <Button variant="outline" onClick={() => dialog.current?.showModal()}>
        <CircleHelp size={16} /> {tr("Connection help")}
      </Button>
      <dialog
        ref={dialog}
        className="device-help-dialog"
        aria-labelledby="device-help-heading"
      >
        <header>
          <h2 id="device-help-heading">{tr("Connect your camera")}</h2>
          <Button
            size="icon"
            variant="ghost"
            aria-label={tr("Close connection help")}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </Button>
        </header>
        <p>
          {tr("For Home Assistant, use")}{" "}
          <strong>{tr("Choose cameras")}</strong>{" "}
          {tr(
            "in Settings. For a PETLIBRO camera feeder with a local bridge, follow these steps.",
          )}
        </p>
        <ol>
          {steps.map(({ title, text }) => (
            <li key={title}>
              <strong>{tr(title)}</strong>
              <p>{tr(text)}</p>
            </li>
          ))}
        </ol>
        <Button
          onClick={() => {
            setMessage("");
            promptDialog.current?.showModal();
          }}
        >
          <Sparkles size={16} /> {tr("View AI prompt")}
        </Button>
      </dialog>
      <dialog
        ref={promptDialog}
        className="device-help-dialog setup-prompt"
        aria-labelledby="setup-prompt-title"
      >
        <header>
          <h2 id="setup-prompt-title">{tr("AI prompt for camera setup")}</h2>
          <Button
            size="icon"
            variant="outline"
            aria-label={tr("Copy AI prompt")}
            title={tr("Copy AI prompt")}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(prompt);
                setMessage(tr("Prompt copied."));
              } catch {
                setMessage(tr("Select the prompt text to copy it manually."));
              }
            }}
          >
            {message === "Prompt copied." ? (
              <Check size={18} />
            ) : (
              <Copy size={18} />
            )}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={tr("Close AI prompt")}
            onClick={() => promptDialog.current?.close()}
          >
            <X size={18} />
          </Button>
        </header>
        <p role="status">{message}</p>
        <div className="setup-prompt-text">
          {sections.map(([title, text]) => (
            <section key={title}>
              <h3>{tr(title)}</h3>
              <p>{tr(text)}</p>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
