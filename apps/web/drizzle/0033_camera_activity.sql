ALTER TABLE recording ADD camera_events text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE activity_follow ADD camera_types text DEFAULT '{}' NOT NULL;
--> statement-breakpoint
ALTER TABLE device ADD recorded_preview integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE device ADD replay_after integer;
