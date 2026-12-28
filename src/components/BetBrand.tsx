import Link from "next/link";
import { plural } from "@/lib/labels";
import { CanIcon, ChevronIcon } from "./icons";

function Logo() {
  return (
    <>
      LIXOS<b>BET</b>
    </>
  );
}

/** Cabeçalho da Lixos Bet, com o saldo de quem tem link de jogador. */
export function BetHeader({ balance }: { balance: number | null }) {
  return (
    <header className="bet-head">
      <div className="min-w-0">
        <h1 className="bet-logo" aria-label="Lixos Bet">
          <Logo />
        </h1>
        <p className="bet-head-sub">Só vale latinha, nunca dinheiro</p>
      </div>
      {balance != null && (
        <p className="bet-wallet" aria-label={`Seu saldo: ${plural(balance, "latinha", "latinhas")}`}>
          <CanIcon width={22} height={27} />
          <span aria-hidden="true">
            <b className="num">{balance}</b>
            {balance === 1 ? "latinha" : "latinhas"}
          </span>
        </p>
      )}
    </header>
  );
}

/** Faixa verde que leva para a Lixos Bet, no Início e na página da edição. */
export function BetBanner({
  editionId,
  text,
  balance = null,
}: {
  editionId: number;
  text: string;
  balance?: number | null;
}) {
  return (
    <Link href={`/lixos-bet?edicao=${editionId}`} className="bet-banner anim-pop">
      <span className="min-w-0 flex-1">
        <span className="bet-logo" aria-label="Lixos Bet">
          <Logo />
        </span>
        <span className="bet-banner-text">{text}</span>
      </span>
      {balance != null && (
        <span className="bet-banner-cans num" aria-label={plural(balance, "latinha", "latinhas")}>
          <CanIcon />
          {balance}
        </span>
      )}
      <ChevronIcon width={22} height={22} className="shrink-0" />
    </Link>
  );
}
