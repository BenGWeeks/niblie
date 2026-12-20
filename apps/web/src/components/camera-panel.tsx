"use client";
import { useTranslate } from "@/components/language";

import { X } from "lucide-react";
import type { ReactNode } from "react";
import { ModalDialog } from "./modal-dialog";
import { Button } from "./ui/button";

export function CameraPanel({
  name,
  source,
  inline,
  onClose,
  children,
}: {
  name: string;
  source: string;
  inline: boolean;
  onClose?: () => void;
  children: ReactNode;
}) {
  const tr = useTranslate();

  if (inline) {
    return (
      <div className="inline-camera">
        <section
          className="camera-modal inline-camera-panel"
          aria-label={tr("Camera view of {0}", name)}
        >
          {children}
        </section>
      </div>
    );
  }
  return (
    <ModalDialog
      className="camera-modal"
      aria-labelledby="camera-title"
      initialFocus="header button"
      onClose={() => onClose?.()}
    >
      <header>
        <div>
          <span className="eyebrow">{source}</span>
          <h2 id="camera-title">{name}</h2>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label={tr("Close camera")}
        >
          <X />
        </Button>
      </header>
      {children}
    </ModalDialog>
  );
}
