import { requiresTwoFactor } from "@/lib/two-factor-policy";
import { LanguagePicker } from "@/components/language";
import { serverTranslator } from "@/lib/server-language";
import Link from "next/link";
import { phoneLinks } from "@/lib/app-url";
import { AcceptInvitation } from "@/components/accept-invitation";
import { BrandLogo } from "@/components/brand";
import {
  findPendingInvitation,
  invitedRegistrationEnabled,
} from "@/lib/pending-invitation";

export default async function InvitationPage({
  params,
}: PageProps<"/invite/[id]">) {
  const tr = await serverTranslator();

  const { id } = await params;
  const pending = await findPendingInvitation(id);
  if (pending)
    return (
      <AcceptInvitation
        id={id}
        allowSignup={invitedRegistrationEnabled()}
        requireTwoFactor={requiresTwoFactor()}
        links={phoneLinks()}
      />
    );
  return (
    <main className="auth-page">
      <Link href="/" className="wordmark">
        <BrandLogo />
      </Link>
      <section className="auth-card">
        <LanguagePicker compact />
        <h1>{tr("This invitation is no longer active.")}</h1>
        <p>
          {tr(
            "It may have expired, been cancelled or already been used. Ask the person who invited you for a new link.",
          )}
        </p>
        <p className="auth-switch">
          {tr("Already joined?")} <Link href="/login">{tr("Sign in")}</Link>
        </p>
      </section>
    </main>
  );
}
