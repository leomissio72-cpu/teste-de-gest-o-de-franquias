/**
 * Histórico de alterações por registro (lançamento, conta a pagar, conta a receber):
 * quem criou, alterou ou excluiu, quando, e o valor de cada campo antes e depois.
 * Só anota; nunca muda os dados.
 */
export type SecaoHistorico = "manualEntries" | "bills" | "contasReceber";
export interface CampoAlterado { campo: string; antes: string; depois: string }
export interface RegistroHistorico {
  id: string;
  quando: string;
  quem: string;
  secao: SecaoHistorico;
  registroId: string;
  tenant?: string;
  acao: "criado" | "alterado" | "excluido";
  rotulo: string;
  campos?: CampoAlterado[];
}

export const SECOES_HISTORICO: SecaoHistorico[] = ["manualEntries", "bills", "contasReceber"];
export const NOME_SECAO: Record<SecaoHistorico, string> = { manualEntries: "Lançamento", bills: "Conta a pagar", contasReceber: "Conta a receber" };

const IGNORAR = new Set(["_srvAt", "created", "createdAt", "updatedAt", "lastUpdated"]);
const NOMES: Record<string, string> = {
  desc: "Descrição", favorecido: "Favorecido", value: "Valor", valor: "Valor", date: "Data", vencimento: "Vencimento", status: "Situação",
  paidAt: "Pago em", cat: "Categoria", catName: "Categoria", catId: "Código da categoria", pay: "Forma", payMethod: "Forma", tenant: "Unidade", tenantId: "Unidade",
  dreGrupo: "Classificação", conciliationStatus: "Conciliação", cliente: "Cliente", descricao: "Descrição", categoria: "Categoria", recebidoEm: "Recebido em",
  type: "Tipo", anexos: "Anexos", baixaPor: "Baixa por", baixaEm: "Baixa registrada em", pagoPor: "Pago por", note: "Observação", apelido: "Apelido",
  conciliacaoAuto: "Conciliado automaticamente", contaConciliadaId: "Conta conciliada", receberConciliadaId: "Conta a receber conciliada",
  valorRecebido: "Valor recebido", recebidoPor: "Recebido por", forma: "Forma", isIntercompany: "Entre empresas", excludedFromDre: "Fora do DRE",
};
/** Valores técnicos em português (situação, conciliação…). */
const TRADUZ: Record<string, string> = {
  paid: "paga", open: "em aberto", matched: "conciliado", review: "em revisão", rejected: "rejeitado", aberta: "em aberto", recebida: "recebida", cancelada: "cancelada",
  conciliacao: "pelo extrato", manual: "à mão", true: "sim", false: "não", entrada: "entrada", despesa: "saída",
};
const valorTexto = (v: unknown): string => {
  if (v == null || v === "") return "";
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? (x as any).nome || (x as any).id || "item" : String(x))).join(", ").slice(0, 160);
  if (typeof v === "object") return JSON.stringify(v).slice(0, 160);
  return String(v).slice(0, 160);
};
export function rotuloRegistro(secao: SecaoHistorico, r: any): string {
  if (!r) return "";
  if (secao === "bills") return [r.favorecido, r.desc].filter(Boolean).join(" — ") || r.id;
  if (secao === "contasReceber") return [r.cliente, r.descricao].filter(Boolean).join(" — ") || r.id;
  return r.desc || r.id;
}
const unidade = (r: any) => String(r?.tenantId ?? r?.tenant ?? "") || undefined;

/** Compara a lista antes e depois e devolve o que mudou em cada registro. */
export function diferencasHistorico(secao: SecaoHistorico, antes: any[], depois: any[], quem: string, agora = new Date().toISOString()): RegistroHistorico[] {
  const a = new Map((antes || []).filter((x) => x && x.id != null).map((x) => [String(x.id), x]));
  const d = new Map((depois || []).filter((x) => x && x.id != null).map((x) => [String(x.id), x]));
  const out: RegistroHistorico[] = [];
  let n = 0;
  const novoId = () => `hist_${Date.parse(agora) || Date.now()}_${(n++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  for (const [id, novo] of d) {
    const velho = a.get(id);
    if (!velho) {
      out.push({ id: novoId(), quando: agora, quem, secao, registroId: id, tenant: unidade(novo), acao: "criado", rotulo: rotuloRegistro(secao, novo) });
      continue;
    }
    const campos: CampoAlterado[] = [];
    for (const k of new Set([...Object.keys(velho), ...Object.keys(novo)])) {
      if (IGNORAR.has(k)) continue;
      const va = valorTexto(velho[k]); const vd = valorTexto(novo[k]);
      const tr = (v: string) => TRADUZ[v] ?? v;
      if (va !== vd) campos.push({ campo: NOMES[k] || k, antes: tr(va), depois: tr(vd) });
    }
    if (campos.length) out.push({ id: novoId(), quando: agora, quem, secao, registroId: id, tenant: unidade(novo), acao: "alterado", rotulo: rotuloRegistro(secao, novo), campos: campos.slice(0, 20) });
  }
  for (const [id, velho] of a) {
    if (!d.has(id)) out.push({ id: novoId(), quando: agora, quem, secao, registroId: id, tenant: unidade(velho), acao: "excluido", rotulo: rotuloRegistro(secao, velho), campos: [{ campo: "Valor", antes: valorTexto(velho.value ?? velho.valor), depois: "" }] });
  }
  return out;
}
