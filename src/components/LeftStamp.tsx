/**
 * Carimbo de quem saiu da competição, no estilo do "Banido" da escolha dos
 * times. Fica por cima do elemento pai (que precisa de `relative`); o que
 * estiver atrás leva a classe `left-faded`.
 */
export function LeftStamp({ className = "" }: { className?: string }) {
  return <span className={`left-stamp ${className}`}>Desistiu</span>;
}
