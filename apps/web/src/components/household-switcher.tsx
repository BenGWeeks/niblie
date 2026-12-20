"use client";
import { useTranslate } from "@/components/language";

import { TopbarMenu } from "./topbar-menu";
import { useState } from "react";
import useSWR from "swr";
import { Check, ChevronDown, Home } from "lucide-react";
import type { Household } from "@/lib/types";
export function HouseholdSwitcher({
  home,
  userId,
}: {
  home?: Household | null;
  userId: string;
}) {
  const tr = useTranslate();

  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const { data, error } = useSWR(
    open ? ["household-options", userId] : null,
    async () => {
      const r = await fetch("/api/v1/households");
      if (!r.ok) throw Error(tr("Could not load homes."));
      return r.json() as Promise<{ households: Household[] }>;
    },
  );
  return (
    <TopbarMenu className="household-switcher" onToggle={setOpen}>
      <summary aria-label={tr("Switch home: {0}", home?.name ?? "Home")}>
        <Home size={17} />
        <span>{home?.name ?? tr("Home")}</span>
        <ChevronDown size={14} />
      </summary>
      <div className="household-dropdown">
        <strong>{tr("Your homes")}</strong>
        {error ? (
          <p role="alert">
            {tr("Could not load homes. Close and reopen to retry.")}
          </p>
        ) : !data ? (
          <p role="status">{tr("Loading homes…")}</p>
        ) : (
          data.households.map((h) => (
            <button
              key={h.id}
              disabled={busy || h.id === home?.id}
              aria-current={h.id === home?.id ? "true" : undefined}
              onClick={async () => {
                setBusy(true);
                setMessage("");
                try {
                  const r = await fetch("/api/v1/households", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: h.id }),
                  });
                  if (!r.ok) throw Error();
                  window.location.replace("/app");
                } catch {
                  setMessage(tr("Could not switch homes. Please try again."));
                  setBusy(false);
                }
              }}
            >
              <Home size={16} />
              <span>
                {h.name}
                <small>{h.role}</small>
              </span>
              {h.id === home?.id && <Check size={16} />}
            </button>
          ))
        )}
        {message && (
          <p role="alert" className="inline-error">
            {message}
          </p>
        )}
      </div>
    </TopbarMenu>
  );
}
