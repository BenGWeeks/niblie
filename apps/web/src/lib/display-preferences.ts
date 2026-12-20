import { z } from "zod";
export const displayInput = z.object({
  dateFormat: z.enum(["uk", "us", "iso"]).default("uk"),
  clock: z.enum(["24", "12"]).default("24"),
  timeZone: z
    .string()
    .max(100)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, "Choose a valid timezone.")
    .default("Europe/London"),
});
export type DisplayPreferences = z.infer<typeof displayInput>;
export const defaultDisplay: DisplayPreferences = {
  dateFormat: "uk",
  clock: "24",
  timeZone: "Europe/London",
};
