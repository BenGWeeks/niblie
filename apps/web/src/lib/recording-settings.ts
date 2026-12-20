export const motionPresets = {
  low: { threshold: 0.025, minimumFrames: 3 },
  medium: { threshold: 0.008, minimumFrames: 2 },
  high: { threshold: 0.003, minimumFrames: 2 },
} as const;

export const defaultRetentionDays = 30;
export const maxRetentionDays = 365;
