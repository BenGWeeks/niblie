ALTER TABLE `recording` ADD `animal_review` text DEFAULT 'unidentified' NOT NULL;--> statement-breakpoint
UPDATE recording SET animal_review = 'animals' WHERE pet_id IS NOT NULL OR json_array_length(pet_ids) > 0;
