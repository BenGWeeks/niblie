"use client";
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
  const url = `/api/v1/pets/${id}/notes`,
    { date } = useDates();
  const { data, error, mutate } = useSWR<{ notes: Note[] }>(
    url,
    async (u: string) => {
      const r = await fetch(u);
      if (!r.ok) throw Error("Could not load notes.");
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
          <h2>Notes</h2>
          <p>Health, behaviour and anything else worth remembering.</p>
        </div>
        {editable && (
          <Button variant="outline" onClick={() => open(null)}>
            <Plus size={16} /> Add note
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert">Could not load notes. Please refresh to try again.</p>
      ) : !data ? (
        <p>Loading notes…</p>
      ) : !data.notes.length ? (
        <p>No notes yet.</p>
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
                    aria-label="Edit note"
                    onClick={() => open(n)}
                  >
                    <Pencil size={16} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Remove note"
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
          {removing ? "Remove note?" : note ? "Edit note" : "Add note"}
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
                throw Error((await r.json()).error ?? "Could not save note.");
              await mutate();
              onSaved?.();
              dialog.current?.close();
            } catch (e) {
              setMessage(
                e instanceof Error ? e.message : "Could not save note.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {removing ? (
            <p>This will permanently remove this note.</p>
          ) : (
            <>
              <label>
                Date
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
                Source (optional)
                <input
                  name="source"
                  maxLength={200}
                  defaultValue={note?.source ?? ""}
                  placeholder="e.g. Vet visit, family observation"
                />
              </label>
              <label>
                Note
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
              Cancel
            </Button>
            <Button disabled={busy}>
              {busy ? "Saving…" : removing ? "Remove note" : "Save note"}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
