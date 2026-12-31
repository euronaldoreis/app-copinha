import { sql } from "drizzle-orm";
import type { Segment } from "@/lib/live";
import type { AvatarLook } from "@/lib/sprite";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const players = sqliteTable(
  "players",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    photoUrl: text("photo_url"),
    /** Aparência escolhida para o avatar em pixel art; null = automática. */
    avatar: text("avatar", { mode: "json" }).$type<AvatarLook | null>(),
    /** Hash (sha256) do link de acesso do jogador; null = sem acesso. Nunca guarda o link em si. */
    accessHash: text("access_hash"),
    /** Moldura e efeito da carta em uso, comprados na loja (ver src/lib/shop.ts). */
    frame: text("frame"),
    effect: text("effect"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    uniqueIndex("players_name_idx").on(t.name),
    uniqueIndex("players_access_hash_idx").on(t.accessHash),
  ],
);

/** Foto enviada de um jogador (imagem em base64). Fora do players para não pesar nas listas. */
export const playerPhotos = sqliteTable("player_photos", {
  playerId: integer("player_id")
    .primaryKey()
    .references(() => players.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: text("data").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Tentativas de login por origem (IP), para limitar tentativa e erro na senha. */
export const loginAttempts = sqliteTable("login_attempts", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull().default(0),
  /** Início da janela de contagem, em ms desde 1970. */
  windowStart: integer("window_start").notNull(),
});

export const teams = sqliteTable(
  "teams",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    /** Link da imagem do escudo (da API-Football ou colado pelo admin). */
    badgeUrl: text("badge_url"),
  },
  (t) => [uniqueIndex("teams_name_idx").on(t.name)],
);

/**
 * Imagem do escudo de cada time, guardada no banco e servida em /escudo/<id>.
 * O servidor de imagens da API-Football não serve bem para ser usado direto
 * nas páginas; a própria API recomenda guardar as imagens do seu lado.
 */
export const teamBadges = sqliteTable("team_badges", {
  teamId: integer("team_id")
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  /** Imagem em base64. */
  data: text("data").notNull(),
  /** De onde a imagem foi baixada (o mesmo link de teams.badge_url). */
  sourceUrl: text("source_url").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const editions = sqliteTable("editions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  number: integer("number").notNull(),
  name: text("name").notNull(),
  game: text("game").notNull(),
  playedOn: text("played_on"),
  /** Onde a edição acontece ("Casa do Brando"). */
  place: text("place"),
  /** grupos | liga | mata | manual */
  format: text("format").notNull(),
  groupsCount: integer("groups_count").notNull().default(0),
  legs: integer("legs").notNull().default(1),
  /** Confrontos da fase de grupos: interno | cruzado | misto */
  pairing: text("pairing").notNull().default("interno"),
  /** No misto: adversários do outro grupo que cada um enfrenta (0 = todos). */
  crossGames: integer("cross_games").notNull().default(0),
  qualifiers: integer("qualifiers").notNull().default(0),
  /** Vagas do mata-mata que saem de jogos de repescagem (0 = nenhuma). */
  playoffs: integer("playoffs").notNull().default(0),
  thirdPlace: integer("third_place", { mode: "boolean" })
    .notNull()
    .default(false),
  /** inscricoes | andamento | encerrada */
  status: text("status").notNull().default("inscricoes"),
  /** Falso = torneio só com os jogadores, sem times. */
  useTeams: integer("use_teams", { mode: "boolean" }).notNull().default(true),
  /** O sorteio tira um time só, com que todos jogam. */
  oneTeam: integer("one_team", { mode: "boolean" }).notNull().default(false),
  /** Times disponíveis para o sorteio (JSON com os nomes). */
  teamPool: text("team_pool", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'`),
  notes: text("notes"),
  /** Tela que o admin mandou a TV mostrar: sorteio | edicao (null = nenhuma). */
  tvView: text("tv_view"),
  /** Sobe a cada pedido do admin; a TV só obedece aos que chegam com ela aberta. */
  tvSeq: integer("tv_seq").notNull().default(0),
  /** Quando começou (tabela gerada) e terminou (último placar), em ISO. */
  startedAt: text("started_at"),
  finishedAt: text("finished_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const entries = sqliteTable(
  "entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id),
    teamId: integer("team_id").references(() => teams.id),
    groupLabel: text("group_label"),
    seed: integer("seed").notNull().default(0),
    /** Colocação final: campeao, vice, terceiro, quarto, semifinal, ... */
    result: text("result"),
    /**
     * Saiu da competição no meio: "grupo" (durante a fase de grupos: não ocupa
     * vaga) ou "mata" (já classificado). Null = continua na disputa.
     */
    withdrawnStage: text("withdrawn_stage"),
    /** Quem entrou na vaga dele no mata-mata (null = ninguém: valeu o W.O.). */
    replacedBy: integer("replaced_by"),
  },
  (t) => [
    uniqueIndex("entries_edition_player_idx").on(t.editionId, t.playerId),
    index("entries_player_idx").on(t.playerId),
  ],
);

export const matches = sqliteTable(
  "matches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    /** grupo | mata | terceiro */
    stage: text("stage").notNull(),
    round: integer("round").notNull(),
    slot: integer("slot").notNull(),
    groupLabel: text("group_label"),
    homeEntryId: integer("home_entry_id").references(() => entries.id, {
      onDelete: "cascade",
    }),
    awayEntryId: integer("away_entry_id").references(() => entries.id, {
      onDelete: "cascade",
    }),
    /** De onde vem o participante quando ainda não está definido (ex.: G:A:1, W:1:0). */
    homeSource: text("home_source"),
    awaySource: text("away_source"),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    homePens: integer("home_pens"),
    awayPens: integer("away_pens"),
    /** Vitória por W.O.: vale na tabela, mas não nas estatísticas. */
    walkover: integer("walkover", { mode: "boolean" }).notNull().default(false),
    playedAt: text("played_at"),
    /** Bola rolando e apito final, em ISO. Null em quem só lançou o placar. */
    startedAt: text("started_at"),
    endedAt: text("ended_at"),
    /** Trechos com a bola rolando, para o relógio parar nos intervalos. */
    periods: text("periods", { mode: "json" }).$type<Segment[]>(),
    /** Até quando a Lixos Bet aceita aposta neste jogo, em ISO (null = até o placar). */
    betsCloseAt: text("bets_close_at"),
  },
  (t) => [index("matches_edition_idx").on(t.editionId)],
);

/**
 * Escolha dos times de uma edição, antes do sorteio: cada jogador cita times
 * ("escolha") e depois bane um dos citados ("veto"). O que sobra vira a lista
 * de times do sorteio (editions.teamPool).
 */
export const teamChoices = sqliteTable(
  "team_choices",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** escolha | veto */
    kind: text("kind").notNull(),
    team: text("team").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("team_choices_edition_idx").on(t.editionId)],
);

/**
 * Gols marcados ao vivo. Durante a partida o placar é a contagem deles; ao
 * encerrar, ele vai para o jogo, e aqui ficam os minutos.
 */
export const goals = sqliteTable(
  "goals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    matchId: integer("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    /** home | away: para quem valeu o gol. */
    side: text("side").notNull(),
    /**
     * Minuto de bola rolando, em tempo real, a partir de 1. Escrito à mão, é o
     * que aparece no app (o do placar do jogo: ver src/lib/gameTime.ts).
     */
    minute: integer("minute").notNull(),
    /** Minuto corrigido ou informado à mão. */
    manual: integer("manual", { mode: "boolean" }).notNull().default(false),
    /** Tempo da partida: 1 e 2, ou 3 e 4 na prorrogação. */
    period: integer("period").notNull().default(1),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("goals_edition_idx").on(t.editionId),
    index("goals_match_idx").on(t.matchId),
  ],
);

/**
 * Apostas da Lixos Bet, em latinhas (moeda de brincadeira). Só a aposta fica
 * gravada: se ganhou, perdeu ou foi devolvida sai do jogo (src/lib/bets.ts),
 * então corrigir um placar refaz os pagamentos sozinho.
 */
export const bets = sqliteTable(
  "bets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    matchId: integer("match_id").references(() => matches.id, { onDelete: "set null" }),
    /** Quem jogava na hora da aposta: se o confronto mudar, ela é devolvida. */
    homeEntryId: integer("home_entry_id").notNull(),
    awayEntryId: integer("away_entry_id").notNull(),
    /** home | draw | away */
    pick: text("pick").notNull(),
    stake: integer("stake").notNull(),
    /** Cotação da hora da aposta, em centésimos (1,85 = 185). */
    odds: integer("odds").notNull(),
    /** Feita com a bola rolando (ver src/lib/liveBets.ts). */
    live: integer("live", { mode: "boolean" }).notNull().default(false),
    /** Ao vivo: o placar na hora da aposta. */
    homeGoals: integer("home_goals"),
    awayGoals: integer("away_goals"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [
    index("bets_edition_idx").on(t.editionId),
    // antes do jogo é uma só; ao vivo, quantas quiser
    uniqueIndex("bets_match_player_before_idx")
      .on(t.matchId, t.playerId)
      .where(sql`live = 0`),
  ],
);

/** Latinhas que o jogador catou depois de zerar o saldo. */
export const betHandouts = sqliteTable(
  "bet_handouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (t) => [index("bet_handouts_edition_idx").on(t.editionId)],
);

/**
 * Lucro da Lixos Bet trocado por lixocoins, uma vez por copinha. O que se ganha
 * em campo não fica gravado: sai dos jogos (ver src/lib/coins.ts).
 */
export const canExchanges = sqliteTable(
  "can_exchanges",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    coins: integer("coins").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("can_exchanges_player_edition_idx").on(t.playerId, t.editionId)],
);

/** Itens da loja que cada jogador comprou, pelo preço da hora. */
export const purchases = sqliteTable(
  "purchases",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** Tipo e item: "moldura:neon". */
    item: text("item").notNull(),
    price: integer("price").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("purchases_player_item_idx").on(t.playerId, t.item)],
);

/** Jogador como o site o usa: sem o hash de acesso, que não deve sair do servidor. */
export type Player = Omit<typeof players.$inferSelect, "accessHash">;
export type Team = typeof teams.$inferSelect;
export type Edition = typeof editions.$inferSelect;
export type Entry = typeof entries.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type TeamChoice = typeof teamChoices.$inferSelect;
export type Bet = typeof bets.$inferSelect;
export type BetHandout = typeof betHandouts.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type CanExchange = typeof canExchanges.$inferSelect;
export type Purchase = typeof purchases.$inferSelect;
