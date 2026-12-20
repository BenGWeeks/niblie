CREATE TABLE `feed_alert_dismissal` (
	`member_id` text NOT NULL,
	`device_id` text NOT NULL,
	`kind` text NOT NULL,
	`alert_id` text NOT NULL,
	PRIMARY KEY(`member_id`, `device_id`, `kind`),
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE cascade
);
