"use client";
import { LanguagePicker, useTranslate } from "@/components/language";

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
  const tr = useTranslate();

  const { data, error, mutate } = useSWR<Profile>(path, async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(tr("Could not load profile."));
    return r.json();
  });
  const { mutate: refresh } = useSWRConfig();
  const [message, setMessage] = useState("");
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  if (error)
    return (
      <p role="alert">
        {tr("Could not load your profile.")}{" "}
        <Button variant="outline" onClick={() => void mutate()}>
          {tr("Try again")}
        </Button>
      </p>
    );
  if (!data) return <p role="status">{tr("Opening your profile…")}</p>;
  return (
    <section className="profile-panel my-profile">
      <h1>{tr("My profile")}</h1>
      <div className="personal-profile-intro">
        {data.image && data.image !== failedPhoto && (
          <Image
            src={data.image}
            alt={tr("Your profile")}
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
            <p>{tr("Profile photo unavailable.")}</p>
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
          setMessage(tr("Profile saved."));
        }}
      />
      <p role="status">{message}</p>
      <LanguagePicker />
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
  const tr = useTranslate();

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
              ? tr("Unlink Nostr and remove your Niblie profile photo?")
              : unlink
                ? tr("Remove the Nostr link from your Niblie account?")
                : tr("Remove your Niblie profile photo?"),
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
              (await response.json()).error ?? tr("Could not save profile."),
            );
          await onSave();
        } catch (e) {
          setError(
            e instanceof Error ? e.message : tr("Could not save profile."),
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        {tr("Name")}
        <input
          name="name"
          disabled={busy}
          required
          maxLength={100}
          defaultValue={data.name}
        />
      </label>
      <label>
        {tr("Public Nostr profile")}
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
        {tr(
          "Optional. Use only your public npub identifier. Linking or refreshing looks up the profile on public Nostr relays.",
        )}
      </p>
      {changed && entered && !removeImage && (
        <label className="photo-reference-choice">
          <input type="checkbox" name="useNostrImage" disabled={busy} />{" "}
          {tr("Import this profile’s photo")}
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
            {tr("Open my Nostr profile")}{" "}
            <ExternalLink size={15} aria-hidden="true" />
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
              {unlink ? tr("Undo unlink") : tr("Unlink Nostr")}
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
              {removeImage
                ? tr("Keep profile photo")
                : tr("Remove profile photo")}
            </Button>
          )}
        </div>
      )}
      {(unlink || removeImage) && (
        <p role="status">
          {tr("When you save,")}{" "}
          {unlink && removeImage
            ? tr("Niblie will unlink Nostr and remove your profile photo.")
            : unlink
              ? tr("Niblie will remove the Nostr link only.")
              : tr("Niblie will remove your profile photo.")}
        </p>
      )}
      <div className="dialog-actions">
        <Button disabled={busy}>
          {busy ? tr("Saving…") : tr("Save profile")}
        </Button>
        {linked && !changed && !removeImage && (
          <Button
            name="refreshNostr"
            type="submit"
            variant="outline"
            disabled={busy}
          >
            {tr("Refresh Nostr photo")}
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
