ALTER TABLE recording_settings ADD protected_before integer;
--> statement-breakpoint
INSERT INTO recording_settings (household_id, retention_days, motion_sensitivity)
SELECT DISTINCT household_id, 30, 'medium' FROM recording WHERE true
ON CONFLICT(household_id) DO NOTHING;
--> statement-breakpoint
-- Older installs had no expiry. Preserve their existing moments until an
-- administrator deliberately includes them in the new default policy.
UPDATE recording_settings SET protected_before = unixepoch() * 1000 + 1000
WHERE retention_days = 30 AND EXISTS (
  SELECT 1 FROM recording WHERE recording.household_id = recording_settings.household_id
);
