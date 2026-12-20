import { z } from "zod";
const percent = z.number().min(0).max(100).nullable().optional();
export const nutritionInput = z
  .object({
    proteinPercent: percent,
    fatPercent: percent,
    fibrePercent: percent,
    ashPercent: percent,
    moisturePercent: percent,
    calciumPercent: percent,
    phosphorusPercent: percent,
    omega3Percent: percent,
    omega6Percent: percent,
    energyKcalPer100g: z.number().positive().max(1000).nullable().optional(),
    ingredients: z.string().max(6000).optional(),
    additives: z.string().max(6000).optional(),
    feedingGuidelines: z.string().max(6000).optional(),
    sourceUrl: z
      .string()
      .url()
      .max(2000)
      .refine(
        (v) => ["http:", "https:"].includes(new URL(v).protocol),
        "Use an HTTP or HTTPS source.",
      )
      .nullable()
      .optional(),
    sourceKind: z.enum(["label", "web", "manual"]).optional(),
    reviewed: z.boolean().optional(),
  })
  .strict();
export type FoodNutrition = z.infer<typeof nutritionInput>;
// An unreadable field in a packaging scan is not a request to erase a
// previously reviewed value. An explicit zero is a legitimate measurement.
export function mergeNutrition(saved: FoodNutrition, draft?: FoodNutrition) {
  return {
    ...saved,
    ...Object.fromEntries(
      Object.entries(draft ?? {}).filter(
        ([, v]) => v != null && (typeof v !== "string" || v.trim().length > 0),
      ),
    ),
  } as FoodNutrition;
}

export const nutrientFields = [
  ["proteinPercent", "Protein", "%"],
  ["fatPercent", "Fat", "%"],
  ["fibrePercent", "Fibre", "%"],
  ["ashPercent", "Ash", "%"],
  ["moisturePercent", "Moisture", "%"],
  ["calciumPercent", "Calcium", "%"],
  ["phosphorusPercent", "Phosphorus", "%"],
  ["omega3Percent", "Omega 3", "%"],
  ["omega6Percent", "Omega 6", "%"],
  ["energyKcalPer100g", "Energy", "kcal / 100 g"],
] as const;
