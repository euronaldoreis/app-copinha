ALTER TABLE `entries` ADD `withdrawn_stage` text;--> statement-breakpoint
ALTER TABLE `entries` ADD `replaced_by` integer;--> statement-breakpoint
ALTER TABLE `matches` ADD `walkover` integer DEFAULT false NOT NULL;