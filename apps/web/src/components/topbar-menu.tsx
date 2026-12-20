"use client";
import { useEffect, useRef, type ReactNode } from "react";

export function TopbarMenu({
  className,
  children,
  onToggle,
}: {
  className: string;
  children: ReactNode;
  onToggle?: (open: boolean) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const menu = ref.current!;
    function dismiss(event: Event) {
      if (
        menu.open &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      )
        menu.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (!menu.open || event.key !== "Escape") return;
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <details
      ref={ref}
      name="topbar-menu"
      className={className}
      onToggle={(e) => onToggle?.(e.currentTarget.open)}
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest("a"))
          e.currentTarget.open = false;
      }}
    >
      {children}
    </details>
  );
}
