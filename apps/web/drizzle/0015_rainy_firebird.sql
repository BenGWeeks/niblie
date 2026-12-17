CREATE TABLE `recording_settings` (
	`household_id` text PRIMARY KEY NOT NULL,
	`motion_sensitivity` text DEFAULT 'medium' NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
