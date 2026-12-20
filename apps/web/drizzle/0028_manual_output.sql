ALTER TABLE `manual_feed` ADD `purpose` text DEFAULT 'manual' NOT NULL CHECK (`purpose` IN ('manual','supervised','empty-test'));
--> statement-breakpoint
ALTER TABLE `manual_feed` ADD `reported_at` integer;
