CREATE TABLE `bet_handouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`edition_id` integer NOT NULL,
	`player_id` integer NOT NULL,
	`amount` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`edition_id`) REFERENCES `editions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bet_handouts_edition_idx` ON `bet_handouts` (`edition_id`);--> statement-breakpoint
CREATE TABLE `bets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`edition_id` integer NOT NULL,
	`player_id` integer NOT NULL,
	`match_id` integer,
	`home_entry_id` integer NOT NULL,
	`away_entry_id` integer NOT NULL,
	`pick` text NOT NULL,
	`stake` integer NOT NULL,
	`odds` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`edition_id`) REFERENCES `editions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `bets_edition_idx` ON `bets` (`edition_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bets_match_player_idx` ON `bets` (`match_id`,`player_id`);--> statement-breakpoint
ALTER TABLE `matches` ADD `bets_close_at` text;