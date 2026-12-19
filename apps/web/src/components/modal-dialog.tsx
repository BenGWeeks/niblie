"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  className?: string;
  children: ReactNode;
  "aria-labelledby"?: string;
  "aria-label"?: string;
  initialFocus?: string;
  busy?: boolean;
  onClose: () => void;
};

// Mount only while open. The native dialog makes the page inert, and closing
// before unmount lets the browser restore focus to the original trigger.
export function ModalDialog({
  className = "",
  children,
  initialFocus = "input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled)",
  busy = false,
  onClose,
  ...labels
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>(initialFocus)?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, [initialFocus]);

  return (
    <dialog
      {...labels}
      ref={ref}
      className={`access-dialog ${className}`}
      aria-busy={busy}
      onKeyDown={(event) => {
        // Native modal dialogs make the page inert, but Tab can still leave
        // the document at either end. Recheck conditional and disabled fields.
        if (event.key !== "Tab" || event.defaultPrevented) return;
        const dialog = event.currentTarget;
        const stops = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "button, a[href], input, textarea, select, summary, video[controls], [tabindex]",
          ),
        ).filter(
          (el) =>
            el.tabIndex >= 0 &&
            !el.matches(":disabled") &&
            !el.closest("[inert]") &&
            el.getClientRects().length > 0 &&
            getComputedStyle(el).visibility === "visible",
        );
        const edge = event.shiftKey ? stops[0] : stops.at(-1);
        if (event.target === dialog || !edge || event.target === edge) {
          event.preventDefault();
          (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
