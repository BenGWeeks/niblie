"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authLink } from "@/lib/safe-next";
import { authClient } from "@/lib/auth-client";
import { BrandLogo } from "./brand";
import { Button } from "./ui/button";
export function AcceptInvitation({
  id,
  allowSignup,
}: {
  id: string;
  allowSignup: boolean;
}) {
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const next = `/invite/${encodeURIComponent(id)}`;
  return (
    <main className="auth-page">
      <Link href="/" className="wordmark">
        <BrandLogo />
      </Link>
      <section className="auth-card">
        <span className="eyebrow">THERE’S ROOM FOR YOU HERE</span>
        <h1>Join your family on Niblie.</h1>
        <p>
          Use the email address on your invitation.{" "}
          {allowSignup
            ? "If you’re new to Niblie, you’ll need an authenticator app to set up your account."
            : "Account creation is closed. If you need an account, contact the person who invited you."}
        </p>
        {isPending ? (
          <p>Checking your account…</p>
        ) : !session && !allowSignup ? (
          <Button asChild>
            <Link href={authLink("/login", next)}>Sign in</Link>
          </Button>
        ) : !session ? (
          <div className="actions invite-actions">
            <Button asChild>
              <Link href={authLink("/register", next)}>
                Set up family access
              </Link>
            </Button>
            <Link href={authLink("/login", next)}>Sign in</Link>
          </div>
        ) : !session.user.twoFactorEnabled ? (
          <Button asChild>
            <Link href={authLink("/security", next)}>
              Set up two-factor authentication
            </Link>
          </Button>
        ) : (
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await fetch(
                  `/api/v1/family/${encodeURIComponent(id)}/accept`,
                  { method: "POST" },
                );
                const result = await r.json();
                if (!r.ok)
                  throw new Error(
                    result.error ??
                      "This invitation could not be accepted. It may have expired or belong to another email address.",
                  );
                router.push("/app");
                router.refresh();
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "Could not accept invitation.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Joining…" : "Join household"}
          </Button>
        )}
        {error && (
          <p role="alert" className="notice notice-error">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}
