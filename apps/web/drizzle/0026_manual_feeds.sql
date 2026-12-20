CREATE TABLE `manual_feed` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`device_id` text NOT NULL,
	`requested_by` text,
	`requested_at` integer NOT NULL,
	`requested_portions` integer NOT NULL,
	`estimated_milligrams` integer,
	`status` text NOT NULL,
	`reported_portions` integer,
	`completed_at` integer,
	`checked_at` integer,
	`checked_by` text,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requested_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`checked_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `manual_feed_household_time` ON `manual_feed` (`household_id`,`requested_at`);--> statement-breakpoint
CREATE INDEX `manual_feed_device_time` ON `manual_feed` (`device_id`,`requested_at`);