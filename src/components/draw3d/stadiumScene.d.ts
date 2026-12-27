import type { GroupDrawItem } from "@/lib/services";

export type DrawPhase = "name" | "group" | "show";

/** O que o placar mostra a cada instante do sorteio. */
export interface BoardState {
  placed: number;
  total: number;
  phase: DrawPhase;
  done: boolean;
  /** O sorteado da vez (na fase "name" ele ainda está na roleta). */
  name: string;
  team: string;
  letter: string;
  /** O sorteado da vez é o campeão da edição anterior. */
  champion: boolean;
  /** Cor do grupo que está no placar. */
  color: string;
  /** Fase "name": quanto dura a roleta, em segundos, e os nomes que passam (o último é o sorteado). */
  spin: number;
  reel: string[];
}

/** Etapas da festa do título, na ordem. */
export type PartyStage = "third" | "vice" | "drumroll" | "champion" | "party";

/** Um participante da cena: no sorteio vem de GroupDrawItem; na festa, com o lugar no pódio. */
export type SceneItem = GroupDrawItem & { place?: 1 | 2 | 3 };

export interface DrawSceneOptions {
  /** "draw" = sorteio dos grupos (padrão); "party" = festa do título no pódio. */
  mode?: "draw" | "party";
  /** Falso = espera start() (o toque libera o som no celular). Padrão: true. */
  autoStart?: boolean;
  /** Elemento que recebe o canvas (ocupa a tela inteira). */
  container: HTMLElement;
  /** Camada onde ficam as etiquetas com o nome dos jogadores. */
  tagsLayer: HTMLElement;
  items: SceneItem[];
  reducedMotion: boolean;
  /** Espaço ocupado pelo placar (em cima) e pelos botões (embaixo), em px. */
  insets: () => { top: number; bottom: number };
  /** Sorteio: o que o placar mostra. */
  onBoard?: (state: BoardState) => void;
  /** Sorteio: letra que está passando na roleta do grupo. */
  onLetter?: (letter: string, color: string) => void;
  /** Sorteio: a câmera vai cortar em 0,2 s (hora de cobrir a tela com a vinheta). */
  onCut?: () => void;
  /** Festa: etapa que começou. */
  onStage?: (stage: PartyStage) => void;
  /** Abertura (caminhão chegando) começou/terminou; `fading` = letreiro some antes do fim. */
  onIntro: (active: boolean, fading?: boolean) => void;
  /** Sorteio terminou / a festa começou. */
  onDone: () => void;
}

export interface DrawScene {
  /** Pula a abertura e o sorteio: todos aparecem no lugar. */
  skip: () => void;
  /** Recomeça do início: abertura e sorteio de novo. */
  replay: () => void;
  /** Começa a abertura (quando autoStart é falso). */
  start: () => void;
  dispose: () => void;
}

export function createDrawScene(options: DrawSceneOptions): DrawScene;
