ALTER TABLE `editions` ADD `started_at` text;--> statement-breakpoint
ALTER TABLE `editions` ADD `finished_at` text;--> statement-breakpoint
-- Copinhas de antes desta coluna: do primeiro ao último placar lançado, só
-- quando os placares foram lançados no dia da edição (horário de Manaus) e o
-- intervalo parece o de uma noite de jogos, e não o de alguém digitando depois.
UPDATE `editions` SET
  `started_at` = (SELECT min(`played_at`) FROM `matches` WHERE `edition_id` = `editions`.`id`),
  `finished_at` = (SELECT max(`played_at`) FROM `matches` WHERE `edition_id` = `editions`.`id`)
WHERE `status` = 'encerrada'
  AND `format` <> 'manual'
  AND (SELECT date(min(`played_at`), '-4 hours') FROM `matches` WHERE `edition_id` = `editions`.`id`) = `played_on`
  AND (SELECT (julianday(max(`played_at`)) - julianday(min(`played_at`))) * 24 FROM `matches` WHERE `edition_id` = `editions`.`id`) BETWEEN 0.5 AND 18;--> statement-breakpoint
UPDATE `editions` SET
  `started_at` = (SELECT min(`played_at`) FROM `matches` WHERE `edition_id` = `editions`.`id`)
WHERE `status` = 'andamento'
  AND (SELECT date(min(`played_at`), '-4 hours') FROM `matches` WHERE `edition_id` = `editions`.`id`) = `played_on`;
