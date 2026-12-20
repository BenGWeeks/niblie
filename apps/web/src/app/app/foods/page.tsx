import { Dashboard } from "@/components/dashboard";
import { FoodLibrary } from "@/components/food-library";
export default function Page() {
  return (
    <Dashboard view="foods">
      <FoodLibrary />
    </Dashboard>
  );
}
