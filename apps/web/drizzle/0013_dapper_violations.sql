CREATE TABLE `portion_calibration` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`device_id` text NOT NULL,
	`food_id` text NOT NULL,
	`sample_portions` integer NOT NULL,
	`sample_milligrams` integer NOT NULL,
	`added_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`food_id`) REFERENCES `food`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `device_food` ADD `portion_calibration_id` text REFERENCES portion_calibration(id);