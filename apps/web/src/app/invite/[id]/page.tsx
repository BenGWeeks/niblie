import Link from "next/link";
import { publicAppURL } from "@/lib/app-url";
import { AcceptInvitation } from "@/components/accept-invitation";
import { BrandLogo } from "@/components/brand";
import {
  findPendingInvitation,
  invitedRegistrationEnabled,
} from "@/lib/pending-invitation";

export default async function InvitationPage({
  params,
}: PageProps<"/invite/[id]">) {
  const { id } = await params;
  const pending = await findPendingInvitation(id);
  if (pending)
    return (
      <AcceptInvitation
        id={id}
        allowSignup={invitedRegistrationEnabled()}
        server={publicAppURL()?.origin}
      />
    );
  return (
    <main className="auth-page">
      <Link href="/" className="wordmark">
        <BrandLogo />
      </Link>
      <section className="auth-card">
        <h1>This invitation is no longer active.</h1>
        <p>
          It may have expired, been cancelled or already been used. Ask the
          person who invited you for a new link.
        </p>
        <p className="auth-switch">
          Already joined? <Link href="/login">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
