import "../local-notifications-task";
import { Stack } from "expo-router";
export default function Layout() {
  return <Stack screenOptions={{ headerShown: false, animation: "fade" }} />;
}
