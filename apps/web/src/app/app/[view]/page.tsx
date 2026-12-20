import { notFound, redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
export default async function Page({
  params,
}: {
  params: Promise<{ view: string }>;
}) {
  const { view } = await params;
  if (view === "recordings") redirect("/app");
  if (view === "cameras") redirect("/app/devices");
  if (
    view !== "cameras" &&
    view !== "devices" &&
    view !== "pets" &&
    view !== "recordings" &&
    view !== "settings" &&
    view !== "tv"
  )
    notFound();
  return <Dashboard view={view} />;
}
