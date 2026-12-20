import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
export default async function Page({
  params,
}: {
  params: Promise<{ view: string }>;
}) {
  const { view } = await params;
  if (
    view !== "devices" &&
    view !== "cameras" &&
    view !== "pets" &&
    view !== "recordings" &&
    view !== "settings" &&
    view !== "tv"
  )
    notFound();
  return <Dashboard demo view={view} />;
}
