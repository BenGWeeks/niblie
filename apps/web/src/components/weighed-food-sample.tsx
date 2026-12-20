import { useTranslate } from "@/components/language";
import type { Food } from "@/lib/food-types";

export type FoodSample = Food["calibrations"][number];

export function WeighedFoodSample({ sample }: { sample?: FoodSample }) {
  const tr = useTranslate();

  return (
    <>
      <label>
        {tr("Actual weighed sample (g)")}
        <input
          name="grams"
          type="number"
          min="0.001"
          max="2000"
          step="0.001"
          defaultValue={sample?.sampleGrams ?? 30}
          required
        />
      </label>
      <label>
        {tr("Biscuits counted in this sample")}
        <input
          name="pieces"
          type="number"
          min="1"
          max="100000"
          step="1"
          defaultValue={sample?.samplePieces}
          required
        />
      </label>
    </>
  );
}
