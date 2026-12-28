"use client";
import { authError } from "@/lib/language";
import { LanguagePicker, useTranslate } from "@/components/language";

import { authLink } from "@/lib/safe-next";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import type { PhoneLinks } from "@/lib/install-links";
import { PhoneInstall } from "./phone-install";
import { BrandLogo } from "./brand";
import { Button } from "./ui/button";
export function AuthForm({
  register = false,
  invitationId,
  requireTwoFactor = true,
  links,
  next,
}: {
  register?: boolean;
  invitationId?: string;
  requireTwoFactor?: boolean;
  links?: PhoneLinks;
  next: string;
}) {
  const tr = useTranslate();

  const router = useRouter();
  const [secondFactor, setSecondFactor] = useState(false);
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      if (secondFactor) {
        const code = String(form.get("code")).trim();
        const result = backup
          ? await authClient.twoFactor.verifyBackupCode({ code })
          : await authClient.twoFactor.verifyTotp({ code });
        if (result.error)
          throw new Error(
            authError(result.error, tr("The code could not be verified."), tr),
          );
        router.push(next);
        return;
      }
      const email = String(form.get("email")).trim();
      const password = String(form.get("password"));
      if (register) {
        if (!invitationId)
          throw new Error(tr("Open your family invitation to continue."));
        const result = await authClient.signUp.email(
          {
            email,
            password,
            name: String(form.get("name")),
          },
          { headers: { "x-niblie-invitation": invitationId } },
        );
        if (result.error)
          throw new Error(
            authError(result.error, tr("Could not create account."), tr),
          );
        router.push(requireTwoFactor ? authLink("/security", next) : next);
      } else {
        const result = await authClient.signIn.email({ email, password });
        if (result.error)
          throw new Error(
            authError(result.error, tr("Could not sign in."), tr),
          );
        if (
          result.data &&
          "twoFactorRedirect" in result.data &&
          result.data.twoFactorRedirect
        )
          setSecondFactor(true);
        else router.push(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Please try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page sign-in-page">
      <Link href="/" className="wordmark">
        <BrandLogo />
      </Link>
      <div className="auth-card">
        <div className="auth-tools">
          <span className="auth-icon">
            {secondFactor ? <KeyRound /> : <ShieldCheck />}
          </span>
          <LanguagePicker compact />
        </div>
        <div className="eyebrow">{tr("PRIVATE FAMILY ACCESS")}</div>
        <h1>
          {secondFactor
            ? tr("One more little check.")
            : register
              ? tr("Welcome to the family.")
              : tr("Welcome home.")}
        </h1>
        <p>
          {secondFactor
            ? backup
              ? tr("Enter one of your saved recovery codes.")
              : tr("Enter the six-digit code from your authenticator app.")
            : register
              ? !requireTwoFactor
                ? tr("Use the email address on your invitation.")
                : tr(
                    "Use your invited email address and choose a password. You’ll set up your authenticator next.",
                  )
              : tr("Sign in to see how everyone’s getting on.")}
        </p>
        <form onSubmit={submit}>
          {secondFactor ? (
            <label>
              {backup ? tr("Recovery code") : tr("Authenticator code")}
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode={backup ? "text" : "numeric"}
                required
                autoFocus
              />
            </label>
          ) : (
            <>
              {register && (
                <label>
                  {tr("Your name")}
                  <input
                    name="name"
                    autoComplete="name"
                    maxLength={100}
                    required
                  />
                </label>
              )}
              <label>
                {tr("Email address")}
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                {tr("Password")}
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                  placeholder={
                    register
                      ? tr("At least 12 characters")
                      : tr("Your password")
                  }
                />
              </label>
            </>
          )}
          {error && (
            <div className="notice notice-error" role="alert">
              {error}
            </div>
          )}
          <Button disabled={busy} type="submit">
            {busy
              ? tr("Just a moment…")
              : secondFactor
                ? tr("Verify & continue")
                : register
                  ? requireTwoFactor
                    ? tr("Continue to security")
                    : tr("Set up family access")
                  : tr("Sign in")}
            <ArrowRight size={17} />
          </Button>
        </form>
        {!secondFactor && !invitationId && !register && (
          <PhoneInstall links={links} />
        )}
        {secondFactor ? (
          <button
            className="text-button"
            onClick={() => {
              setBackup(!backup);
              setError("");
            }}
          >
            {backup
              ? tr("Use authenticator instead")
              : tr("Use a recovery code")}
          </button>
        ) : invitationId ? (
          <p className="auth-switch">
            {register ? tr("Already have an account?") : tr("First time here?")}{" "}
            <Link href={authLink(register ? "/login" : "/register", next)}>
              {register ? tr("Sign in") : tr("Set up family access")}
            </Link>
          </p>
        ) : (
          <p className="auth-switch">
            {tr("New to Niblie? Open the invitation link from your family.")}
          </p>
        )}
        {!secondFactor && (invitationId || register) && (
          <PhoneInstall invitation links={links} />
        )}
      </div>
      <p className="auth-footnote">
        {tr(
          "Your cameras and recordings stay private. Two-factor authentication is required to access them.",
        )}
      </p>
    </main>
  );
}
