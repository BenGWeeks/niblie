CREATE TABLE `device_telemetry` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`device_id` text NOT NULL,
	`captured_at` integer NOT NULL,
	`day` text NOT NULL,
	`source` text NOT NULL,
	`online` integer,
	`water_percent` integer,
	`today_water_ml` integer,
	`today_drink_count` integer,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE cascade
);
