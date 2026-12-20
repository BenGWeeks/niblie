import { Dashboard } from "@/components/dashboard";
import { NotificationSettings } from "@/components/notification-settings";
export default function Page() {
  return (
    <Dashboard view="settings">
      <NotificationSettings />
    </Dashboard>
  );
}
