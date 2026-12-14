import type { BillItem } from "../types";

/**
 * Contas a pagar: "Favorecido" é o nome que está no boleto; "Descrição" diz o que é
 * (ex.: fornecedor de carnes). Contas antigas não têm favorecido: mostram só a descrição.
 */
export function rotuloConta(b: Pick<BillItem, "desc" | "favorecido">): string {
  const fav = String(b.favorecido || "").trim();
  const desc = String(b.desc || "").trim();
  if (!fav) return desc;
  if (!desc || desc.toLowerCase() === fav.toLowerCase()) return fav;
  return `${fav} — ${desc}`;
}

/** Data (AAAA-MM-DD) para mostrar: "06/11/2026". */
export const dataBr = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : "");

/** Quando alguém marcou como paga (data e hora), para mostrar ao lado da data do pagamento. */
export const quandoMarcou = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

/** Marca a conta como paga: data do pagamento (escolhida) + quando/por quem a baixa foi registrada. */
export function marcarPaga(b: BillItem, dataPagamento: string, quem?: string, agora = new Date().toISOString()): BillItem {
  return { ...b, status: "paid", paidAt: dataPagamento, baixaEm: agora, ...(quem ? { baixaPor: quem } : {}), pagoPor: b.pagoPor === "conciliacao" ? "conciliacao" : "manual" };
}

/** Volta para em aberto, tirando os dados da baixa. */
export function reabrirConta(b: BillItem): BillItem {
  const { paidAt, pagoPor, baixaEm, baixaPor, ...resto } = b;
  void paidAt; void pagoPor; void baixaEm; void baixaPor;
  return { ...resto, status: "open" };
}
