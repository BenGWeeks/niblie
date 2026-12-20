import { PetProfile } from "@/components/pet-profile";
import { Dashboard } from "@/components/dashboard";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Dashboard view="pets">
      <PetProfile id={(await params).id} />
    </Dashboard>
  );
}
