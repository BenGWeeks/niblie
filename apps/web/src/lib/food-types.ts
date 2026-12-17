import type { FoodNutrition } from "./food-nutrition";
export type FoodPhoto = {
  id: string;
  role: "front" | "label";
  createdAt?: string;
};
export type Food = {
  id: string;
  name: string;
  brand: string | null;
  flavour: string | null;
  nutrition: FoodNutrition;
  photos: FoodPhoto[];
  calibrations: {
    id: string;
    sampleGrams: number;
    samplePieces: number;
    gramsPerPiece: number;
  }[];
};
