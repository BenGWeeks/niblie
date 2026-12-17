CREATE TABLE `pet_reference_photo` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`pet_id` text NOT NULL,
	`filename` text NOT NULL,
	`added_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pet_id`) REFERENCES `pet`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `pet_weight` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`pet_id` text NOT NULL,
	`grams` integer NOT NULL,
	`measured_at` integer NOT NULL,
	`added_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pet_id`) REFERENCES `pet`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `pet` ADD `date_of_birth` text;--> statement-breakpoint
ALTER TABLE `recording` ADD `identity_reviewed_by` text REFERENCES user(id);--> statement-breakpoint
ALTER TABLE `recording` ADD `identity_reviewed_at` integer;