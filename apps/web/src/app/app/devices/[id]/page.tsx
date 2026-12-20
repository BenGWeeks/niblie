import { Dashboard } from "@/components/dashboard";
import { DeviceProfile } from "@/components/device-profile";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Dashboard view="devices">
      <DeviceProfile id={(await params).id} />
    </Dashboard>
  );
}
