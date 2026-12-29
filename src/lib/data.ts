import { cache } from "react";
import { getDb } from "@/db";
import { listGoals } from "./liveServices";
import { recordItems, timeRecordItems } from "./recordItems";
import { loadAll } from "./services";
import { computeRecords } from "./stats";
import { computeTimeRecords } from "./timeRecords";

/**
 * Todos os dados do banco, lidos uma vez por requisição. O volume é pequeno
 * (algumas dezenas de edições), então as telas calculam tudo a partir daqui.
 */
export const getData = cache(() => loadAll(getDb()));

/** O mural de recordes completo: lendas, recordes de tempo e vexames. */
export const getRecordItems = cache(async () => {
  const [data, goals] = await Promise.all([getData(), listGoals(getDb())]);
  const items = recordItems(computeRecords(data));
  const isVexame = (i: (typeof items)[number]) => i.kind === "vexame";
  return [
    ...items.filter((i) => !isVexame(i)),
    ...timeRecordItems(computeTimeRecords(data, goals)),
    ...items.filter(isVexame),
  ];
});
