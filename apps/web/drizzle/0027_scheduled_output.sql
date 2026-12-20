CREATE TABLE `scheduled_output` (
	`device_id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`pairing` text NOT NULL,
	`event_key` text NOT NULL,
	`reported_at` integer NOT NULL,
	`expected` integer NOT NULL,
	`actual` integer NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
