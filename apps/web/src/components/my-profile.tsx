"use client";
import { useState } from "react";
import Image from "next/image";
import useSWR from "swr";
import { DisplaySettings } from "./display-settings";
import { Button } from "./ui/button";
export function MyProfile() {
  const { data, error, mutate } = useSWR<{
    name: string;
    email: string;
    image: string | null;
    nostrUrl: string | null;
  }>("/api/v1/profile", async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error("Could not load profile.");
    return r.json();
  });
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  if (error) return <p role="alert">Could not load your profile.</p>;
  if (!data) return <p>Opening your profile…</p>;
  return (
    <section className="profile-panel my-profile">
      <h1>My profile</h1>
      <div className="personal-profile-intro">
      {data.image && (
        <Image
          src={data.image}
          alt="Your profile"
          width={96}
          height={96}
          unoptimized
          className="personal-avatar"
        />
      )}
      <div><strong>{data.name}</strong><p>{data.email}</p></div></div>
      <form
        className="personal-profile-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const linkedNpub=data.nostrUrl?.match(/npub1[a-z0-9]+/)?.[0]??"", enteredNpub=String(f.get("npub")??"").trim();
          const refresh=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("name")==="refreshNostr";
          setBusy(true);
          setMessage("");
          try {
            const r = await fetch("/api/v1/profile", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: f.get("name"),
                ...(enteredNpub && (enteredNpub!==linkedNpub||refresh)
                  ? {
                      nostrNpub: enteredNpub,
                      useNostrImage: !!f.get("useNostrImage"),
                    }
                  : {}),
              }),
            });
            if (!r.ok)
              throw new Error(
                (await r.json()).error ?? "Could not save profile.",
              );
            await mutate();
            setMessage("Profile saved.");
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Could not save.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Name
          <input
            name="name"
            required
            maxLength={100}
            defaultValue={data.name}
          />
        </label>
        <label>
          Public Nostr profile
          <input name="npub" placeholder="npub1…" autoComplete="off" defaultValue={data.nostrUrl?.match(/npub1[a-z0-9]+/)?.[0]??""} />
        </label>
        <label className="photo-reference-choice">
          <input type="checkbox" name="useNostrImage" defaultChecked /> Use my
          Nostr profile photo
        </label>
        {data.nostrUrl && (
          <p>
            <a href={data.nostrUrl} target="_blank" rel="noreferrer">
              Open my Nostr profile ↗
            </a>
          </p>
        )}
        <div className="dialog-actions"><Button disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button>{data.nostrUrl&&<Button name="refreshNostr" type="submit" variant="outline" disabled={busy}>Refresh Nostr photo</Button>}</div>
        <p role="status">{message}</p>
      </form>
      <DisplaySettings/>
    </section>
  );
}
