import type { Metadata } from "next";
import Link from "next/link";
import { EditionCard } from "@/components/EditionCard";
import { PlusIcon } from "@/components/icons";
import { Empty, PageTitle } from "@/components/ui";
import { isAdmin } from "@/lib/auth";
import { getData } from "@/lib/data";
import { plural } from "@/lib/labels";
import { allEditionViews } from "@/lib/services";

export const metadata: Metadata = { title: "Edições" };

export default async function EditionsPage() {
  const [data, admin] = await Promise.all([getData(), isAdmin()]);
  const views = allEditionViews(data);

  return (
    <>
      <PageTitle
        title="Edições"
        subtitle={
          views.length
            ? `${plural(views.length, "Copinha", "Copinhas")} no histórico`
            : undefined
        }
      />

      {views.length === 0 ? (
        <Empty>
          Nenhuma edição registrada ainda.
          {admin
            ? " Use o botão + para criar a primeira."
            : " Quem organiza precisa entrar para criar a primeira."}
        </Empty>
      ) : (
        <div className="flex flex-col gap-3.5">
          {views.map((view, index) => (
            <EditionCard key={view.edition.id} view={view} index={index} />
          ))}
        </div>
      )}

      {admin && (
        <Link
          href="/edicoes/nova"
          aria-label="Nova edição"
          title="Nova edição"
          className="btn btn-primary fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-5 z-40 size-14 p-0 sm:right-[max(1.25rem,calc(50%-24rem+1.5rem))]"
        >
          <PlusIcon width={24} height={24} />
        </Link>
      )}
    </>
  );
}
