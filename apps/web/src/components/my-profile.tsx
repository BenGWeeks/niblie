"use client";
import { useState } from "react";
import Image from "next/image";
import { ExternalLink } from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { DisplaySettings } from "./display-settings";
import { Button } from "./ui/button";

type Profile = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  nostrUrl: string | null;
};
const path = "/api/v1/profile";

export function MyProfile() {
  const { data, error, mutate } = useSWR<Profile>(path, async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error("Could not load profile.");
    return r.json();
  });
  const { mutate: refresh } = useSWRConfig();
  const [message, setMessage] = useState("");
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  if (error)
    return (
      <p role="alert">
        Could not load your profile.{" "}
        <Button variant="outline" onClick={() => void mutate()}>
          Try again
        </Button>
      </p>
    );
  if (!data) return <p role="status">Opening your profile…</p>;
  return (
    <section className="profile-panel my-profile">
      <h1>My profile</h1>
      <div className="personal-profile-intro">
        {data.image && data.image !== failedPhoto && (
          <Image
            src={data.image}
            alt="Your profile"
            onError={() => setFailedPhoto(data.image)}
            width={96}
            height={96}
            unoptimized
            referrerPolicy="no-referrer"
            className="personal-avatar"
          />
        )}
        <div>
          <strong>{data.name}</strong>
          <p>{data.email}</p>
          {data.image && data.image === failedPhoto && (
            <p>Profile photo unavailable.</p>
          )}
        </div>
      </div>
      <ProfileForm
        key={JSON.stringify([data.id, data.nostrUrl, data.image])}
        data={data}
        onEdit={() => setMessage("")}
        onSave={async () => {
          const updated = await mutate();
          if (updated?.id)
            await refresh(["account-profile", updated.id], updated, false);
          setFailedPhoto(null);
          setMessage("Profile saved.");
        }}
      />
      <p role="status">{message}</p>
      <DisplaySettings />
    </section>
  );
}

function ProfileForm({
  data,
  onSave,
  onEdit,
}: {
  data: Profile;
  onSave: () => Promise<void>;
  onEdit: () => void;
}) {
  const linked = data.nostrUrl?.match(/npub1[a-z0-9]+/)?.[0] ?? "";
  const [identifier, setIdentifier] = useState(linked);
  const [removeImage, setRemoveImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entered = identifier.trim();
  const unlink = !!linked && !entered;
  const changed = entered !== linked;
  function clearFeedback() {
    setError("");
    onEdit();
  }
  return (
    <form
      className="personal-profile-form"
      onChange={clearFeedback}
      onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const refresh =
          (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") ===
          "refreshNostr";
        const useNostrImage = refresh || fields.has("useNostrImage");
        if (
          (unlink || removeImage) &&
          !window.confirm(
            unlink && removeImage
              ? "Unlink Nostr and remove your Niblie profile photo?"
              : unlink
                ? "Remove the Nostr link from your Niblie account?"
                : "Remove your Niblie profile photo?",
          )
        )
          return;
        setBusy(true);
        clearFeedback();
        try {
          const response = await fetch(path, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: fields.get("name"),
              ...(entered && (changed || refresh)
                ? { nostrNpub: entered, useNostrImage }
                : {}),
              ...(unlink ? { unlinkNostr: true } : {}),
              ...(removeImage ? { removeImage: true } : {}),
            }),
          });
          if (!response.ok)
            throw new Error(
              (await response.json()).error ?? "Could not save profile.",
            );
          await onSave();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not save profile.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Name
        <input
          name="name"
          disabled={busy}
          required
          maxLength={100}
          defaultValue={data.name}
        />
      </label>
      <label>
        Public Nostr profile
        <input
          name="npub"
          placeholder="npub1…"
          autoComplete="off"
          value={identifier}
          disabled={busy}
          maxLength={63}
          onChange={(event) => setIdentifier(event.target.value)}
          aria-describedby="nostr-help"
        />
      </label>
      <p id="nostr-help">
        Optional. Use only your public npub identifier. Linking or refreshing
        looks up the profile on public Nostr relays.
      </p>
      {changed && entered && !removeImage && (
        <label className="photo-reference-choice">
          <input type="checkbox" name="useNostrImage" disabled={busy} /> Import
          this profile’s photo
        </label>
      )}
      {data.nostrUrl && !changed && (
        <p>
          <a
            className="section-link"
            href={data.nostrUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open my Nostr profile <ExternalLink size={15} aria-hidden="true" />
          </a>
        </p>
      )}
      {(linked || data.image) && (
        <div className="profile-removals">
          {linked && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                clearFeedback();
                setIdentifier(unlink ? linked : "");
              }}
            >
              {unlink ? "Undo unlink" : "Unlink Nostr"}
            </Button>
          )}
          {data.image && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                clearFeedback();
                setRemoveImage(!removeImage);
              }}
            >
              {removeImage ? "Keep profile photo" : "Remove profile photo"}
            </Button>
          )}
        </div>
      )}
      {(unlink || removeImage) && (
        <p role="status">
          When you save,{" "}
          {unlink && removeImage
            ? "Niblie will unlink Nostr and remove your profile photo."
            : unlink
              ? "Niblie will remove the Nostr link only."
              : "Niblie will remove your profile photo."}
        </p>
      )}
      <div className="dialog-actions">
        <Button disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button>
        {linked && !changed && !removeImage && (
          <Button
            name="refreshNostr"
            type="submit"
            variant="outline"
            disabled={busy}
          >
            Refresh Nostr photo
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
    </form>
  );
}
