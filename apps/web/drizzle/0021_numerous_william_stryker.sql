CREATE TABLE `home_assistant_connection` (
	`household_id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`encrypted_token` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `device` ADD `home_assistant_entity_id` text;