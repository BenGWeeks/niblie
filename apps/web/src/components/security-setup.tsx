"use client";
import { authError } from "@/lib/language";
import { LanguagePicker, useTranslate } from "@/components/language";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { ShieldCheck, ArrowRight, Download } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "./ui/button";
import { BrandLogo } from "./brand";
export function SecuritySetup({ next }: { next: string }) {
  const tr = useTranslate();

  const router = useRouter();
  const [uri, setUri] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [verified, setVerified] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function enable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const password = String(new FormData(event.currentTarget).get("password"));
    const result = await authClient.twoFactor.enable({ password });
    if (result.error)
      setError(
        authError(
          result.error,
          tr("Could not set up two-factor authentication."),
          tr,
        ),
      );
    else if (result.data && "totpURI" in result.data) {
      setUri(result.data.totpURI);
      setCodes(result.data.backupCodes);
    }
    setBusy(false);
  }
  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await authClient.twoFactor.verifyTotp({
      code: String(new FormData(event.currentTarget).get("code")),
    });
    if (result.error)
      setError(
        authError(result.error, tr("Check the code and try again."), tr),
      );
    else setVerified(true);
    setBusy(false);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          tr("Niblie recovery codes — store safely") +
            "\n\n" +
            codes.join("\n"),
        ],
        {
          type: "text/plain",
        },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "niblie-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <main className="auth-page">
      <div className="wordmark">
        <BrandLogo />
      </div>
      <div className="auth-card security-card">
        <div className="auth-tools">
          <span className="auth-icon">
            <ShieldCheck />
          </span>
          <LanguagePicker compact />
        </div>
        <div className="eyebrow">{tr("A LITTLE EXTRA PEACE OF MIND")}</div>
        <h1>
          {verified ? tr("You’re all set.") : tr("Keep your home private.")}
        </h1>
        <p>
          {verified
            ? tr(
                "Save your recovery codes somewhere safe before continuing. Each code can be used once.",
              )
            : tr(
                "Set up an authenticator to protect your cameras, recordings and household.",
              )}
        </p>
        {!uri ? (
          <form onSubmit={enable}>
            <label>
              {tr("Confirm your password")}
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <Button disabled={busy}>
              {tr("Set up authenticator")} <ArrowRight size={17} />
            </Button>
          </form>
        ) : !verified ? (
          <>
            <div className="qr">
              <QRCodeSVG value={uri} size={190} />
            </div>
            <p>
              {tr(
                "Scan this QR code with your authenticator app, then enter its code.",
              )}
            </p>
            <details>
              <summary>{tr("Can’t scan the code?")}</summary>
              <p>
                {tr(
                  "If you’re on the same phone, add a time-based account in your authenticator app using this setup key. Return here and enter the six-digit code. Keep the key private.",
                )}
              </p>
              <code className="secret-code">
                {new URL(uri).searchParams.get("secret")}
              </code>
            </details>
            <form onSubmit={verify}>
              <label>
                {tr("Six-digit code")}
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                />
              </label>
              <Button disabled={busy}>{tr("Verify authenticator")}</Button>
            </form>
          </>
        ) : (
          <>
            <div className="backup-codes">
              {codes.map((c) => (
                <code key={c}>{c}</code>
              ))}
            </div>
            <Button variant="outline" onClick={download}>
              <Download size={16} /> {tr("Download recovery codes")}
            </Button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={saved}
                onChange={(e) => setSaved(e.target.checked)}
              />
              {tr("I’ve stored my recovery codes safely.")}
            </label>
            <Button disabled={!saved} onClick={() => router.push(next)}>
              {next.startsWith("/invite/")
                ? tr("Return to invitation")
                : tr("Meet your household")}{" "}
              <ArrowRight size={17} />
            </Button>
          </>
        )}
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </main>
  );
}
