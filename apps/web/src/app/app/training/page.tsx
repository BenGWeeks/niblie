import { Dashboard } from "@/components/dashboard";
import { TrainingPage } from "@/components/training-page";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const query = await searchParams;
  const day =
    query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
      ? query.date
      : undefined;
  return (
    <Dashboard view="training">
      <TrainingPage day={day} />
    </Dashboard>
  );
}
