CREATE TABLE `recording_cleanup` (
	`id` text PRIMARY KEY NOT NULL,
	`filename` text NOT NULL,
	`queued_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `recording_settings` ADD `retention_days` integer DEFAULT 30 NOT NULL;
--> statement-breakpoint
CREATE TRIGGER queue_deleted_recording AFTER DELETE ON recording
BEGIN
  INSERT INTO recording_cleanup (id, filename, queued_at)
  VALUES (OLD.id, OLD.filename, unixepoch() * 1000);
END;
