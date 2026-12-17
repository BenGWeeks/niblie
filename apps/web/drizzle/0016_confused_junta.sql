CREATE TABLE `food_photo` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`food_id` text NOT NULL,
	`role` text NOT NULL,
	`filename` text NOT NULL,
	`original_filename` text NOT NULL,
	`original_mime` text NOT NULL,
	`added_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`food_id`) REFERENCES `food`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `food` ADD `flavour` text;--> statement-breakpoint
ALTER TABLE `food` ADD `nutrition` text DEFAULT '{}' NOT NULL;