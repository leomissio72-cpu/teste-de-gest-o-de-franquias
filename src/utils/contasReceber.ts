import type { ManualEntry } from "../types";

/**
 * Contas a receber (cliente/empresa que deve à loja: evento, convênio, vale, repasse…).
 * Ao receber à mão, gera uma entrada ligada à conta (id "receb-<id>"); recebida pelo extrato
 * (conciliação), não gera outra entrada — o extrato já é a entrada.
 */
export type StatusReceber = "aberta" | "recebida" | "cancelada";
export interface AnexoRef { id: string; nome: string; tipo: string; tamanho: number }
export interface ContaReceber {
  id: string;
  tenantId: string;
  businessId?: string;
  cliente: string;
  descricao?: string;
  categoria?: string;
  valor: number;
  vencimento: string;
  status: StatusReceber;
  forma?: string;
  recebidoEm?: string;
  valorRecebido?: number;
  recebidoPor?: "manual" | "conciliacao";
  baixaEm?: string;
  baixaPor?: string;
  anexos?: AnexoRef[];
  createdAt: string;
  criadoPor?: string;
}

export const CATEGORIAS_RECEBER = ["Evento / encomenda", "Convênio / empresa", "Repasse de delivery", "Repasse de cartão", "Vale / ticket", "Aluguel de espaço", "Reembolso a receber", "Outros"];

const dataValida = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const texto = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
/** "1.234,56", "1234.56", 150 → número (NaN se não for valor). */
export const dinheiro = (v: unknown) => { const s = String(v ?? "").trim(); const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

/** Valida o que veio da tela (o servidor decide id, datas de criação e status). */
export function validarContaReceber(input: any): { ok: true; c: Pick<ContaReceber, "tenantId" | "cliente" | "descricao" | "categoria" | "valor" | "vencimento" | "forma"> } | { ok: false; erro: string } {
  const tenantId = texto(input?.tenantId, 80);
  if (!tenantId) return { ok: false, erro: "Escolha a unidade." };
  const cliente = texto(input?.cliente, 140);
  if (cliente.length < 2) return { ok: false, erro: "Informe de quem vai receber (cliente ou empresa)." };
  const valor = dinheiro(input?.valor);
  if (!(valor > 0) || valor > 10_000_000) return { ok: false, erro: "Informe o valor a receber." };
  if (!dataValida(input?.vencimento)) return { ok: false, erro: "Informe a data prevista do recebimento." };
  return { ok: true, c: { tenantId, cliente, descricao: texto(input?.descricao, 200), categoria: texto(input?.categoria, 60) || "Outros", valor, vencimento: String(input.vencimento), forma: texto(input?.forma, 40) || "pix" } };
}

export const idEntradaDaConta = (id: string) => `receb-${id}`;

/** A entrada que o recebimento à mão gera (entra no Analítico, DRE e Fluxo). */
export function entradaDoRecebimento(c: ContaReceber, criado = new Date().toISOString()): ManualEntry {
  return {
    id: idEntradaDaConta(c.id),
    tenant: c.tenantId,
    type: "entrada",
    date: String(c.recebidoEm || c.vencimento).slice(0, 10),
    value: Number(c.valorRecebido ?? c.valor) || 0,
    desc: `${c.cliente}${c.descricao ? ` — ${c.descricao}` : ""}`,
    catId: "conta_recebida",
    catName: c.categoria || "Conta recebida",
    pay: c.forma || "",
    note: "Recebimento da conta a receber",
    created: criado,
  } as ManualEntry;
}

export function situacaoReceber(c: ContaReceber, hoje: string): "Recebida" | "Cancelada" | "Atrasada" | "Vence hoje" | "A receber" {
  if (c.status === "recebida") return "Recebida";
  if (c.status === "cancelada") return "Cancelada";
  const v = String(c.vencimento).slice(0, 10);
  return v < hoje ? "Atrasada" : v === hoje ? "Vence hoje" : "A receber";
}
