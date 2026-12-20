"use client";
import { useTranslate } from "@/components/language";

import { useRef, useState } from "react";
import useSWR from "swr";
import { Plus, Pencil, Trash2, AlertCircle } from "lucide-react";
import { Button } from "./ui/button";
import { useDates } from "./date-preferences";
type Note = { id: string; occurredOn: string; source: string; body: string };
export function AnimalNotes({
  id,
  editable,
  onSaved,
}: {
  id: string;
  editable: boolean;
  onSaved?: () => void;
}) {
  const tr = useTranslate();

  const url = `/api/v1/pets/${id}/notes`,
    { date } = useDates();
  const { data, error, mutate } = useSWR<{ notes: Note[] }>(
    url,
    async (u: string) => {
      const r = await fetch(u);
      if (!r.ok) throw Error(tr("Could not load notes."));
      return r.json();
    },
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState<Note | null>(null),
    [removing, setRemoving] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [dialogSession, setDialogSession] = useState(0);
  function open(value: Note | null, remove = false) {
    setNote(value);
    setRemoving(remove);
    setMessage("");
    setDialogSession((s) => s + 1);
    dialog.current?.showModal();
  }
  return (
    <section className="profile-panel animal-notes">
      <div className="profile-section-heading">
        <div>
          <h2>{tr("Notes")}</h2>
          <p>{tr("Health, behaviour and anything else worth remembering.")}</p>
        </div>
        {editable && (
          <Button variant="outline" onClick={() => open(null)}>
            <Plus size={16} /> {tr("Add note")}
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert">
          {tr("Could not load notes. Please refresh to try again.")}
        </p>
      ) : !data ? (
        <p>{tr("Loading notes…")}</p>
      ) : !data.notes.length ? (
        <p>{tr("No notes yet.")}</p>
      ) : (
        data.notes.map((n) => (
          <article className="animal-note" key={n.id}>
            <div className="profile-section-heading">
              <strong>
                {date(n.occurredOn)}
                {n.source ? ` · ${n.source}` : ""}
              </strong>
              {editable && (
                <div className="note-actions">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={tr("Edit note")}
                    onClick={() => open(n)}
                  >
                    <Pencil size={16} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={tr("Remove note")}
                    onClick={() => open(n, true)}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              )}
            </div>
            <p>{n.body}</p>
          </article>
        ))
      )}
      <dialog
        ref={dialog}
        className="move-photo-dialog"
        aria-labelledby={`note-title-${id}`}
      >
        <h2 id={`note-title-${id}`}>
          {removing
            ? tr("Remove note?")
            : note
              ? tr("Edit note")
              : tr("Add note")}
        </h2>
        <form
          key={dialogSession}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setMessage("");
            try {
              const r = await fetch(note ? `${url}/${note.id}` : url, {
                method: removing ? "DELETE" : note ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                ...(removing
                  ? {}
                  : {
                      body: JSON.stringify({
                        occurredOn: f.get("date"),
                        source: f.get("source"),
                        body: f.get("body"),
                      }),
                    }),
              });
              if (!r.ok)
                throw Error(
                  (await r.json()).error ?? tr("Could not save note."),
                );
              await mutate();
              onSaved?.();
              dialog.current?.close();
            } catch (e) {
              setMessage(
                e instanceof Error ? e.message : tr("Could not save note."),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {removing ? (
            <p>{tr("This will permanently remove this note.")}</p>
          ) : (
            <>
              <label>
                {tr("Date")}
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={
                    note?.occurredOn ?? new Date().toLocaleDateString("en-CA")
                  }
                />
              </label>
              <label>
                {tr("Source (optional)")}
                <input
                  name="source"
                  maxLength={200}
                  defaultValue={note?.source ?? ""}
                  placeholder={tr("e.g. Vet visit, family observation")}
                />
              </label>
              <label>
                {tr("Note")}
                <textarea
                  name="body"
                  required
                  maxLength={10000}
                  rows={6}
                  defaultValue={note?.body ?? ""}
                />
              </label>
            </>
          )}
          {message && (
            <div role="alert" className="inline-error">
              <AlertCircle size={18} />
              {message}
            </div>
          )}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              {tr("Cancel")}
            </Button>
            <Button disabled={busy}>
              {busy
                ? tr("Saving…")
                : removing
                  ? tr("Remove note")
                  : tr("Save note")}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
