CREATE TABLE `feed_subscription` (
	`session_id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`push_token` text NOT NULL,
	`seen` text NOT NULL,
	`subscribed_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `feed_subscription_push_token_unique` ON `feed_subscription` (`push_token`);