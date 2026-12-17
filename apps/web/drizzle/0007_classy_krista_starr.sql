CREATE TABLE `pet_note` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`pet_id` text NOT NULL,
	`occurred_on` text NOT NULL,
	`body` text NOT NULL,
	`source` text NOT NULL,
	`added_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pet_id`) REFERENCES `pet`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`nostr_url` text,
	`notification_settings` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `pet_weight` ADD `date_precision` text DEFAULT 'day' NOT NULL;