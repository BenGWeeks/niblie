"use client";
import { useState } from "react";
import useSWR from "swr";
import { Users, Send, Copy } from "lucide-react";
import { Button } from "./ui/button";
type Family = {
  members: { id: string; name: string; email: string; role: string }[];
  canInvite: boolean;
  invitations: { id: string; email: string; url: string }[];
};
export function FamilyPanel({
  householdId,
  demo = false,
}: {
  householdId?: string;
  demo?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, error, mutate } = useSWR<Family>(
    demo || !householdId ? null : ["family", householdId],
    async () => {
      const r = await fetch("/api/v1/family");
      if (!r.ok) throw new Error("Could not load family.");
      return r.json();
    },
  );
  return (
    <section className="panel family-panel">
      <h2>
        <Users size={20} /> Family & sharing
      </h2>
      <p className="muted">
        Invite the people who care for your animals. Everyone signs in with
        their own account and authenticator.
      </p>
      {error && <p role="alert">Family details are unavailable.</p>}
      {demo ? (
        <p className="notice">
          Sample household. Invitations are not sent from the demo.
        </p>
      ) : (
        <>
          <ul className="family-members">
            {data?.members.map((m) => (
              <li key={m.id}>
                <div>
                  <strong>{m.name}</strong>
                  <small>{m.email}</small>
                </div>
                {data.canInvite && m.role !== "owner" ? (
                  <select
                    aria-label={`Access for ${m.name}`}
                    value={m.role === "member" ? "viewer" : m.role}
                    disabled={busy}
                    onChange={async (e) => {
                      setBusy(true);
                      setMessage("");
                      try {
                        const r = await fetch(
                          `/api/v1/family/members/${m.id}`,
                          {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ role: e.target.value }),
                          },
                        );
                        if (!r.ok)
                          throw new Error(
                            (await r.json()).error ??
                              "Could not change access.",
                          );
                        await mutate();
                        setMessage("Access updated.");
                      } catch (error) {
                        setMessage(
                          error instanceof Error
                            ? error.message
                            : "Could not change access.",
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                ) : (
                  <span>{m.role === "member" ? "Viewer" : m.role}</span>
                )}
              </li>
            ))}
          </ul>
          {data?.canInvite && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setMessage("");
                try {
                  const form = new FormData(e.currentTarget);
                  const r = await fetch("/api/v1/family", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      email: form.get("email"),
                      role: form.get("role"),
                    }),
                  });
                  const result = await r.json();
                  if (!r.ok)
                    throw new Error(
                      result.error ?? "Could not create invitation.",
                    );
                  setMessage(
                    result.emailSent
                      ? "Invitation email sent."
                      : "Invitation created. Email delivery is not configured; copy the link below to share it.",
                  );
                  await mutate();
                } catch (err) {
                  setMessage(
                    err instanceof Error
                      ? err.message
                      : "Could not create invitation.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  placeholder="someone@example.com"
                />
              </label>
              <label>
                Access
                <select name="role">
                  <option value="viewer">Viewer — watch and view</option>
                  <option value="editor">
                    Editor — edit animals, photos, weights and labels
                  </option>
                  <option value="admin">
                    Admin — manage profiles, devices and invitations
                  </option>
                </select>
              </label>
              <Button disabled={busy}>
                <Send size={15} />
                {busy ? "Creating invitation…" : "Invite family member"}
              </Button>
            </form>
          )}
          {data?.invitations.map((i) => (
            <div className="family-invite" key={i.id}>
              <span>{i.email} · pending</span>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(i.url);
                    setMessage("Invitation link copied.");
                  } catch {
                    setMessage(i.url);
                  }
                }}
              >
                <Copy size={14} />
                Copy link
              </Button>
            </div>
          ))}
        </>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </section>
  );
}
