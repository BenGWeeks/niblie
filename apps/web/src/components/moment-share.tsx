"use client";
import { useTranslate } from "@/components/language";

import { useState } from "react";
import useSWR from "swr";
import { Copy, Share2, LockKeyhole } from "lucide-react";
import { Button } from "./ui/button";
export function MomentShare({ id }: { id: string }) {
  const tr = useTranslate();

  const [open, setOpen] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false);
  const { data, error } = useSWR<{
    shareUrl: string;
    localOnly: boolean;
    lanOnly: boolean;
  }>(`/api/v1/recordings/${id}`, async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw Error(tr("Could not prepare the private link."));
    return r.json();
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(data!.shareUrl);
      setFailed(false);
      setMessage(tr("Private link copied."));
    } catch {
      setFailed(true);
      setMessage(
        tr("Could not copy automatically. Select and copy the link below."),
      );
    }
  }
  async function share() {
    if (!data) return;
    try {
      if (navigator.share) {
        await navigator.share({
          title: tr("A little moment · Niblie"),
          url: data.shareUrl,
        });
        setMessage("");
      } else await copy();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setFailed(true);
      setMessage(tr("Sharing did not open. You can copy the link instead."));
    }
  }
  return (
    <div className="moment-share">
      <Button
        variant="outline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Share2 size={16} /> {tr("Share")}
      </Button>
      {open && (
        <div className="moment-share-menu">
          <p>
            <LockKeyhole size={15} />{" "}
            {tr("Only signed-in household members can watch.")}
          </p>
          {data?.localOnly && (
            <p className="share-local-warning">
              {tr(
                "This link uses localhost. Configure a reachable server address before sharing with another device.",
              )}
            </p>
          )}
          {data?.lanOnly && (
            <p className="share-local-warning">
              {tr(
                "This address is on your home network. People outside it need a reachable server address.",
              )}
            </p>
          )}
          <Button
            variant="outline"
            disabled={!data}
            onClick={() => void share()}
          >
            <Share2 size={16} /> {tr("Share…")}
          </Button>
          <Button
            variant="outline"
            disabled={!data}
            onClick={() => void copy()}
          >
            <Copy size={16} /> {tr("Copy link")}
          </Button>
          {error && (
            <p role="alert">{tr("Could not prepare the private link.")}</p>
          )}
          {message && <p role={failed ? "alert" : "status"}>{message}</p>}
          {data && (
            <input
              aria-label={tr("Private moment link")}
              readOnly
              value={data.shareUrl}
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </div>
      )}
    </div>
  );
}
