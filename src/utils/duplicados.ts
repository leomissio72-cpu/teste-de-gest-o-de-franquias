import type { ManualEntry } from "../types";

/**
 * Lançamentos duplicados de verdade: mesma unidade, mesma data, mesmo tipo (entrada/saída),
 * mesmo valor E mesma descrição. Só o valor igual NÃO é duplicado (duas compras de R$ 50 no
 * mesmo dia são lançamentos diferentes).
 */
const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function chaveDuplicado(e: Pick<ManualEntry, "tenant" | "date" | "value" | "desc" | "type">): string {
  const v = Number(e.value);
  return [norm(e.tenant || "dono"), String(e.date || "").slice(0, 10), norm(e.type), Number.isFinite(v) ? v.toFixed(2) : norm(e.value), norm(e.desc)].join("|");
}

export interface GrupoDuplicado {
  chave: string;
  /** O que fica: o já conciliado, senão o mais antigo. */
  manter: ManualEntry;
  /** As cópias que podem ser excluídas. */
  copias: ManualEntry[];
}

export function gruposDuplicados(lancamentos: ManualEntry[]): GrupoDuplicado[] {
  const grupos = new Map<string, ManualEntry[]>();
  for (const e of lancamentos) {
    if (!e?.id || !norm(e.desc)) continue;
    const k = chaveDuplicado(e);
    grupos.set(k, [...(grupos.get(k) || []), e]);
  }
  const out: GrupoDuplicado[] = [];
  for (const [chave, lista] of grupos) {
    if (lista.length < 2) continue;
    const ordenada = [...lista].sort((a, b) => {
      const ca = a.conciliationStatus === "matched" ? 0 : 1;
      const cb = b.conciliationStatus === "matched" ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return String(a.created || a.id).localeCompare(String(b.created || b.id));
    });
    out.push({ chave, manter: ordenada[0], copias: ordenada.slice(1) });
  }
  return out.sort((a, b) => String(b.manter.date).localeCompare(String(a.manter.date)));
}
