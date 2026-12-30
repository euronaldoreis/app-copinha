DROP INDEX `bets_match_player_live_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `bets_match_player_before_idx` ON `bets` (`match_id`,`player_id`) WHERE live = 0;