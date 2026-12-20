CREATE TABLE `activity_follow` (
	`member_id` text PRIMARY KEY NOT NULL,
	`pets` text NOT NULL,
	`devices` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `feed_subscription` ADD `activity_seen` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE INDEX `recording_household_time` ON `recording` (`household_id`,`started_at`);