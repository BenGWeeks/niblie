import { useLocalSearchParams } from "expo-router";
import App from "../../App";
import { AlertActivity } from "../AlertActivity";
import { opaque } from "../local-notifications-state";
import { NotificationSettings } from "../NotificationSettings";

export default function Notifications() {
  const { tap } = useLocalSearchParams<{ tap?: string }>();
  return (
    <App view="settings">
      {opaque(tap) ? (
        (open) => <AlertActivity key={tap} tap={tap} open={open} />
      ) : (
        <NotificationSettings />
      )}
    </App>
  );
}
