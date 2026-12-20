"use client";
import { authLink } from "@/lib/safe-next";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { BrandLogo } from "./brand";
import { Button } from "./ui/button";
export function AuthForm({
  register = false,
  invitationId,
  next,
}: {
  register?: boolean;
  invitationId?: string;
  next: string;
}) {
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
            result.error.message ?? "The code could not be verified.",
          );
        router.push(next);
        return;
      }
      const email = String(form.get("email")).trim();
      const password = String(form.get("password"));
      if (register) {
        if (!invitationId)
          throw new Error("Open your family invitation to continue.");
        const result = await authClient.signUp.email(
          {
            email,
            password,
            name: String(form.get("name")),
          },
          { headers: { "x-niblie-invitation": invitationId } },
        );
        if (result.error)
          throw new Error(result.error.message ?? "Could not create account.");
        router.push(authLink("/security", next));
      } else {
        const result = await authClient.signIn.email({ email, password });
        if (result.error)
          throw new Error(result.error.message ?? "Could not sign in.");
        if (
          result.data &&
          "twoFactorRedirect" in result.data &&
          result.data.twoFactorRedirect
        )
          setSecondFactor(true);
        else router.push(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <Link href="/" className="wordmark">
        <BrandLogo />
      </Link>
      <div className="auth-card">
        <span className="auth-icon">
          {secondFactor ? <KeyRound /> : <ShieldCheck />}
        </span>
        <div className="eyebrow">PRIVATE FAMILY ACCESS</div>
        <h1>
          {secondFactor
            ? "One more little check."
            : register
              ? "Welcome to the family."
              : "Welcome home."}
        </h1>
        <p>
          {secondFactor
            ? backup
              ? "Enter one of your saved recovery codes."
              : "Enter the six-digit code from your authenticator app."
            : register
              ? "Use your invited email address and choose a password. You’ll set up your authenticator next."
              : "Sign in to see how everyone’s getting on."}
        </p>
        <form onSubmit={submit}>
          {secondFactor ? (
            <label>
              {backup ? "Recovery code" : "Authenticator code"}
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
                  Your name
                  <input
                    name="name"
                    autoComplete="name"
                    maxLength={100}
                    required
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoFocus={!register}
                  required
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                  placeholder={
                    register ? "At least 12 characters" : "Your password"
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
              ? "Just a moment…"
              : secondFactor
                ? "Verify & continue"
                : register
                  ? "Continue to security"
                  : "Sign in"}
            <ArrowRight size={17} />
          </Button>
        </form>
        {secondFactor ? (
          <button
            className="text-button"
            onClick={() => {
              setBackup(!backup);
              setError("");
            }}
          >
            {backup ? "Use authenticator instead" : "Use a recovery code"}
          </button>
        ) : invitationId ? (
          <p className="auth-switch">
            {register ? "Already have an account?" : "First time here?"}{" "}
            <Link href={authLink(register ? "/login" : "/register", next)}>
              {register ? "Sign in" : "Set up family access"}
            </Link>
          </p>
        ) : (
          <p className="auth-switch">
            New to Niblie? Open the invitation link from your family.
          </p>
        )}
      </div>
      <p className="auth-footnote">
        Your cameras and recordings stay private. Two-factor authentication is
        required to access them.
      </p>
    </main>
  );
}
