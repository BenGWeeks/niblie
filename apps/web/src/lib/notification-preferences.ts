import { z } from "zod";
export const notificationInput = z.object({
  newMoments: z.boolean().default(false),
  needsReview: z.boolean().default(false),
  deviceOffline: z.boolean().default(false),
  feedingProblem: z.boolean().default(false),
  lowWater: z.boolean().default(false),
  quietHours: z.boolean().default(true),
  quietStart: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .default("22:00"),
  quietEnd: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .default("07:00"),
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
    })
    .default("Europe/London"),
});
export type NotificationPreferences = z.infer<typeof notificationInput>;
