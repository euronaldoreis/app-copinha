CREATE TABLE `goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`edition_id` integer NOT NULL,
	`match_id` integer NOT NULL,
	`side` text NOT NULL,
	`minute` integer NOT NULL,
	`period` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`edition_id`) REFERENCES `editions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `goals_edition_idx` ON `goals` (`edition_id`);--> statement-breakpoint
CREATE INDEX `goals_match_idx` ON `goals` (`match_id`);--> statement-breakpoint
ALTER TABLE `matches` ADD `started_at` text;--> statement-breakpoint
ALTER TABLE `matches` ADD `ended_at` text;--> statement-breakpoint
ALTER TABLE `matches` ADD `periods` text;