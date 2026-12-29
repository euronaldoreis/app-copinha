// Regras do torneio: tabela de jogos, classificação, chaveamento e colocações.
// Tudo aqui é função pura (sem banco), para poder ser testado e reutilizado
// tanto no servidor quanto nos formulários.

import { roundLabel } from "./labels";

export type Format = "grupos" | "liga" | "mata" | "manual";
/** Fases dos jogos. "repescagem": jogo extra que vale uma vaga no mata-mata. */
export type Stage = "grupo" | "repescagem" | "mata" | "terceiro";
/**
 * Quem enfrenta quem na fase de grupos:
 * - interno: cada um joga contra os do próprio grupo;
 * - cruzado: cada um joga contra todos do grupo vizinho (A com B, C com D);
 * - misto: as duas coisas.
 * A classificação é sempre separada por grupo.
 */
export type Pairing = "interno" | "cruzado" | "misto";
export const PAIRINGS: Pairing[] = ["interno", "cruzado", "misto"];
export type ResultCode =
  | "campeao"
  | "vice"
  | "terceiro"
  | "quarto"
  | "semifinal"
  | "quartas"
  | "oitavas"
  | "eliminado"
  | "grupos"
  | "liga"
  | "participou";

export interface FormatConfig {
  format: Format;
  /** Número de grupos (só no formato "grupos"). */
  groupsCount: number;
  /** 1 = turno único, 2 = ida e volta (fase de grupos / pontos corridos). */
  legs: number;
  /** Confrontos da fase de grupos (só no formato "grupos"). */
  pairing: Pairing;
  /**
   * No misto: quantos adversários do outro grupo cada um enfrenta (0 = todos).
   * Com ida e volta, cada adversário é enfrentado duas vezes.
   */
  crossGames: number;
  /** Quantos avançam para o mata-mata (0 = campeão por pontos, só na liga). */
  qualifiers: number;
  thirdPlace: boolean;
  /**
   * Quantas das vagas do mata-mata saem da repescagem (0 = nenhuma). Cada vaga
   * é um jogo extra cujo vencedor entra no mata-mata; os confrontos da
   * repescagem são escolhidos pelo organizador.
   */
  playoffs?: number;
}

export interface EntryLike {
  id: number;
  seed: number;
  groupLabel: string | null;
  /** Saiu da competição: "grupo" ou "mata" (ver entries.withdrawnStage). */
  withdrawnStage?: string | null;
}

export interface MatchLike {
  id: number;
  stage: string;
  round: number;
  slot: number;
  groupLabel: string | null;
  homeEntryId: number | null;
  awayEntryId: number | null;
  homeSource: string | null;
  awaySource: string | null;
  homeScore: number | null;
  awayScore: number | null;
  homePens: number | null;
  awayPens: number | null;
  walkover?: boolean;
  /** Bola rolando marcada ao vivo (ver src/lib/live.ts). */
  startedAt?: string | null;
}

export type PlannedMatch = Omit<
  MatchLike,
  "id" | "homeScore" | "awayScore" | "homePens" | "awayPens" | "walkover" | "startedAt"
>;

export const GROUP_LABELS = "ABCDEFGHIJKLMNOP".split("");

export function isPowerOfTwo(n: number) {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0;
}

/** Normaliza a configuração para o formato escolhido. */
export function normalizeConfig(config: FormatConfig): FormatConfig {
  const legs = config.legs === 2 ? 2 : 1;
  const pairing = PAIRINGS.includes(config.pairing) ? config.pairing : "interno";
  const crossGames =
    pairing === "misto" && Number.isInteger(config.crossGames)
      ? Math.max(0, config.crossGames)
      : 0;
  const playoffs =
    config.qualifiers >= 2 && Number.isInteger(config.playoffs)
      ? Math.min(Math.max(0, config.playoffs!), config.qualifiers - 1)
      : 0;
  switch (config.format) {
    case "grupos":
      return { ...config, legs, pairing, crossGames, playoffs };
    case "liga":
      return {
        ...config,
        legs,
        groupsCount: 1,
        pairing: "interno",
        crossGames: 0,
        playoffs,
      };
    case "mata":
      return {
        ...config,
        legs: 1,
        groupsCount: 0,
        qualifiers: 0,
        pairing: "interno",
        crossGames: 0,
        playoffs: 0,
      };
    default:
      return {
        format: "manual",
        legs: 1,
        groupsCount: 0,
        qualifiers: 0,
        thirdPlace: false,
        pairing: "interno",
        crossGames: 0,
        playoffs: 0,
      };
  }
}

/** Vagas diretas no mata-mata (as que não saem da repescagem). */
export function directSpots(config: FormatConfig) {
  return config.qualifiers - (config.playoffs ?? 0);
}

/** Mensagem de erro da repescagem para n participantes, ou null. */
function playoffProblem(config: FormatConfig, n: number): string | null {
  const p = config.playoffs ?? 0;
  if (p === 0) return null;
  const k = config.qualifiers;
  if (p >= k) return "A repescagem precisa deixar pelo menos uma vaga direta.";
  // Os diretos, mais dois jogadores por jogo de repescagem.
  if (n < k + p)
    return `Com ${p} ${p === 1 ? "vaga" : "vagas"} na repescagem são precisos pelo menos ${k + p} participantes.`;
  return null;
}

/** Devolve uma mensagem de erro, ou null se a configuração serve para n participantes. */
export function validateConfig(raw: FormatConfig, n: number): string | null {
  const config = normalizeConfig(raw);
  if (config.format === "manual") return null;
  if (n < 2) return "É preciso pelo menos 2 participantes.";
  if (config.format === "mata") return null;

  const k = config.qualifiers;
  if (config.format === "liga") {
    if (k === 0) return null;
    if (!isPowerOfTwo(k) || k < 2)
      return "O número de classificados precisa ser 2, 4, 8 ou 16.";
    if (k > n)
      return `Não dá para classificar ${k} com apenas ${n} participantes.`;
    return playoffProblem(config, n);
  }

  const g = config.groupsCount;
  if (!Number.isInteger(g) || g < 2 || g > GROUP_LABELS.length)
    return "Escolha pelo menos 2 grupos.";
  if (n < g * 2)
    return `Com ${g} grupos é preciso pelo menos ${g * 2} participantes.`;
  if (config.pairing !== "interno" && g % 2 === 1)
    return "Para um grupo enfrentar o outro é preciso um número par de grupos.";
  if (config.crossGames > 0) {
    // Limitar os jogos só fecha a conta se os dois grupos tiverem o mesmo
    // tamanho; senão alguém ficaria com um jogo a menos que os colegas de grupo.
    const sizes = groupSizes(n, g);
    for (let i = 0; i + 1 < g; i += 2) {
      const limited = config.crossGames < Math.max(sizes[i], sizes[i + 1]);
      if (limited && sizes[i] !== sizes[i + 1])
        return "Para definir a quantidade de jogos contra o outro grupo, os grupos precisam ter o mesmo tamanho.";
    }
  }
  if (!isPowerOfTwo(k) || k < 2)
    return "O número de classificados precisa ser 2, 4, 8 ou 16.";
  if (k < g)
    return "O número de classificados não pode ser menor que o número de grupos.";
  if (k > n)
    return `Não dá para classificar ${k} com apenas ${n} participantes.`;
  if (Math.floor(n / g) < Math.ceil(directSpots(config) / g))
    return "Os grupos ficam pequenos demais para essa quantidade de classificados.";
  return playoffProblem(config, n);
}

/**
 * Confere grupos montados à mão. `sizes` traz quantos participantes há em cada
 * grupo, na ordem A, B, C... Devolve a mensagem de erro, ou null se serve.
 */
export function validateGroupSizes(
  raw: FormatConfig,
  sizes: number[],
): string | null {
  const config = normalizeConfig(raw);
  if (config.format !== "grupos") return "Esta edição não tem grupos.";
  const g = config.groupsCount;
  if (sizes.length !== g) return `A edição tem ${g} grupos.`;
  const n = sizes.reduce((sum, s) => sum + s, 0);
  const small = sizes.findIndex((s) => s < 2);
  if (small !== -1)
    return `O Grupo ${GROUP_LABELS[small]} precisa de pelo menos 2 participantes.`;
  if (config.pairing !== "interno" && g % 2 === 1)
    return "Para um grupo enfrentar o outro é preciso um número par de grupos.";
  if (config.crossGames > 0) {
    // Com jogos limitados contra o outro grupo, os dois grupos do par
    // precisam ter o mesmo tamanho, senão alguém jogaria menos que os colegas.
    for (let i = 0; i + 1 < g; i += 2) {
      const limited = config.crossGames < Math.max(sizes[i], sizes[i + 1]);
      if (limited && sizes[i] !== sizes[i + 1])
        return `Os grupos ${GROUP_LABELS[i]} e ${GROUP_LABELS[i + 1]} precisam ter o mesmo tamanho para limitar os jogos entre eles.`;
    }
  }
  const k = config.qualifiers;
  if (!isPowerOfTwo(k) || k < 2)
    return "O número de classificados precisa ser 2, 4, 8 ou 16.";
  if (k < g)
    return "O número de classificados não pode ser menor que o número de grupos.";
  if (k > n) return `Não dá para classificar ${k} com apenas ${n} participantes.`;
  const playoff = playoffProblem(config, n);
  if (playoff) return playoff;
  // Cada grupo manda os `full` primeiros; as vagas que sobram vão para os
  // melhores da posição seguinte, que precisam existir em algum grupo. As
  // vagas da repescagem não entram nessa conta.
  const direct = directSpots(config);
  const full = Math.floor(direct / g);
  const extra = direct % g;
  if (Math.min(...sizes) < full)
    return "Algum grupo é pequeno demais para a quantidade de classificados.";
  if (sizes.filter((s) => s > full).length < extra)
    return "Os grupos são pequenos demais para a quantidade de classificados.";
  return null;
}

/** Tamanhos dos grupos para n participantes (os primeiros grupos recebem as sobras). */
export function groupSizes(n: number, groups: number): number[] {
  return Array.from(
    { length: groups },
    (_, i) => Math.floor(n / groups) + (i < n % groups ? 1 : 0),
  );
}

/** Distribui os participantes (já em ordem de sorteio) entre os grupos. */
export function assignGroups(entryIds: number[], groups: number) {
  return entryIds.map((id, i) => ({
    id,
    groupLabel: GROUP_LABELS[i % groups],
  }));
}

/** Todos contra todos pelo método do círculo. */
export function roundRobin(ids: number[], legs: number) {
  const list: (number | null)[] = [...ids];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds = n - 1;
  const games: { round: number; home: number; away: number }[] = [];
  let arr = list;
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a == null || b == null) continue;
      const flip = i === 0 ? r % 2 === 1 : i % 2 === 1;
      games.push({ round: r + 1, home: flip ? b : a, away: flip ? a : b });
    }
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  if (legs === 2) {
    for (const g of [...games]) {
      games.push({ round: g.round + rounds, home: g.away, away: g.home });
    }
  }
  return games;
}

/**
 * Grupo contra grupo: cada participante de `a` enfrenta os de `b`, um jogo por
 * rodada. Se os grupos têm tamanhos diferentes, alguém folga na rodada.
 * `limit` corta o número de rodadas, ou seja, de adversários (0 = todos).
 */
export function crossGroup(a: number[], b: number[], legs: number, limit = 0) {
  const n = Math.max(a.length, b.length);
  const rounds = limit > 0 ? Math.min(limit, n) : n;
  const games: { round: number; home: number; away: number }[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) {
      const x = a[i];
      const y = b[(i + r) % n];
      if (x == null || y == null) continue;
      const flip = (i + r) % 2 === 1;
      games.push({ round: r + 1, home: flip ? y : x, away: flip ? x : y });
    }
  }
  if (legs === 2) {
    for (const g of [...games]) {
      games.push({ round: g.round + rounds, home: g.away, away: g.home });
    }
  }
  return games;
}

/** Ordem padrão de chaveamento: os cabeças 1 e 2 só se encontram na final. */
export function bracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

interface SlotRef {
  entryId: number | null;
  source: string | null;
}

/**
 * Monta o mata-mata a partir da lista de cabeças de chave. Quando o número de
 * participantes não é potência de 2, os melhores cabeças folgam na 1ª fase.
 */
export function planKnockout(
  seeds: SlotRef[],
  thirdPlace: boolean,
): PlannedMatch[] {
  const n = seeds.length;
  if (n < 2) return [];
  let size = 1;
  while (size < n) size *= 2;
  const rounds = Math.log2(size);
  const order = bracketOrder(size);
  const out: PlannedMatch[] = [];

  const make = (round: number, slot: number, a: SlotRef, b: SlotRef) =>
    out.push({
      stage: "mata",
      round,
      slot,
      groupLabel: null,
      homeEntryId: a.entryId,
      awayEntryId: b.entryId,
      homeSource: a.source,
      awaySource: b.source,
    });

  let feed: SlotRef[] = [];
  const firstRoundSlots = new Set<number>();
  for (let i = 0; i < size / 2; i++) {
    const a = order[2 * i];
    const b = order[2 * i + 1];
    const sa = a <= n ? seeds[a - 1] : null;
    const sb = b <= n ? seeds[b - 1] : null;
    if (sa && sb) {
      make(1, i, sa, sb);
      firstRoundSlots.add(i);
      feed.push({ entryId: null, source: `W:1:${i}` });
    } else {
      feed.push((sa ?? sb)!);
    }
  }
  for (let r = 2; r <= rounds; r++) {
    const next: SlotRef[] = [];
    for (let i = 0; i < feed.length / 2; i++) {
      make(r, i, feed[2 * i], feed[2 * i + 1]);
      next.push({ entryId: null, source: `W:${r}:${i}` });
    }
    feed = next;
  }

  if (thirdPlace && rounds >= 2) {
    const semi = rounds - 1;
    const bothSemisExist =
      semi > 1 || (firstRoundSlots.has(0) && firstRoundSlots.has(1));
    if (bothSemisExist) {
      out.push({
        stage: "terceiro",
        round: rounds,
        slot: 0,
        groupLabel: null,
        homeEntryId: null,
        awayEntryId: null,
        homeSource: `L:${semi}:0`,
        awaySource: `L:${semi}:1`,
      });
    }
  }
  return out;
}

/** Cabeças de chave vindos da fase de grupos: 1ºs, depois 2ºs... e os melhores da posição seguinte. */
export function groupSeedSources(qualifiers: number, labels: string[]) {
  const g = labels.length;
  const full = Math.floor(qualifiers / g);
  const extra = qualifiers % g;
  const sources: string[] = [];
  for (let p = 1; p <= full; p++) {
    for (const label of labels) sources.push(`G:${label}:${p}`);
  }
  for (let w = 1; w <= extra; w++) sources.push(`B:${full + 1}:${w}`);
  return sources;
}

/**
 * Gera todos os jogos da edição. As entradas precisam chegar com `seed`
 * (ordem do sorteio) e, quando houver grupos, `groupLabel` definidos.
 */
export function planMatches(
  raw: FormatConfig,
  entries: EntryLike[],
): PlannedMatch[] {
  const config = normalizeConfig(raw);
  const sorted = [...entries].sort((a, b) => a.seed - b.seed);
  if (config.format === "manual") return [];

  if (config.format === "mata") {
    return planKnockout(
      sorted.map((e) => ({ entryId: e.id, source: null })),
      config.thirdPlace,
    );
  }

  const labels = [...new Set(sorted.map((e) => e.groupLabel ?? "A"))].sort();
  const idsOf = (label: string) =>
    sorted.filter((e) => (e.groupLabel ?? "A") === label).map((e) => e.id);
  const out: PlannedMatch[] = [];
  const slots = new Map<string, number>();
  // `label` é o grupo do jogo ou, em jogo entre grupos, o par (ex.: "AxB").
  const add = (label: string, round: number, home: number, away: number) => {
    const key = `${label}:${round}`;
    const slot = slots.get(key) ?? 0;
    slots.set(key, slot + 1);
    out.push({
      stage: "grupo",
      round,
      slot,
      groupLabel: label,
      homeEntryId: home,
      awayEntryId: away,
      homeSource: null,
      awaySource: null,
    });
  };

  if (config.pairing !== "cruzado") {
    for (const label of labels) {
      for (const g of roundRobin(idsOf(label), config.legs))
        add(label, g.round, g.home, g.away);
    }
  }
  if (config.pairing !== "interno") {
    // No misto, os jogos entre grupos vêm depois das rodadas internas.
    const offset = out.reduce((max, m) => Math.max(max, m.round), 0);
    for (let k = 0; k + 1 < labels.length; k += 2) {
      const [a, b] = [labels[k], labels[k + 1]];
      for (const g of crossGroup(idsOf(a), idsOf(b), config.legs, config.crossGames))
        add(`${a}x${b}`, g.round + offset, g.home, g.away);
    }
  }
  if (config.qualifiers >= 2) {
    const playoffs = config.playoffs ?? 0;
    // Jogos da repescagem: o organizador escolhe quem joga cada um.
    for (let i = 0; i < playoffs; i++) {
      out.push({
        stage: "repescagem",
        round: 1,
        slot: i,
        groupLabel: null,
        homeEntryId: null,
        awayEntryId: null,
        homeSource: null,
        awaySource: null,
      });
    }
    // Os diretos são os cabeças de chave; os vencedores da repescagem ficam
    // com as últimas vagas (enfrentam os melhores colocados).
    const sources = [
      ...groupSeedSources(directSpots(config), labels),
      ...Array.from({ length: playoffs }, (_, i) => `P:${i}`),
    ];
    out.push(
      ...planKnockout(
        sources.map((source) => ({ entryId: null, source })),
        config.thirdPlace,
      ),
    );
  }
  return out;
}

/**
 * Jogos de quem entra com a fase de grupos (ou os pontos corridos) em
 * andamento: enfrenta os mesmos adversários que os colegas de grupo enfrentam
 * (o próprio grupo e, nos formatos cruzado e misto, o grupo do par), no mesmo
 * número de turnos. Cada jogo vai para a primeira rodada do turno em que o
 * adversário está de folga; sem rodada livre, abre uma rodada nova no fim.
 * Os jogos existentes não mudam.
 */
export function planLateEntry(
  raw: FormatConfig,
  entries: EntryLike[],
  existing: Pick<MatchLike, "stage" | "round" | "slot" | "groupLabel" | "homeEntryId" | "awayEntryId">[],
  newId: number,
  groupLabel: string,
): PlannedMatch[] {
  const config = normalizeConfig(raw);
  if (config.format !== "grupos" && config.format !== "liga") return [];
  const group = existing.filter((m) => m.stage === "grupo");
  const membersOf = (label: string) =>
    entries
      .filter((e) => e.id !== newId && (e.groupLabel ?? "A") === label)
      .sort((a, b) => a.seed - b.seed)
      .map((e) => e.id);

  // Quem enfrenta quem: [rótulo do jogo, adversários].
  const plans: [string, number[]][] = [];
  if (config.format === "liga") plans.push(["A", membersOf("A")]);
  else {
    if (config.pairing !== "cruzado") plans.push([groupLabel, membersOf(groupLabel)]);
    if (config.pairing !== "interno") {
      const labels = GROUP_LABELS.slice(0, config.groupsCount);
      const i = labels.indexOf(groupLabel);
      const mate = labels[i % 2 === 0 ? i + 1 : i - 1];
      if (mate) {
        const [a, b] = i % 2 === 0 ? [groupLabel, mate] : [mate, groupLabel];
        plans.push([`${a}x${b}`, membersOf(mate)]);
      }
    }
  }

  const busy = new Map<number, Set<number>>();
  const isBusy = (round: number, id: number) => busy.get(round)?.has(id) ?? false;
  const mark = (round: number, ...ids: number[]) => {
    const set = busy.get(round) ?? new Set<number>();
    ids.forEach((id) => set.add(id));
    busy.set(round, set);
  };
  for (const m of group)
    mark(m.round, ...[m.homeEntryId, m.awayEntryId].filter((id): id is number => id != null));
  let lastRound = group.reduce((max, m) => Math.max(max, m.round), 0);
  const slots = new Map<string, number>();
  for (const m of group) {
    const key = `${m.groupLabel}:${m.round}`;
    slots.set(key, Math.max(slots.get(key) ?? 0, m.slot + 1));
  }

  const out: PlannedMatch[] = [];
  for (const [label, opponents] of plans) {
    const rounds = [...new Set(group.filter((m) => m.groupLabel === label).map((m) => m.round))].sort(
      (a, b) => a - b,
    );
    // Com ida e volta, a primeira metade das rodadas é a ida.
    const half = Math.ceil(rounds.length / 2);
    const legRounds = config.legs === 2 ? [rounds.slice(0, half), rounds.slice(half)] : [rounds];
    for (let leg = 0; leg < config.legs; leg++) {
      opponents.forEach((opp, i) => {
        let round = (legRounds[leg] ?? []).find((r) => !isBusy(r, opp) && !isBusy(r, newId));
        if (round == null) round = ++lastRound;
        mark(round, opp, newId);
        const key = `${label}:${round}`;
        const slot = slots.get(key) ?? 0;
        slots.set(key, slot + 1);
        const newHome = (i + leg) % 2 === 0;
        out.push({
          stage: "grupo",
          round,
          slot,
          groupLabel: label,
          homeEntryId: newHome ? newId : opp,
          awayEntryId: newHome ? opp : newId,
          homeSource: null,
          awaySource: null,
        });
      });
    }
  }
  return out;
}

/** Quantidade de jogos que a configuração gera (para a prévia no formulário). */
/** Participantes fictícios, só para simular a tabela nas prévias. */
function sampleEntries(config: FormatConfig, n: number): EntryLike[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    seed: i,
    groupLabel:
      config.format === "grupos"
        ? GROUP_LABELS[i % config.groupsCount]
        : config.format === "liga"
          ? "A"
          : null,
  }));
}

export function countMatches(raw: FormatConfig, n: number) {
  const config = normalizeConfig(raw);
  if (validateConfig(config, n) || config.format === "manual")
    return { group: 0, knockout: 0 };
  const planned = planMatches(config, sampleEntries(config, n));
  const group = planned.filter((m) => m.stage === "grupo").length;
  return { group, knockout: planned.length - group };
}

/** Quantos jogos cada participante faz antes do mata-mata (menor e maior número). */
export function groupGamesPerEntry(raw: FormatConfig, n: number) {
  const config = normalizeConfig(raw);
  if (validateConfig(config, n)) return null;
  const count = new Map<number, number>();
  for (const m of planMatches(config, sampleEntries(config, n))) {
    if (m.stage !== "grupo") continue;
    for (const id of [m.homeEntryId, m.awayEntryId]) {
      if (id != null) count.set(id, (count.get(id) ?? 0) + 1);
    }
  }
  if (count.size === 0) return null;
  const values = [...count.values()];
  return { min: Math.min(...values), max: Math.max(...values) };
}

// ---------------------------------------------------------------------------
// Classificação

export interface StandingRow {
  entryId: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
}

export function hasScore(m: MatchLike) {
  return m.homeScore != null && m.awayScore != null;
}

function tally(ids: number[], matches: MatchLike[]) {
  const rows = new Map<number, StandingRow>(
    ids.map((id) => [
      id,
      {
        entryId: id,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        gf: 0,
        ga: 0,
        gd: 0,
        points: 0,
      },
    ]),
  );
  for (const m of matches) {
    if (!hasScore(m) || m.homeEntryId == null || m.awayEntryId == null)
      continue;
    // Cada lado é contado por conta própria: em jogo entre grupos o adversário
    // não está nesta tabela, mas o resultado vale do mesmo jeito.
    const sides = [
      { row: rows.get(m.homeEntryId), gf: m.homeScore!, ga: m.awayScore! },
      { row: rows.get(m.awayEntryId), gf: m.awayScore!, ga: m.homeScore! },
    ];
    for (const { row, gf, ga } of sides) {
      if (!row) continue;
      row.played++;
      row.gf += gf;
      row.ga += ga;
      if (gf > ga) {
        row.wins++;
        row.points += 3;
      } else if (gf < ga) {
        row.losses++;
      } else {
        row.draws++;
        row.points++;
      }
    }
  }
  for (const r of rows.values()) r.gd = r.gf - r.ga;
  return rows;
}

const basicOrder = (a: StandingRow, b: StandingRow) =>
  b.points - a.points || b.wins - a.wins || b.gd - a.gd || b.gf - a.gf;

/** Quem saiu durante a fase de grupos: fica no fim da tabela e sem vaga. */
function leftInGroups(entries: EntryLike[]) {
  return new Set(entries.filter((e) => e.withdrawnStage === "grupo").map((e) => e.id));
}

/**
 * Classificação de um grupo. Critérios: pontos, vitórias, saldo, gols pró,
 * confronto direto e, por último, a ordem do sorteio. Quem saiu durante a fase
 * de grupos fica no fim, para a vaga passar ao próximo.
 */
export function computeStandings(
  entries: EntryLike[],
  matches: MatchLike[],
): StandingRow[] {
  const ids = entries.map((e) => e.id);
  const seedOf = new Map(entries.map((e) => [e.id, e.seed]));
  const rows = [...tally(ids, matches).values()].sort(basicOrder);

  const out: StandingRow[] = [];
  for (let i = 0; i < rows.length; ) {
    let j = i + 1;
    while (j < rows.length && basicOrder(rows[i], rows[j]) === 0) j++;
    const tied = rows.slice(i, j);
    if (tied.length > 1) {
      const tiedIds = tied.map((r) => r.entryId);
      const mini = tally(
        tiedIds,
        matches.filter(
          (m) =>
            m.homeEntryId != null &&
            m.awayEntryId != null &&
            tiedIds.includes(m.homeEntryId) &&
            tiedIds.includes(m.awayEntryId),
        ),
      );
      tied.sort((a, b) => {
        const ma = mini.get(a.entryId)!;
        const mb = mini.get(b.entryId)!;
        return (
          mb.points - ma.points ||
          mb.gd - ma.gd ||
          mb.gf - ma.gf ||
          (seedOf.get(a.entryId) ?? 0) - (seedOf.get(b.entryId) ?? 0)
        );
      });
    }
    out.push(...tied);
    i = j;
  }
  const left = leftInGroups(entries);
  return [
    ...out.filter((r) => !left.has(r.entryId)),
    ...out.filter((r) => left.has(r.entryId)),
  ];
}

export function groupLabelsOf(entries: EntryLike[]) {
  return [
    ...new Set(entries.map((e) => e.groupLabel).filter((l) => l != null)),
  ].sort() as string[];
}

export function standingsByGroup(entries: EntryLike[], matches: MatchLike[]) {
  const groupMatches = matches.filter((m) => m.stage === "grupo");
  return groupLabelsOf(entries).map((label) => ({
    label,
    rows: computeStandings(
      entries.filter((e) => e.groupLabel === label),
      groupMatches,
    ),
  }));
}

/**
 * Classificação geral: os jogadores de todos os grupos numa tabela só, com os
 * mesmos critérios. Conta só a fase de grupos; o mata-mata não soma pontos.
 */
export function overallStandings(entries: EntryLike[], matches: MatchLike[]) {
  return computeStandings(
    entries,
    matches.filter((m) => m.stage === "grupo"),
  );
}

type Leaver = Pick<EntryLike, "id" | "withdrawnStage"> & { replacedBy: number | null };

/** Quem entrou na vaga de quem: id do substituto -> quem saiu. */
export function vacancies<E extends Leaver>(entries: E[]): Map<number, E> {
  return new Map(
    entries.flatMap((e) =>
      e.withdrawnStage && e.replacedBy != null ? [[e.replacedBy, e] as const] : [],
    ),
  );
}

/**
 * Quem avança em cada grupo: os `qualifying` primeiros, e no lugar de quem
 * desistiu já classificado, quem ficou com a vaga.
 */
export function advancingEntries(
  tables: { rows: { entryId: number }[] }[],
  entries: Leaver[],
  qualifying: number,
): Set<number> {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const out = new Set<number>();
  for (const { rows } of tables)
    for (const { entryId } of rows.slice(0, qualifying)) {
      if (byId.get(entryId)?.withdrawnStage === "grupo") continue;
      let id = entryId;
      // O substituto também pode ter saído e passado a vaga adiante.
      for (let hops = 0; hops < entries.length; hops++) id = byId.get(id)?.replacedBy ?? id;
      out.add(id);
    }
  return out;
}

export function groupStageComplete(matches: MatchLike[]) {
  return matches.filter((m) => m.stage === "grupo").every(hasScore);
}

/** Quem ocupa cada vaga vinda dos grupos (G:A:1, B:3:1...). Null se a fase não acabou. */
export function resolveGroupSeeds(
  entries: EntryLike[],
  matches: MatchLike[],
): Map<string, number> | null {
  const groupMatches = matches.filter((m) => m.stage === "grupo");
  if (groupMatches.length === 0 || !groupMatches.every(hasScore)) return null;

  const tables = standingsByGroup(entries, matches);
  const left = leftInGroups(entries);
  const map = new Map<string, number>();
  const maxSize = Math.max(...tables.map((t) => t.rows.length));
  for (const t of tables) {
    t.rows.forEach((row, i) => map.set(`G:${t.label}:${i + 1}`, row.entryId));
  }
  // Melhores colocados de cada posição, comparando por jogo disputado, já que
  // os grupos podem ter tamanhos diferentes.
  for (let pos = 1; pos <= maxSize; pos++) {
    const candidates = tables
      .filter((t) => t.rows[pos - 1])
      .map((t) => ({ label: t.label, row: t.rows[pos - 1] }));
    const per = (v: number, r: StandingRow) => (r.played ? v / r.played : 0);
    candidates.sort(
      (a, b) =>
        Number(left.has(a.row.entryId)) - Number(left.has(b.row.entryId)) ||
        per(b.row.points, b.row) - per(a.row.points, a.row) ||
        per(b.row.gd, b.row) - per(a.row.gd, a.row) ||
        per(b.row.gf, b.row) - per(a.row.gf, a.row) ||
        a.label.localeCompare(b.label),
    );
    candidates.forEach((c, i) => map.set(`B:${pos}:${i + 1}`, c.row.entryId));
  }
  return map;
}

// ---------------------------------------------------------------------------
// Mata-mata

/** Um jogo de mata-mata está decidido quando há placar e, em caso de empate, pênaltis. */
export function matchWinner(m: MatchLike): number | null {
  if (!hasScore(m) || m.homeEntryId == null || m.awayEntryId == null)
    return null;
  if (m.homeScore! > m.awayScore!) return m.homeEntryId;
  if (m.homeScore! < m.awayScore!) return m.awayEntryId;
  if (m.homePens == null || m.awayPens == null || m.homePens === m.awayPens)
    return null;
  return m.homePens > m.awayPens ? m.homeEntryId : m.awayEntryId;
}

export function matchLoser(m: MatchLike): number | null {
  const winner = matchWinner(m);
  if (winner == null) return null;
  return winner === m.homeEntryId ? m.awayEntryId : m.homeEntryId;
}

/** Placar de uma vitória por W.O. */
export const WALKOVER_GOALS = 1;

/**
 * Placar do W.O. quando alguém do jogo saiu da competição, ou null se os dois
 * continuam. Se os dois saíram, ninguém pontua no grupo; no mata-mata passa o
 * mandante, só para a chave andar (o próximo adversário vence por W.O.).
 */
function walkoverScore(m: MatchLike, gone: Set<number>) {
  if (m.homeEntryId == null || m.awayEntryId == null) return null;
  const home = gone.has(m.homeEntryId);
  const away = gone.has(m.awayEntryId);
  if (!home && !away) return null;
  if (home && away)
    return { homeScore: m.stage === "grupo" ? 0 : WALKOVER_GOALS, awayScore: 0 };
  return {
    homeScore: home ? 0 : WALKOVER_GOALS,
    awayScore: home ? WALKOVER_GOALS : 0,
  };
}

/**
 * Aplica (ou desfaz) o W.O. num jogo, já com os participantes certos. Placar
 * de jogo disputado nunca muda. Devolve true se mexeu no jogo.
 */
function updateWalkover(m: MatchLike, gone: Set<number>): boolean {
  if (hasScore(m) && !m.walkover) return false;
  const score = walkoverScore(m, gone);
  if (!score) {
    if (!m.walkover) return false;
    m.homeScore = m.awayScore = m.homePens = m.awayPens = null;
    m.walkover = false;
    return true;
  }
  if (m.walkover && hasScore(m)) {
    // Quem avançou por W.O. e saiu depois não devolve a vitória.
    const both = gone.has(m.homeEntryId!) && gone.has(m.awayEntryId!);
    if (both || (m.homeScore === score.homeScore && m.awayScore === score.awayScore))
      return false;
  }
  Object.assign(m, score, { homePens: null, awayPens: null, walkover: true });
  return true;
}

export interface KnockoutChange {
  id: number;
  homeEntryId: number | null;
  awayEntryId: number | null;
  /** O confronto mudou e o placar antigo deixou de valer. */
  clearScore: boolean;
  /** Vitória por W.O. a gravar (alguém do jogo saiu da competição). */
  walkover?: { homeScore: number; awayScore: number };
}

/**
 * Preenche as vagas do mata-mata conforme os resultados e dá W.O. nos jogos de
 * quem saiu da competição. Devolve o que mudou (inclusive jogos dos grupos com
 * W.O.) e a lista de jogos já atualizada.
 */
export function resolveKnockout(entries: EntryLike[], matches: MatchLike[]) {
  const work = matches.map((m) => ({ ...m }));
  const gone = new Set(entries.filter((e) => e.withdrawnStage).map((e) => e.id));
  const changes: KnockoutChange[] = [];
  const record = (m: MatchLike, cleared: boolean) =>
    changes.push({
      id: m.id,
      homeEntryId: m.homeEntryId,
      awayEntryId: m.awayEntryId,
      clearScore: cleared,
      ...(m.walkover
        ? { walkover: { homeScore: m.homeScore!, awayScore: m.awayScore! } }
        : {}),
    });
  // Antes da classificação: o W.O. conta pontos e pode encerrar a fase.
  for (const m of work)
    if (m.stage === "grupo" && updateWalkover(m, gone)) record(m, !m.walkover);
  const seeds = resolveGroupSeeds(entries, work);
  const knockout = work
    .filter((m) => m.stage !== "grupo")
    .sort((a, b) => {
      const order = (m: MatchLike) =>
        m.stage === "repescagem" ? 0 : m.stage === "mata" ? 1 : 2;
      return (
        (a.stage === "repescagem" ? 0 : a.round) -
          (b.stage === "repescagem" ? 0 : b.round) ||
        order(a) - order(b) ||
        a.slot - b.slot
      );
    });
  const find = (round: number, slot: number) =>
    work.find((m) => m.stage === "mata" && m.round === round && m.slot === slot);

  const resolve = (source: string): number | null => {
    const [kind, a, b] = source.split(":");
    if (kind === "G" || kind === "B") return seeds?.get(source) ?? null;
    if (kind === "P") {
      const playoff = work.find(
        (m) => m.stage === "repescagem" && m.slot === Number(a),
      );
      return playoff ? matchWinner(playoff) : null;
    }
    const ref = find(Number(a), Number(b));
    if (!ref) return null;
    return kind === "W" ? matchWinner(ref) : matchLoser(ref);
  };

  for (const m of knockout) {
    const home = m.homeSource ? resolve(m.homeSource) : m.homeEntryId;
    const away = m.awaySource ? resolve(m.awaySource) : m.awayEntryId;
    const moved = home !== m.homeEntryId || away !== m.awayEntryId;
    let clearScore = false;
    if (moved) {
      clearScore = hasScore(m);
      m.homeEntryId = home;
      m.awayEntryId = away;
      if (clearScore) {
        m.homeScore = m.awayScore = m.homePens = m.awayPens = null;
        m.walkover = false;
      }
    }
    const walkover = updateWalkover(m, gone);
    if (moved || walkover) record(m, clearScore || (walkover && !m.walkover));
  }
  return { changes, matches: work };
}

export interface WithdrawalPlan {
  /** Por que não dá para registrar a saída, ou null. */
  problem: string | null;
  /** Em que fase ele sai (ver entries.withdrawnStage). */
  stage: "grupo" | "mata";
  /** Jogos dele que faltam e viram W.O. */
  pending: number;
  /** Adversário no próximo jogo do mata-mata, se já estiver definido. */
  opponentId: number | null;
  /** Vaga que pode passar para outro (jogo ainda não disputado). */
  slot: { matchId: number; side: "home" | "away" } | null;
  /** Próximo da classificação, que entraria na vaga. */
  substituteId: number | null;
}

/**
 * O que acontece se um participante sair agora. Na fase de grupos, os jogos que
 * faltam viram W.O. e a vaga passa ao próximo sozinha. Já classificado e antes
 * do primeiro jogo do mata-mata, a vaga pode ir para o próximo da
 * classificação, sem mexer nos outros confrontos; senão, vale o W.O.
 */
export function withdrawalPlan(
  entries: EntryLike[],
  matches: MatchLike[],
  entryId: number,
): WithdrawalPlan {
  const plays = (m: MatchLike, id: number) => m.homeEntryId === id || m.awayEntryId === id;
  const group = matches.filter((m) => m.stage === "grupo");
  const knockout = matches.filter((m) => m.stage !== "grupo");
  const stage = group.length > 0 && !groupStageComplete(matches) ? "grupo" : "mata";
  const open = matches.filter((m) => plays(m, entryId) && !hasScore(m));
  const next = knockout.find((m) => plays(m, entryId) && !hasScore(m));
  const opponentId = next
    ? next.homeEntryId === entryId
      ? next.awayEntryId
      : next.homeEntryId
    : null;
  const plan: WithdrawalPlan = {
    problem: null,
    stage,
    pending: open.length,
    opponentId,
    slot: null,
    substituteId: null,
  };

  const me = entries.find((e) => e.id === entryId);
  // Repescagem ainda sem os confrontos escolhidos: qualquer um pode jogar.
  const openPlayoff = knockout.some(
    (m) => m.stage === "repescagem" && (m.homeEntryId == null || m.awayEntryId == null),
  );
  if (!me) return { ...plan, problem: "Participante não encontrado." };
  if (me.withdrawnStage) return { ...plan, problem: "Ele já saiu da competição." };
  if (stage === "mata" && open.length === 0 && !openPlayoff)
    return { ...plan, problem: "Ele já foi eliminado e não tem mais jogos." };

  const seeds = stage === "mata" ? resolveGroupSeeds(entries, matches) : null;
  if (!seeds || !next || (next.stage === "mata" && next.round !== 1)) return plan;
  if (next.stage !== "mata" && next.stage !== "repescagem") return plan;
  const side = next.homeEntryId === entryId ? "home" : "away";
  const source = side === "home" ? next.homeSource : next.awaySource;
  // Vaga ganha na repescagem foi decidida em jogo: aí é W.O.
  if (source && !source.startsWith("G:") && !source.startsWith("B:")) return plan;

  // Na ordem: a mesma vaga de "melhores", o próprio grupo e os outros grupos.
  const tables = standingsByGroup(entries, matches);
  const best = (pos: number) =>
    tables.map((_, i) => seeds.get(`B:${pos}:${i + 1}`)).filter((id) => id != null);
  const order = [
    ...(source?.startsWith("B:") ? best(Number(source.split(":")[1])) : []),
    ...(tables.find((t) => t.label === me.groupLabel)?.rows ?? []).map((r) => r.entryId),
    ...Array.from({ length: Math.max(...tables.map((t) => t.rows.length)) }, (_, i) =>
      best(i + 1),
    ).flat(),
  ];
  const gone = new Set(entries.filter((e) => e.withdrawnStage).map((e) => e.id));
  const substituteId =
    order.find((id) => id !== entryId && !gone.has(id) && !knockout.some((m) => plays(m, id))) ??
    null;
  return { ...plan, slot: { matchId: next.id, side }, substituteId };
}

/** Quem sai e, se já classificado, se a vaga passa ao próximo (senão, W.O.). */
export interface WithdrawalPick {
  entryId: number;
  substitute?: boolean;
  /** Edição encerrada, saída na fase de grupos: quantos jogos ele não fez (padrão 1). */
  missed?: number;
}

export interface WithdrawalStep extends WithdrawalPlan {
  entryId: number;
  /** Quem fica com a vaga dele, ou null (W.O., ou fase de grupos). */
  replacedBy: number | null;
  /** Edição encerrada: jogos finais dos grupos que podem ter sido W.O., do último para trás. */
  missable: number[];
  /** Os que passam a valer como W.O. */
  missed: number[];
}

/**
 * O que acontece quando um ou mais participantes saem de uma vez. Todos saem na
 * mesma fase, ninguém herda a vaga de quem também está saindo, e o melhor
 * colocado na classificação passa a vaga primeiro. Com a edição encerrada
 * (`over`), só registra o que já aconteceu, sem mudar placar nem colocação: quem
 * se classificou e não jogou o mata-mata (ver pastWithdrawal), ou quem não fez
 * os últimos jogos dos grupos (ver pastWalkovers).
 */
export function planWithdrawals<E extends EntryLike & { replacedBy?: number | null }>(
  entries: E[],
  matches: MatchLike[],
  picks: WithdrawalPick[],
  over = false,
): {
  problem: string | null;
  steps: WithdrawalStep[];
  /** Quem vira campeão na hora, por W.O. na final. */
  championId: number | null;
} {
  const leaving = new Map(picks.map((p) => [p.entryId, p]));
  const place = new Map(
    standingsByGroup(entries, matches).flatMap((t) => t.rows.map((r, i) => [r.entryId, i])),
  );
  const order = [...leaving.keys()].sort((a, b) => (place.get(a) ?? 0) - (place.get(b) ?? 0));
  const steps: WithdrawalStep[] = [];

  if (over) {
    let now = entries;
    let games = matches;
    // Do pior para o melhor colocado: o último a entrar na chave cobre o último a sair.
    for (const entryId of order.reverse()) {
      const past = pastWithdrawal(now, games, entryId);
      const missable = past ? [] : pastWalkovers(now, games, entryId);
      if (!past && missable.length === 0)
        return {
          problem:
            "Com a edição encerrada, só dá para registrar a saída de quem se classificou e não jogou o mata-mata, ou de quem perdeu os últimos jogos dos grupos por 1 a 0 (W.O.).",
          steps,
          championId: null,
        };
      const stage = past ? "mata" : "grupo";
      const replacedBy = past?.replacedBy ?? null;
      const missed = missable.slice(0, Math.max(1, leaving.get(entryId)!.missed ?? 1));
      now = now.map((e) => (e.id === entryId ? { ...e, withdrawnStage: stage, replacedBy } : e));
      games = games.map((m) => (missed.includes(m.id) ? { ...m, walkover: true } : m));
      steps.push({
        entryId,
        problem: null,
        stage,
        pending: missed.length,
        opponentId: null,
        slot: null,
        substituteId: replacedBy,
        replacedBy,
        missable,
        missed,
      });
    }
    return { problem: null, steps: steps.reverse(), championId: null };
  }

  const mark = (keep?: number) =>
    entries.map((e) =>
      leaving.has(e.id) && e.id !== keep && !e.withdrawnStage
        ? { ...e, withdrawnStage: groupStageComplete(matches) ? "mata" : "grupo" }
        : e,
    );
  const work = matches.map((m) => ({ ...m }));
  for (const entryId of order) {
    const plan = withdrawalPlan(mark(entryId), work, entryId);
    if (plan.problem) return { problem: plan.problem, steps, championId: null };
    const { slot, substituteId } = plan;
    const swap = leaving.get(entryId)!.substitute && slot != null && substituteId != null;
    if (swap) {
      const m = work.find((x) => x.id === slot.matchId)!;
      if (slot.side === "home") Object.assign(m, { homeEntryId: substituteId, homeSource: null });
      else Object.assign(m, { awayEntryId: substituteId, awaySource: null });
    }
    steps.push({
      entryId,
      ...plan,
      replacedBy: swap ? substituteId : null,
      missable: [],
      missed: [],
    });
  }
  // O adversário de quem fica no W.O. pode ter mudado com a vaga de outro.
  for (const step of steps) {
    const m = work.find(
      (x) =>
        x.stage !== "grupo" &&
        !hasScore(x) &&
        (x.homeEntryId === step.entryId || x.awayEntryId === step.entryId),
    );
    if (m) step.opponentId = m.homeEntryId === step.entryId ? m.awayEntryId : m.homeEntryId;
  }

  const after = mark();
  const gone = new Set(after.filter((e) => e.withdrawnStage).map((e) => e.id));
  const end = resolveKnockout(after, work).matches;
  const final = end.find((m) => m.stage === "mata" && m.round === knockoutRounds(end));
  const champion = final ? matchWinner(final) : null;
  if (gone.size === entries.length || (champion != null && gone.has(champion)))
    return {
      problem: "Assim a copinha fica sem campeão. Alguém na briga pelo título precisa continuar.",
      steps,
      championId: null,
    };
  return { problem: null, steps, championId: champion };
}

/**
 * Uma vaga do mata-mata pode ser escolhida à mão quando vem direto de um
 * participante ou da classificação dos grupos. As que vêm do vencedor de outro
 * jogo (W:) também podem, até a semifinal; a final e o 3º lugar seguem sempre
 * o resultado das semifinais (W: da final e L:).
 */
export function isEditableSlot(
  source: string | null,
  round?: number,
  totalRounds?: number,
) {
  if (source == null || source.startsWith("G:") || source.startsWith("B:"))
    return true;
  return (
    source.startsWith("W:") &&
    round != null &&
    totalRounds != null &&
    round < totalRounds
  );
}

export function knockoutRounds(matches: { stage: string; round: number }[]) {
  return matches
    .filter((m) => m.stage === "mata")
    .reduce((max, m) => Math.max(max, m.round), 0);
}

interface Orderable {
  id: number;
  stage: string;
  round: number;
  slot: number;
  groupLabel: string | null;
}

/**
 * Jogos na ordem em que acontecem, com o número (Jogo 01, 02...) e a fase de
 * cada um: as rodadas (um jogo de cada grupo por vez: A, B, A, B...) e depois
 * o mata-mata (repescagem, fases, 3º lugar e a final).
 */
export function playOrder<M extends Orderable>(format: string, matches: M[]) {
  const totalRounds = knockoutRounds(matches);
  const group = matches.filter((m) => m.stage === "grupo");
  const groups = new Set(group.map((m) => m.groupLabel)).size;
  const rounds = [...new Set(group.map((m) => m.round))].sort((a, b) => a - b);
  const bySlot = (list: M[]) => [...list].sort((a, b) => a.slot - b.slot);

  const out: { match: M; number: number; label: string }[] = [];
  const push = (list: M[], label: (m: M) => string) => {
    for (const m of list) out.push({ match: m, number: out.length + 1, label: label(m) });
  };
  for (const round of rounds)
    push(
      group
        .filter((m) => m.round === round)
        .sort(
          (a, b) =>
            a.slot - b.slot ||
            (a.groupLabel ?? "").localeCompare(b.groupLabel ?? ""),
        ),
      (m) =>
        format === "liga" || !m.groupLabel || groups <= 1
          ? `Rodada ${m.round}`
          : `Grupo ${m.groupLabel}`,
    );
  push(bySlot(matches.filter((m) => m.stage === "repescagem")), () => "Repescagem");
  for (let r = 1; r <= totalRounds; r++) {
    if (r === totalRounds)
      push(
        bySlot(matches.filter((m) => m.stage === "terceiro")),
        () => "Disputa de 3º lugar",
      );
    push(
      bySlot(matches.filter((m) => m.stage === "mata" && m.round === r)),
      () => roundLabel(r, totalRounds),
    );
  }
  return out;
}

/**
 * Até onde chegou cada um que já teve o destino decidido no mata-mata (quem
 * perdeu, quem jogou o 3º lugar e os finalistas). Quem ainda joga não aparece.
 */
function knockoutExits(matches: MatchLike[]): Map<number, ResultCode> {
  const exits = new Map<number, ResultCode>();
  const totalRounds = knockoutRounds(matches);
  const byRoundSize: Record<number, ResultCode> = {
    2: "vice",
    4: "semifinal",
    8: "quartas",
    16: "oitavas",
  };
  for (const m of matches) {
    const loser = matchLoser(m);
    if (m.stage !== "mata" || loser == null) continue;
    exits.set(loser, byRoundSize[2 ** (totalRounds - m.round + 1)] ?? "eliminado");
    if (m.round === totalRounds) exits.set(matchWinner(m)!, "campeao");
  }
  const third = matches.find((m) => m.stage === "terceiro");
  if (third && matchWinner(third) != null) {
    exits.set(matchWinner(third)!, "terceiro");
    exits.set(matchLoser(third)!, "quarto");
  }
  return exits;
}

/** Colocações finais. `finished` só é verdadeiro quando o campeão está definido. */
export function computeResults(
  raw: FormatConfig,
  entries: EntryLike[],
  matches: MatchLike[],
): { finished: boolean; results: Map<number, ResultCode> } {
  const config = normalizeConfig(raw);
  const results = new Map<number, ResultCode>();
  const pending = { finished: false, results };
  if (config.format === "manual" || matches.length === 0) return pending;

  const totalRounds = knockoutRounds(matches);
  if (totalRounds === 0) {
    // Pontos corridos sem final: vale a classificação.
    if (!groupStageComplete(matches)) return pending;
    const table = computeStandings(entries, matches);
    const podium: ResultCode[] = ["campeao", "vice", "terceiro"];
    const left = leftInGroups(entries);
    table.forEach((row, i) =>
      results.set(row.entryId, left.has(row.entryId) ? "liga" : (podium[i] ?? "liga")),
    );
    return { finished: true, results };
  }

  const final = matches.find(
    (m) => m.stage === "mata" && m.round === totalRounds,
  );
  const third = matches.find((m) => m.stage === "terceiro");
  if (!final || matchWinner(final) == null) return pending;
  if (third && matchWinner(third) == null) return pending;

  const base: ResultCode =
    config.format === "liga"
      ? "liga"
      : config.format === "grupos"
        ? "grupos"
        : "eliminado";
  for (const e of entries) results.set(e.id, base);

  for (const [id, code] of knockoutExits(matches)) results.set(id, code);
  return { finished: true, results };
}

/**
 * Marcar (ou desmarcar) a saída de alguém mexeria em algum jogo? Compara o que
 * a chave faria com a marca de hoje e com a nova.
 */
export function withdrawalIsJustAMark(
  entries: EntryLike[],
  matches: MatchLike[],
  entryId: number,
  withdrawnStage: "mata" | null,
): boolean {
  const changes = (list: EntryLike[]) => JSON.stringify(resolveKnockout(list, matches).changes);
  return (
    changes(entries) ===
    changes(entries.map((e) => (e.id === entryId ? { ...e, withdrawnStage } : e)))
  );
}

/**
 * Saída registrada depois de a edição acabar: alguém se classificou, desistiu
 * antes do primeiro jogo do mata-mata e outro do mesmo grupo, que tinha
 * terminado atrás dele, jogou. Devolve quem entrou, ou null se não foi o caso.
 */
export function pastWithdrawal(
  entries: (EntryLike & { replacedBy?: number | null })[],
  matches: MatchLike[],
  entryId: number,
): { replacedBy: number } | null {
  const me = entries.find((e) => e.id === entryId);
  if (!me || me.withdrawnStage || !matches.some((m) => m.stage === "grupo")) return null;
  if (!groupStageComplete(matches)) return null;
  const knockout = matches.filter((m) => m.stage !== "grupo");
  const plays = (id: number) => knockout.some((m) => m.homeEntryId === id || m.awayEntryId === id);
  if (plays(entryId)) return null;
  const rows =
    standingsByGroup(entries, matches).find((t) => t.label === me.groupLabel)?.rows ?? [];
  const taken = new Set(entries.map((e) => e.replacedBy).filter((id) => id != null));
  // O último da classificação a entrar é quem ficaria de fora sem a desistência.
  const replacedBy = rows
    .slice(rows.findIndex((r) => r.entryId === entryId) + 1)
    .map((r) => r.entryId)
    .filter((id) => plays(id) && !taken.has(id))
    .at(-1);
  if (replacedBy == null || !withdrawalIsJustAMark(entries, matches, entryId, "mata")) return null;
  return { replacedBy };
}

/**
 * Saída na fase de grupos registrada depois de a edição acabar: os jogos que
 * ele não fez entraram na tabela como derrota por 1 a 0, o placar do W.O.
 * Devolve esses jogos, do último para trás, ou nada se ele jogou o mata-mata ou
 * se marcar a saída mudaria a chave ou o pódio.
 */
export function pastWalkovers(
  entries: EntryLike[],
  matches: MatchLike[],
  entryId: number,
): number[] {
  const me = entries.find((e) => e.id === entryId);
  if (!me || me.withdrawnStage || !groupStageComplete(matches)) return [];
  const mine = playOrder("grupos", matches)
    .map((p) => p.match)
    .filter((m) => m.homeEntryId === entryId || m.awayEntryId === entryId)
    .reverse();
  if (mine.length === 0 || mine[0].stage !== "grupo") return [];
  const lostByWalkover = (m: MatchLike) => {
    const [own, rival] =
      m.homeEntryId === entryId ? [m.homeScore, m.awayScore] : [m.awayScore, m.homeScore];
    return !m.walkover && !m.startedAt && own === 0 && rival === WALKOVER_GOALS;
  };
  const played = mine.findIndex((m) => !lostByWalkover(m));
  const missed = (played < 0 ? mine : mine.slice(0, played)).map((m) => m.id);

  const marked = entries.map((e) => (e.id === entryId ? { ...e, withdrawnStage: "grupo" } : e));
  const flagged = matches.map((m) => (missed.includes(m.id) ? { ...m, walkover: true } : m));
  const outcome = (list: EntryLike[], games: MatchLike[]) =>
    JSON.stringify([
      resolveKnockout(list, games).changes,
      // Campeão por pontos: o pódio sai direto da classificação.
      knockoutRounds(games) === 0 ? computeStandings(list, games).slice(0, 3).map((r) => r.entryId) : [],
    ]);
  const onPodium =
    knockoutRounds(matches) === 0 &&
    computeStandings(entries, matches)
      .slice(0, 3)
      .some((r) => r.entryId === entryId);
  return !onPodium && outcome(entries, matches) === outcome(marked, flagged) ? missed : [];
}
