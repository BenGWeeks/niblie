import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SecuritySetup } from "@/components/security-setup";
import { authLink, safeNext } from "@/lib/safe-next";

export default async function Security({
  searchParams,
}: PageProps<"/security">) {
  const next = safeNext((await searchParams).next);
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect(authLink("/login", next));
  if (session.user.twoFactorEnabled) redirect(next);
  return <SecuritySetup next={next} />;
}
