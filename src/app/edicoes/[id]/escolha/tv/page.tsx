import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TeamChoiceTv } from "@/components/TeamChoiceTv";
import { loadChoice } from "../load";

export const metadata: Metadata = { title: "Escolha dos times · TV" };

/**
 * Escolha dos times para projetar na TV: só mostra, sem precisar de login. O
 * admin comanda tudo pelo celular.
 */
export default async function TeamChoiceTvPage(
  props: PageProps<"/edicoes/[id]/escolha/tv">,
) {
  const { id } = await props.params;
  const loaded = await loadChoice(id);
  if (!loaded) notFound();
  return (
    <TeamChoiceTv
      editionId={loaded.edition.id}
      editionName={loaded.edition.name}
      players={loaded.players}
      choices={loaded.choices}
      oneTeam={loaded.edition.oneTeam}
      withGroups={loaded.edition.format === "grupos"}
      groups={loaded.groups}
      remote={{ view: loaded.edition.tvView, seq: loaded.edition.tvSeq }}
    />
  );
}
