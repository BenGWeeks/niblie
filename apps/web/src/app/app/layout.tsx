import { PrivateCache } from "@/components/private-cache";
import { DatePreferences } from "@/components/date-preferences";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
export default async function PrivateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (!session.user.twoFactorEnabled) redirect("/security");
  return <PrivateCache cacheKey={`${session.user.id}:${session.session.id}:${session.session.activeOrganizationId??""}`}><DatePreferences>{children}</DatePreferences></PrivateCache>;
}
