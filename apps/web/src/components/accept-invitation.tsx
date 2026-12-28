"use client";
import { LanguagePicker, useTranslate } from "@/components/language";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authLink } from "@/lib/safe-next";
import { authClient } from "@/lib/auth-client";
import type { PhoneLinks } from "@/lib/install-links";
import { PhoneInstall } from "./phone-install";
import { BrandLogo } from "./brand";
import { Button } from "./ui/button";
export function AcceptInvitation({
  id,
  allowSignup,
  requireTwoFactor = true,
  links,
}: {
  requireTwoFactor?: boolean;
  links?: PhoneLinks;
  id: string;
  allowSignup: boolean;
}) {
  const tr = useTranslate();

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
        <LanguagePicker compact />
        <span className="eyebrow">{tr("THERE’S ROOM FOR YOU HERE")}</span>
        <h1>{tr("Join your family on Niblie.")}</h1>
        <p>
          {tr("Use the email address on your invitation.")}{" "}
          {allowSignup
            ? requireTwoFactor &&
              tr(
                "If you’re new, choose your own password and set up your authenticator. You can finish here in your browser.",
              )
            : tr(
                "Account creation is closed. If you need an account, contact the person who invited you.",
              )}
        </p>
        {isPending ? (
          <p>{tr("Checking your account…")}</p>
        ) : !session && !allowSignup ? (
          <Button asChild>
            <Link href={authLink("/login", next)}>{tr("Sign in")}</Link>
          </Button>
        ) : !session ? (
          <div className="actions invite-actions">
            <Button asChild>
              <Link href={authLink("/register", next)}>
                {tr("Set up family access")}
              </Link>
            </Button>
            <Link href={authLink("/login", next)}>{tr("Sign in")}</Link>
          </div>
        ) : requireTwoFactor && !session.user.twoFactorEnabled ? (
          <Button asChild>
            <Link href={authLink("/security", next)}>
              {tr("Set up two-factor authentication")}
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
                if (!r.ok)
                  throw new Error(
                    r.status === 429
                      ? tr("Too many attempts. Please try again later.")
                      : tr(
                          "This invitation could not be accepted. It may have expired or belong to another email address.",
                        ),
                  );
                router.push("/app");
                router.refresh();
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : tr("Could not accept invitation."),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? tr("Joining…") : tr("Join household")}
          </Button>
        )}
        {error && (
          <p role="alert" className="notice notice-error">
            {error}
          </p>
        )}
        <PhoneInstall invitation links={links} />
      </section>
    </main>
  );
}
