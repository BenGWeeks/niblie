"use client";
import { useTranslate } from "@/components/language";

import { useState, useSyncExternalStore } from "react";
import { Copy, Check, Download, Smartphone } from "lucide-react";
import {
  androidDownload,
  testFlightApp,
  type PhoneLinks,
  mobilePlatform,
} from "@/lib/install-links";

const subscribe = () => () => {};
const getPlatform = () =>
  mobilePlatform(navigator.userAgent, navigator.maxTouchPoints);
const onServer = () => null;

export function PhoneInstall({
  invitation = false,
  links = {},
}: {
  invitation?: boolean;
  links?: PhoneLinks;
}) {
  const tr = useTranslate();
  const [copy, setCopy] = useState<"ready" | "copied" | "manual">("ready");

  const platform = useSyncExternalStore(subscribe, getPlatform, onServer);
  if (!platform && !invitation) return null;
  const { server, join, android } = links;
  // Invitations may be previewed by a relative on a different kind of phone.
  const showAndroid = invitation || platform !== "ios";
  const showTestFlight = invitation || platform !== "android";
  return (
    <section
      className={invitation ? "invite-app" : "invite-app phone-download"}
      aria-label={tr("Niblie phone app")}
    >
      <h2>
        <Smartphone size={18} aria-hidden="true" />
        {tr("Use the phone app")}
      </h2>
      {invitation && (
        <p>
          {tr(
            "Finish joining here first. Then open Niblie and sign in with the same account.",
          )}
        </p>
      )}
      <div className="actions invite-actions">
        {showAndroid && (
          <a
            href={android ?? androidDownload}
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            target="_blank"
          >
            <Download size={16} aria-hidden="true" />
            {tr("Download Android APK")}
          </a>
        )}
        {showTestFlight && (
          <a
            href={join ?? testFlightApp}
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            target="_blank"
          >
            <Download size={16} aria-hidden="true" />
            {join ? tr("Join Niblie on TestFlight") : tr("Install TestFlight")}
          </a>
        )}
        {platform && (
          <a href="niblie:///" rel="noreferrer" referrerPolicy="no-referrer">
            {tr("Open Niblie")}
          </a>
        )}
      </div>
      {showTestFlight && !join && (
        <p className="muted">
          {tr(
            "To install Niblie on iPhone, open your separate TestFlight invitation after installing TestFlight. You can also use Niblie in Safari.",
          )}
        </p>
      )}
      {server && (
        <>
          <button
            className="server-address"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(server);
                setCopy("copied");
              } catch {
                setCopy("manual");
              }
            }}
          >
            <span>
              {tr("Copy server address")} <strong>{server}</strong>
            </span>
            {copy === "copied" ? (
              <Check aria-hidden size={16} />
            ) : (
              <Copy aria-hidden size={16} />
            )}
          </button>
          <span role="status" className="copy-feedback">
            {copy === "copied" && tr("Address copied")}
            {copy === "manual" &&
              tr("Copy the address above and paste it into Niblie.")}
          </span>
        </>
      )}
      {invitation && (
        <p className="muted">
          {tr(
            "If links don’t open in WhatsApp, open this page in Safari or Chrome.",
          )}
        </p>
      )}
    </section>
  );
}
