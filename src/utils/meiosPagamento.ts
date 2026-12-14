import type { PaymentMethod } from "../types";

/**
 * Meios de pagamento podem estar gravados no formato antigo (taxa em %, prazo "D+30") ou no atual
 * (fee em fração, prazoDias, cutoffHour). Converte para o atual sem perder os valores cadastrados.
 */
export function normalizarMeioPagamento(m: any): PaymentMethod {
  const num = (v: any) => (v === null || v === undefined || v === "" ? NaN : Number(v));
  const fee = Number.isFinite(num(m?.fee)) ? num(m.fee) : Number.isFinite(num(m?.taxa)) ? num(m.taxa) / 100 : 0;
  const prazoTexto = String(m?.prazo ?? "").match(/(\d+)/);
  const prazoDias = Number.isFinite(num(m?.prazoDias)) ? num(m.prazoDias) : prazoTexto ? Number(prazoTexto[1]) : 0;
  const cutoffHour = Number.isFinite(num(m?.cutoffHour)) ? num(m.cutoffHour) : 18;
  const id = String(m?.id ?? "");
  return {
    ...m,
    id,
    name: String(m?.name ?? id),
    icon: String(m?.icon ?? ""),
    fee,
    prazoDias,
    cutoffHour,
    parcelas: typeof m?.parcelas === "boolean" ? m.parcelas : /parc|credito2|credito12/i.test(id),
    bandeira: m?.bandeira ?? null,
  };
}

export function normalizarMeiosPagamento(lista: any): PaymentMethod[] {
  return Array.isArray(lista) ? lista.filter(Boolean).map(normalizarMeioPagamento) : [];
}
