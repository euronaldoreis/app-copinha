import type { Metadata } from "next";
import Link from "next/link";
import { createPlayerAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PhotoField } from "@/components/PhotoField";
import { PlayersList } from "@/components/PlayersList";
import { SwordsIcon } from "@/components/icons";
import { Empty, PageTitle, Section } from "@/components/ui";
import { isAdmin } from "@/lib/auth";
import { getData } from "@/lib/data";
import { plural } from "@/lib/labels";
import { playerItems } from "@/lib/playerItems";

export const metadata: Metadata = { title: "Jogadores" };

export default async function PlayersPage() {
  const [data, admin] = await Promise.all([getData(), isAdmin()]);
  const players = playerItems(data);

  return (
    <>
      <PageTitle
        title="Jogadores"
        subtitle={
          players.length ? plural(players.length, "cadastrado", "cadastrados") : undefined
        }
      />

      {players.length > 1 && (
        <Link href="/confronto" className="btn mb-5 w-full">
          <SwordsIcon width={20} height={20} />
          Comparar dois jogadores
        </Link>
      )}

      {players.length === 0 ? (
        <Empty>
          Ninguém cadastrado ainda. Os jogadores também podem ser criados direto
          ao montar uma edição.
        </Empty>
      ) : (
        <PlayersList players={players} />
      )}

      {admin && (
        <Section title="Novo jogador">
          <ActionForm
            action={createPlayerAction}
            className="card flex flex-wrap items-end gap-3 p-5"
          >
            <label className="min-w-40 flex-1">
              <span className="label">Nome</span>
              <input name="name" className="field" required maxLength={40} />
            </label>
            <div className="w-full basis-full">
              <PhotoField currentUrl={null} />
            </div>
            <label className="min-w-40 flex-[2]">
              <span className="label">Ou um link de foto (opcional)</span>
              <input
                name="photoUrl"
                type="url"
                className="field"
                placeholder="https://..."
              />
            </label>
            <SubmitButton>Adicionar</SubmitButton>
          </ActionForm>
        </Section>
      )}
    </>
  );
}
