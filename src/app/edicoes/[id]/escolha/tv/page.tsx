import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TeamChoiceTv } from "@/components/TeamChoiceTv";
import { isAdmin } from "@/lib/auth";
import { loadChoice } from "../load";

export const metadata: Metadata = { title: "Escolha dos times · TV" };

/**
 * Escolha dos times para projetar na TV. Não precisa de login; se o aparelho
 * estiver com a sessão do admin, tem também o botão de sortear os grupos.
 */
export default async function TeamChoiceTvPage(
  props: PageProps<"/edicoes/[id]/escolha/tv">,
) {
  const { id } = await props.params;
  const [loaded, admin] = await Promise.all([loadChoice(id), isAdmin()]);
  if (!loaded) notFound();
  return (
    <TeamChoiceTv
      editionId={loaded.edition.id}
      editionName={loaded.edition.name}
      players={loaded.players}
      choices={loaded.choices}
      withGroups={loaded.edition.format === "grupos"}
      groups={loaded.groups}
      canDraw={admin && loaded.edition.status === "inscricoes"}
    />
  );
}
