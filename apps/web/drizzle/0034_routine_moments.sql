ALTER TABLE device ADD routine_rule text;
--> statement-breakpoint
ALTER TABLE recording ADD routine_rule text;
--> statement-breakpoint
ALTER TABLE recording ADD routine_match integer DEFAULT 0 NOT NULL;
