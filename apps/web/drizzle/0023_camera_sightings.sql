ALTER TABLE `device` ADD `record_sightings` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `device` ADD `last_detection_check` integer;