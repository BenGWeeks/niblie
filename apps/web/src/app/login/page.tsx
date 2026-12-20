import { phoneLinks } from "@/lib/app-url";
import { AuthForm } from "@/components/auth-form";
import { registrationInvitation } from "@/lib/pending-invitation";
import { safeNext } from "@/lib/safe-next";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);
  return (
    <AuthForm
      links={phoneLinks()}
      next={next}
      invitationId={await registrationInvitation(next)}
    />
  );
}
