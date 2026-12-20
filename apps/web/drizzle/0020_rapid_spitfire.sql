CREATE TABLE `food_photo_cleanup` (
	`id` text PRIMARY KEY NOT NULL,
	`filename` text NOT NULL,
	`created_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_attempt_at` integer
);

--> statement-breakpoint
CREATE TRIGGER `queue_deleted_food_photo` AFTER DELETE ON `food_photo`
BEGIN
 INSERT OR IGNORE INTO `food_photo_cleanup` (`id`,`filename`,`created_at`,`attempts`)
 VALUES ('preview:' || OLD.id, OLD.filename, CAST(strftime('%s','now') AS INTEGER)*1000, 0);
 INSERT OR IGNORE INTO `food_photo_cleanup` (`id`,`filename`,`created_at`,`attempts`)
 VALUES ('original:' || OLD.id, OLD.original_filename, CAST(strftime('%s','now') AS INTEGER)*1000, 0);
END;
