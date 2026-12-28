// Início, fim e duração das edições. Os instantes ficam no banco em ISO (UTC) e
// são mostrados e editados no horário da Copinha: Manaus, sem horário de verão.
import { todayISO } from "./labels";

const OFFSET_MS = -4 * 60 * 60 * 1000;

/** "2026-03-14T23:30:00.000Z" -> "2026-03-14T19:30", para o campo de data e hora. */
export function toLocalInput(iso: string | null): string {
  return iso ? new Date(Date.parse(iso) + OFFSET_MS).toISOString().slice(0, 16) : "";
}

/** O contrário: do campo de data e hora para ISO. Null se não for válido. */
export function fromLocalInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const ms = Date.parse(`${value.slice(0, 16)}:00Z`) - OFFSET_MS;
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** "19h30" */
export function formatTime(iso: string): string {
  return toLocalInput(iso).slice(11).replace(":", "h");
}

/** Dia (AAAA-MM-DD) em que o instante caiu. */
export function dayOf(iso: string): string {
  return todayISO(new Date(iso));
}

/** "45 min", "4h", "4h05", "1 dia e 3h". */
export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 60_000);
  if (total < 1) return "menos de 1 min";
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours < 24) return `${hours}h${minutes ? String(minutes).padStart(2, "0") : ""}`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return `${days} ${days === 1 ? "dia" : "dias"}${rest ? ` e ${rest}h` : ""}`;
}

export interface EditionTimes {
  start: string | null;
  /** Só depois de encerrada. */
  end: string | null;
  /** Duração em ms, quando há início e fim. */
  ms: number | null;
}

export function editionTimes(edition: {
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
}): EditionTimes {
  const start = edition.status === "inscricoes" ? null : edition.startedAt;
  // Reaberta para corrigir um placar: o fim antigo não vale até encerrar de novo.
  const end = edition.status === "encerrada" ? edition.finishedAt : null;
  return { start, end, ms: start && end ? Date.parse(end) - Date.parse(start) : null };
}
