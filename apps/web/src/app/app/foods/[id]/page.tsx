import { Dashboard } from "@/components/dashboard";
import { FoodProfile } from "@/components/food-profile";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Dashboard view="foods">
      <FoodProfile id={(await params).id} />
    </Dashboard>
  );
}
