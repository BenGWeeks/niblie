"use client";
import { useRef, useState } from "react";
import { CircleHelp, Copy, X } from "lucide-react";
import { Button } from "./ui/button";
const prompt =
  "Help me connect a stock-firmware PETLIBRO camera feeder to my self-hosted Niblie server using the supported tannerln7/go2rtc PETLIBRO bridge. First ask for the exact model and my server OS. Explain how to find the camera UID safely (on Android, readable PETLIBRO external app logs may contain it), without resetting the feeder, changing firmware, changing MQTT, changing feeding schedules or dispensing food. A stream key is a short name I choose, such as kitchen, matching the stream name in the bridge configuration; it is not the camera UID or Wi-Fi password. Keep the UID, addresses and credentials private on the server, bind the stream to the correct Niblie household and verify an authenticated snapshot before enabling live playback. Do not sign into the owner's PETLIBRO cloud account while their mobile app is active because competing sessions can sign them out. Explain unsupported/no-camera models honestly. Never ask me to paste secrets into public issues.";
export function DeviceHelp() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  return (
    <>
      <Button variant="outline" onClick={() => dialog.current?.showModal()}>
        <CircleHelp size={16} /> Connection help
      </Button>
      <dialog
        ref={dialog}
        className="device-help-dialog"
        aria-labelledby="device-help-heading"
      >
        <div className="profile-section-heading">
          <h2 id="device-help-heading">Connect your camera</h2>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Close connection help"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </Button>
        </div>
        <p>
          Your phone connects to your Niblie server. A private bridge on your
          home network connects that server to a compatible camera feeder.
        </p>
        <ol>
          <li>
            <strong>Check the model.</strong> Camera models need a supported
            bridge. A feeder or fountain without a camera cannot provide video.
          </li>
          <li>
            <strong>Find the camera UID.</strong> This is a private camera
            identifier. Finding it can require app logs or help from whoever
            runs your server. Do not reset the feeder.
          </li>
          <li>
            <strong>Choose a stream key.</strong> Pick a short name such as{" "}
            <code>kitchen</code>. Use that same name in your bridge
            configuration and Niblie. It is not the UID, serial number or Wi-Fi
            password.
          </li>
          <li>
            <strong>Bind and test.</strong> Your server administrator assigns
            the stream to your household, then checks a private snapshot and
            live view.
          </li>
        </ol>
        <p>
          Until the bridge is set up, downloading the mobile app alone will not
          connect a camera. Existing PETLIBRO feeding schedules stay on the
          feeder.
        </p>
        <Button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              setMessage("Setup prompt copied.");
            } catch {
              setMessage(
                "Clipboard unavailable. Select and copy the prompt below.",
              );
            }
          }}
        >
          <Copy size={16} /> Copy AI setup prompt
        </Button>
        <p role="status">{message}</p>
        <details>
          <summary>Read the setup prompt</summary>
          <p>{prompt}</p>
        </details>
      </dialog>
    </>
  );
}
