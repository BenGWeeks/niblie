import { requiresTwoFactor } from "@/lib/two-factor-policy";
import { PrivateCache } from "@/components/private-cache";
import { DatePreferences } from "@/components/date-preferences";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { authLink } from "@/lib/safe-next";
export default async function PrivateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const next = requestHeaders.get("x-niblie-tv") === "1" ? "/app/tv" : "/app";
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect(authLink("/login", next));
  if (requiresTwoFactor() && !session.user.twoFactorEnabled)
    redirect(authLink("/security", next));
  return (
    <PrivateCache
      cacheKey={`${session.user.id}:${session.session.id}:${session.session.activeOrganizationId ?? ""}`}
    >
      <DatePreferences>{children}</DatePreferences>
    </PrivateCache>
  );
}
