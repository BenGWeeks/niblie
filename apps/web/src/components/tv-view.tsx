"use client";
import { useTranslate } from "@/components/language";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Camera, Film, Heart, Settings } from "lucide-react";
import type { Device } from "@/lib/types";
import { BrandLogo } from "./brand";
import { CameraTile, hasCamera } from "./camera-tile";
import { LiveCamera } from "./live-camera";
import { Button } from "./ui/button";

const controls = "a[href], button:not(:disabled)";

function moveFocus(region: HTMLElement, key: string) {
  const targets = [...region.querySelectorAll<HTMLElement>(controls)].filter(
    (el) => el.offsetWidth && el.offsetHeight,
  );
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || !targets.includes(focused)) {
    (
      region.querySelector<HTMLElement>(".camera-preview:enabled") ?? targets[0]
    )?.focus();
    return;
  }
  const from = focused.getBoundingClientRect();
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const direction = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  let best: HTMLElement | undefined;
  let score = Infinity;
  for (const target of targets) {
    if (target === focused) continue;
    const to = target.getBoundingClientRect();
    const dx = (to.left + to.right - from.left - from.right) / 2;
    const dy = (to.top + to.bottom - from.top - from.bottom) / 2;
    const distance = direction * (horizontal ? dx : dy);
    const across = Math.abs(horizontal ? dy : dx);
    if (
      distance < 4 ||
      (horizontal && across > Math.max(from.height, to.height) / 2)
    )
      continue;
    const next = distance + across * 2;
    if (next < score) {
      best = target;
      score = next;
    }
  }
  best?.focus({ preventScroll: true });
  best?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function TvView({
  devices,
  pets,
  recordings,
  demo,
}: {
  devices: Device[];
  pets: number;
  recordings: number;
  demo: boolean;
}) {
  const tr = useTranslate();

  const root = useRef<HTMLElement>(null);
  const exit = useRef<HTMLAnchorElement>(null);
  const [selected, setSelected] = useState<Device | null>(null);
  const prefix = demo ? "/demo" : "/app";
  const cameras = devices.filter(hasCamera);

  useEffect(() => {
    const first = root.current?.querySelector<HTMLButtonElement>(
      ".camera-preview:enabled",
    );
    (first ?? exit.current)?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    function move(event: KeyboardEvent) {
      if (
        !root.current ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      const dialog = root.current.querySelector<HTMLElement>("dialog[open]");
      if (event.key === "Escape") {
        // Let full screen and native dialogs process their own Escape first.
        if (dialog || document.fullscreenElement || event.repeat) return;
        event.preventDefault();
        if (selected) setSelected(null);
        else exit.current?.click();
      } else if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
      ) {
        event.preventDefault();
        moveFocus(dialog ?? root.current, event.key);
      }
    }
    window.addEventListener("keydown", move);
    return () => window.removeEventListener("keydown", move);
  }, [selected]);

  return (
    <main className="tv-view" ref={root}>
      <header>
        <BrandLogo />
        <h1>{tr("TV view")}</h1>
        <Button variant="outline" asChild>
          <Link ref={exit} href={prefix + "/devices"}>
            <ArrowLeft size={18} /> {tr("Exit TV view")}
          </Link>
        </Button>
      </header>
      {demo && (
        <p className="tv-sample">
          {tr(
            "You’re looking around a sample home. Cameras here are illustrative.",
          )}
        </p>
      )}
      {cameras.length ? (
        <section className="tv-cameras" aria-label={tr("Cameras")}>
          {cameras.map((device) => (
            <article key={device.id}>
              <CameraTile
                device={device}
                demo={demo}
                suspended={!!selected && !demo}
                onOpen={setSelected}
              />
              <h2>{device.name}</h2>
              {demo && device.id === selected?.id && (
                <p role="status">
                  {tr(
                    "This is an illustrated demo. Press Escape to close this message.",
                  )}
                </p>
              )}
            </article>
          ))}
        </section>
      ) : (
        <p className="tv-empty">
          {tr("No cameras have been added to this home.")}
        </p>
      )}
      <nav aria-label={tr("TV shortcuts")}>
        <Link href={prefix + "/pets"}>
          <Heart />
          {pets} {pets === 1 ? tr("pet") : tr("pets")}
        </Link>
        <Link href={prefix + "/devices"}>
          <Camera />
          {tr("Devices")}
        </Link>
        <Link href={demo ? "/demo/recordings" : prefix}>
          <Film />
          {recordings} {tr("recent")}{" "}
          {recordings === 1 ? tr("moment") : tr("moments")}
        </Link>
        <Link href={prefix + "/settings"}>
          <Settings />
          {tr("Settings")}
        </Link>
      </nav>
      {selected && !demo && (
        <LiveCamera device={selected} onClose={() => setSelected(null)} />
      )}
    </main>
  );
}
