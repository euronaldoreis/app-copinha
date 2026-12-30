DROP INDEX `bets_match_player_idx`;--> statement-breakpoint
ALTER TABLE `bets` ADD `live` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `bets` ADD `home_goals` integer;--> statement-breakpoint
ALTER TABLE `bets` ADD `away_goals` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `bets_match_player_live_idx` ON `bets` (`match_id`,`player_id`,`live`);