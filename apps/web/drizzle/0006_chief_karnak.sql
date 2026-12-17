ALTER TABLE `pet_reference_photo` ADD `original_filename` text;--> statement-breakpoint
ALTER TABLE `pet_reference_photo` ADD `original_mime` text;--> statement-breakpoint
ALTER TABLE `pet_reference_photo` ADD `width` integer;--> statement-breakpoint
ALTER TABLE `pet_reference_photo` ADD `height` integer;--> statement-breakpoint
ALTER TABLE `pet_reference_photo` ADD `approved` integer DEFAULT false NOT NULL;