import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordCard } from "@/components/RecordsBoard";
import { PageTitle } from "@/components/ui";
import { getRecordItems } from "@/lib/data";
import { RECORD_KINDS } from "@/lib/labels";

// Página de um recorde só: é o link que vai no "Exaltar/Zoar no grupo", com a
// prévia (opengraph-image) mostrando o cartão.

async function load(params: Promise<{ id: string }>) {
  const { id } = await params;
  return (await getRecordItems()).find((r) => r.id === id) ?? null;
}

export async function generateMetadata(props: PageProps<"/recordes/[id]">): Promise<Metadata> {
  const item = await load(props.params);
  if (!item) return { title: "Recordes" };
  const title = `${RECORD_KINDS[item.kind].label}: ${item.title}`;
  return {
    title,
    description: item.share,
    openGraph: { title, description: item.share },
  };
}

export default async function RecordPage(props: PageProps<"/recordes/[id]">) {
  const item = await load(props.params);
  if (!item) notFound();
  return (
    <>
      <PageTitle title="Recordes" subtitle={RECORD_KINDS[item.kind].page} />
      <div className="mx-auto max-w-xl">
        <RecordCard item={item} index={0} />
        <Link href="/ranking?aba=recordes" className="btn btn-quiet mt-6 w-full justify-center">
          Ver todos os recordes e vexames
        </Link>
      </div>
    </>
  );
}
