import Link from "next/link";
import { coinsText, formatCoins } from "@/lib/coins";
import { ChevronIcon } from "./icons";
import { Coin3D } from "./icons3d";

/** Preço ou ganho em lixocoins: a moeda e o número. */
export function Coins({
  amount,
  signed = false,
  size = 18,
}: {
  amount: number;
  /** Com o sinal: "+310" ou "−400". */
  signed?: boolean;
  size?: number;
}) {
  const sign = signed ? (amount < 0 ? "−" : "+") : amount < 0 ? "−" : "";
  return (
    <span className="coins num" aria-label={`${sign}${coinsText(Math.abs(amount))}`}>
      <Coin3D width={size} height={size} />
      <span aria-hidden="true">
        {sign}
        {formatCoins(Math.abs(amount))}
      </span>
    </span>
  );
}

/** Cabeçalho da loja: o toldo da barraca e, para quem tem link, o saldo. */
export function ShopHeader({ balance, coming }: { balance: number | null; coming: number }) {
  return (
    <header className="shop-head">
      <div className="shop-head-row">
        <div className="min-w-0">
          <h1 className="shop-logo">Loja do Lixão</h1>
          <p className="shop-head-sub">Tudo pago com lixocoins, nada com dinheiro</p>
        </div>
        {balance != null && (
          <p className="shop-wallet" aria-label={`Seu saldo: ${coinsText(balance)}`}>
            <Coin3D width={34} height={34} />
            <span aria-hidden="true">
              <b className="num">{formatCoins(balance)}</b>
              {Math.abs(balance) === 1 ? "lixocoin" : "lixocoins"}
            </span>
          </p>
        )}
      </div>
      {coming > 0 && (
        <p className="shop-coming">
          <Coins amount={coming} signed size={16} />
          <span>da copinha em andamento, quando ela acabar</span>
        </p>
      )}
    </header>
  );
}

/** Faixa que leva para a loja, no Início. */
export function ShopBanner({ balance, text }: { balance: number | null; text: string }) {
  return (
    <Link href="/loja" className="shop-banner anim-pop">
      <span className="min-w-0 flex-1">
        <span className="shop-logo">Loja do Lixão</span>
        <span className="shop-banner-text">{text}</span>
      </span>
      {balance != null && (
        <span className="shop-banner-coins">
          <Coins amount={balance} size={22} />
        </span>
      )}
      <ChevronIcon width={22} height={22} className="shrink-0" />
    </Link>
  );
}
