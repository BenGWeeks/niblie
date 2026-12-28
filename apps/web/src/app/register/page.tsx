import { requiresTwoFactor } from "@/lib/two-factor-policy";
import { redirect } from "next/navigation";
import { phoneLinks } from "@/lib/app-url";
import { AuthForm } from "@/components/auth-form";
import { registrationInvitation } from "@/lib/pending-invitation";
import { safeNext } from "@/lib/safe-next";

export default async function Register({
  searchParams,
}: PageProps<"/register">) {
  const next = safeNext((await searchParams).next);
  const invitationId = await registrationInvitation(next);
  if (!invitationId) redirect(next.startsWith("/invite/") ? next : "/login");
  return (
    <AuthForm
      requireTwoFactor={requiresTwoFactor()}
      links={phoneLinks()}
      register
      invitationId={invitationId}
      next={next}
    />
  );
}
