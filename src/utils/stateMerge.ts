import type { CloudState } from "../types";

const ITEM_COLLECTIONS = [
  "manualEntries", "bills", "notasFiscais", "franchises", "businesses", "employees", "products", "suppliers", "royaltyHistory",
] as const;
const MAP_SECTIONS = ["restauranteParams", "dreParams", "vtConfigs", "matrizFunds"] as const;

function timestampOf(value?: string): number {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

export function itemTimestamp(item: any): number {
  const parsed = timestampOf(item?.created || item?.createdAt || item?.updatedAt);
  if (parsed) return parsed;
  const fromId = String(item?.id || "").match(/(\d{13})/);
  return fromId ? Number(fromId[1]) : 0;
}

/**
 * Nunca descarta o que só existe no servidor. Um item ausente da cópia-base
 * volta se foi criado depois da última gravação dessa cópia (é novo, ainda não
 * espelhado). Itens mais antigos ausentes foram excluídos de propósito e ficam fora.
 */
export function keepNewServerItems(base: CloudState, server: CloudState | null): CloudState {
  if (!server) return base;
  const since = timestampOf(base.lastUpdated);
  const out: any = { ...base };
  for (const key of ITEM_COLLECTIONS) {
    const baseList: any[] = Array.isArray((base as any)[key]) ? (base as any)[key] : [];
    const serverList: any[] = Array.isArray((server as any)[key]) ? (server as any)[key] : [];
    if ((base as any)[key] === undefined && serverList.length) { out[key] = serverList; continue; }
    const ids = new Set(baseList.map((item) => item?.id));
    const extra = serverList.filter((item) => item?.id && !ids.has(item.id) && itemTimestamp(item) > since);
    if (extra.length) out[key] = [...baseList, ...extra];
  }
  for (const key of MAP_SECTIONS) {
    const serverMap = (server as any)[key];
    if (serverMap && typeof serverMap === "object") out[key] = { ...serverMap, ...((base as any)[key] || {}) };
  }
  return out as CloudState;
}
