PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_portion_calibration` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`device_id` text NOT NULL,
	`food_id` text NOT NULL,
	`sample_portions` integer NOT NULL,
	`sample_milligrams` integer,
	`sample_pieces` integer,
	`notes` text,
	`added_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`food_id`) REFERENCES `food`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`added_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_portion_calibration`("id", "household_id", "device_id", "food_id", "sample_portions", "sample_milligrams", "sample_pieces", "notes", "added_by", "created_at") SELECT "id", "household_id", "device_id", "food_id", "sample_portions", "sample_milligrams", NULL, NULL, "added_by", "created_at" FROM `portion_calibration`;--> statement-breakpoint
DROP TABLE `portion_calibration`;--> statement-breakpoint
ALTER TABLE `__new_portion_calibration` RENAME TO `portion_calibration`;--> statement-breakpoint
PRAGMA foreign_keys=ON;