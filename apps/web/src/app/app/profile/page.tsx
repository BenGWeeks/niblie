import { Dashboard } from "@/components/dashboard";
import { MyProfile } from "@/components/my-profile";
export default function Page() {
  return (
    <Dashboard view="settings">
      <MyProfile />
    </Dashboard>
  );
}
