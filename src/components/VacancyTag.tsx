import { SwapIcon } from "./icons";

/**
 * Etiqueta de quem entrou no mata-mata na vaga de quem desistiu. Onde não cabe
 * tudo, ficam só as setas e o nome.
 */
export function VacancyTag({ name }: { name: string }) {
  return (
    <span className="vacancy-box">
      <span className="vacancy-tag" title={`Ficou com a vaga de ${name}`}>
        <SwapIcon width={12} height={12} strokeWidth={3} className="shrink-0" />
        <span className="truncate">
          <span className="vacancy-label">Vaga de </span>
          {name}
        </span>
      </span>
    </span>
  );
}
