import type { Metadata } from "next";
import { Changelog } from "@/components/Changelog";
import { PageTitle } from "@/components/ui";
import { LATEST, RELEASES } from "@/lib/changelog";

export const metadata: Metadata = {
  title: "Atualizações",
  description: "O que mudou em cada versão do app da Copinha dos Lixos.",
};

/** O que mudou em cada versão: novidades, correções e ajustes visuais. */
export default function UpdatesPage() {
  return (
    <>
      <PageTitle title="Atualizações" subtitle={`O app está na versão ${LATEST.version}`} />
      <Changelog releases={RELEASES} />
    </>
  );
}
