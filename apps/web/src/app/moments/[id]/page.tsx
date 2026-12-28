import { requiresTwoFactor } from "@/lib/two-factor-policy";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { PrivateCache } from "@/components/private-cache";
import { DatePreferences } from "@/components/date-preferences";
import { Dashboard } from "@/components/dashboard";
import { SharedMoment } from "@/components/shared-moment";
export const metadata = {
  title: "A private moment · Niblie",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/.test(id)) notFound();
  const next = encodeURIComponent(`/moments/${id}`),
    session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect(`/login?next=${next}`);
  if (requiresTwoFactor() && !session.user.twoFactorEnabled)
    redirect(`/security?next=${next}`);
  return (
    <PrivateCache
      cacheKey={`${session.user.id}:${session.session.id}:${session.session.activeOrganizationId ?? ""}`}
    >
      <DatePreferences>
        <Dashboard view="recordings">
          <SharedMoment id={id} />
        </Dashboard>
      </DatePreferences>
    </PrivateCache>
  );
}
