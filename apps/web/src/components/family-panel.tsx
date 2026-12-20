"use client";
import { useState } from "react";
import useSWR from "swr";
import { Users, Send, Copy, Trash2 } from "lucide-react";
import { ModalDialog } from "./modal-dialog";
import { Button } from "./ui/button";
const roleLabels = { admin: "Admin", editor: "Editor", viewer: "Viewer" };

type Role = keyof typeof roleLabels;
const permissions: Record<Role, string> = {
  viewer: "Can view animals, live cameras and recordings.",
  editor: "Can view the household and edit animal profiles, food and moments.",
  admin:
    "Can edit household content and manage devices, recording settings and household access.",
};
function RoleOptions() {
  return Object.entries(roleLabels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

type Family = {
  members: { id: string; name: string; email: string; role: string }[];
  canInvite: boolean;
  invitations: {
    id: string;
    email: string;
    url: string;
    role: string | null;
  }[];
};
export function FamilyPanel({
  householdId,
  demo = false,
}: {
  householdId?: string;
  demo?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<"invite" | "role" | "cancel" | null>(
    null,
  );
  const busy = action !== null;
  const [change, setChange] = useState<{
    member: Family["members"][number];
    role: Role;
  } | null>(null);
  const [changeError, setChangeError] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const { data, error, mutate } = useSWR<Family>(
    demo || !householdId ? null : ["family", householdId],
    async () => {
      const r = await fetch("/api/v1/family");
      if (!r.ok) throw new Error("Could not load family.");
      return r.json();
    },
  );
  async function applyChange() {
    if (!change || busy) return;
    const { member, role } = change;
    setAction("role");
    setMessage("");
    setChangeError("");
    try {
      const response = await fetch(
        `/api/v1/family/members/${encodeURIComponent(member.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );
      if (!response.ok)
        throw new Error(
          (await response.json()).error ?? "Could not change access.",
        );
      await mutate();
      setMessage(`${member.name} now has ${roleLabels[role]} access.`);
      setChange(null);
    } catch (error) {
      setChangeError(
        error instanceof Error ? error.message : "Could not change access.",
      );
    } finally {
      setAction(null);
    }
  }

  async function cancelInvitation(invite: Family["invitations"][number]) {
    if (
      !window.confirm(
        `Cancel the invitation for ${invite.email}? The current link will stop working.`,
      )
    )
      return;
    setAction("cancel");
    setMessage("");
    try {
      const response = await fetch(
        `/api/v1/family/${encodeURIComponent(invite.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        if (response.status === 404) await mutate();
        throw new Error(
          (await response.json()).error ?? "Could not cancel the invitation.",
        );
      }
      if (!email || email.toLowerCase() === invite.email.toLowerCase()) {
        setEmail(invite.email);
        setRole(
          invite.role === "admin" || invite.role === "editor"
            ? invite.role
            : "viewer",
        );
      }
      setMessage(
        "Invitation cancelled. You can invite this person again with a new link.",
      );
      await mutate();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not cancel the invitation.",
      );
    } finally {
      setAction(null);
    }
  }

  return (
    <section className="panel family-panel" id="family" tabIndex={-1}>
      <h2>
        <Users size={20} /> Family & sharing
      </h2>
      <p className="muted">
        <strong>Two-factor authentication is required for everyone.</strong>{" "}
        Each member uses their own password and authenticator. Anyone without an
        authenticator must set one up when they sign in before they can access
        the household.
      </p>
      {error && (
        <p role="alert">
          Family details are unavailable.{" "}
          <Button type="button" variant="outline" onClick={() => void mutate()}>
            Try again
          </Button>
        </p>
      )}
      {!demo && householdId && !error && !data && (
        <p role="status">Loading family members…</p>
      )}
      {demo ? (
        <p className="notice">
          Sample household. Invitations are not sent from the demo.
        </p>
      ) : (
        <>
          {data?.canInvite && (
            <details className="family-roles">
              <summary>What can each role do?</summary>
              <dl>
                {(["viewer", "editor", "admin"] as const).map((role) => (
                  <div key={role}>
                    <dt>{roleLabels[role]}</dt>
                    <dd>{permissions[role]}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          <ul className="family-members">
            {data?.members.map((m) => (
              <li key={m.id}>
                <div>
                  <strong>{m.name}</strong>
                  <small>{m.email}</small>
                </div>
                {data.canInvite && !m.role.split(",").includes("owner") ? (
                  <select
                    aria-label={`Access for ${m.name}`}
                    value={m.role === "member" ? "viewer" : m.role}
                    disabled={busy}
                    onChange={(e) => {
                      setChangeError("");
                      setChange({
                        member: m,
                        role: e.currentTarget.value as Role,
                      });
                    }}
                  >
                    <RoleOptions />
                  </select>
                ) : (
                  <span className="family-role-readonly">
                    {m.role === "member"
                      ? "Viewer"
                      : m.role.charAt(0).toUpperCase() + m.role.slice(1)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {data?.invitations.map((i) => (
            <div className="family-invite" key={i.id}>
              <span>{i.email} · Pending</span>
              <div className="family-invite-actions">
                <Button
                  variant="outline"
                  disabled={busy}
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
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="cancel-invite"
                  title="Cancel invitation"
                  aria-label={`Cancel invitation for ${i.email}`}
                  disabled={busy}
                  onClick={() => cancelInvitation(i)}
                >
                  <Trash2 size={17} aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
          {data?.canInvite && (
            <form
              className="family-invite-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setAction("invite");
                setMessage("");
                try {
                  const r = await fetch("/api/v1/family", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email, role }),
                  });
                  const result = await r.json();
                  if (!r.ok)
                    throw new Error(
                      result.error ?? "Could not create invitation.",
                    );
                  setEmail("");
                  setRole("viewer");
                  setMessage(
                    result.emailSent
                      ? "Invitation email sent."
                      : "Invitation created. Use Copy link to share it. Email delivery is off.",
                  );
                  await mutate();
                } catch (err) {
                  setMessage(
                    err instanceof Error
                      ? err.message
                      : "Could not create invitation.",
                  );
                } finally {
                  setAction(null);
                }
              }}
            >
              <h3>Invite someone</h3>
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  disabled={busy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="someone@example.com"
                />
              </label>
              <label>
                Access
                <select
                  name="role"
                  disabled={busy}
                  value={role}
                  aria-describedby="invite-role-help"
                  onChange={(e) => setRole(e.target.value as Role)}
                >
                  <RoleOptions />
                </select>
              </label>
              <Button disabled={busy}>
                <Send size={15} />
                {action === "invite" ? "Creating invitation…" : "Invite"}
              </Button>
              <p id="invite-role-help">{permissions[role]}</p>
            </form>
          )}
        </>
      )}
      {change && (
        <ModalDialog
          className="move-photo-dialog family-change"
          aria-labelledby="family-change-title"
          initialFocus="button"
          busy={busy}
          onClose={() => setChange(null)}
        >
          <h2 id="family-change-title">Change household access?</h2>
          <p>
            Change {change.member.name} ({change.member.email}) from{" "}
            {roleLabels[change.member.role as Role] ?? "Viewer"} to{" "}
            <strong>{roleLabels[change.role]}</strong>?
          </p>
          <p>{permissions[change.role]}</p>
          {changeError && <p role="alert">{changeError}</p>}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setChange(null)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={applyChange}>
              {busy ? "Updating…" : "Change access"}
            </Button>
          </div>
        </ModalDialog>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </section>
  );
}
