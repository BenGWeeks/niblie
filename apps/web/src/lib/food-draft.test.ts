import { expect, test } from "bun:test";
import { mergeNutrition } from "./food-nutrition";

test("an incomplete nutrition scan preserves existing values and accepts zero", () => {
  const food = {
    proteinPercent: 25,
    fatPercent: 3,
    ingredients: "grain",
    energyKcalPer100g: 450,
    sourceUrl: "https://example.org/food",
  };
  expect(
    mergeNutrition(food, {
      fatPercent: 0,
      ingredients: "  ",
      proteinPercent: null,
      sourceUrl: null,
    }),
  ).toEqual({ ...food, fatPercent: 0 });
  expect(mergeNutrition(food)).toEqual(food);
});
