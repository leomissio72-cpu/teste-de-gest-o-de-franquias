import type { BillItem, ManualEntry } from "../types";
import { rotuloConta } from "./contas";

/**
 * Pagamento de conta → indicadores.
 * Quando uma conta a pagar recebe baixa à mão (Rotinas, farol, relatório), a saída entra como lançamento
 * de despesa ligado à conta (billId) — assim aparece no Analítico, DRE e CMO/CMV.
 * - Paga pela conciliação (extrato): não gera outra saída (o extrato já é a saída).
 * - Baixa desfeita (volta a "aberta"): a saída gerada pela baixa sai junto.
 * - Nunca duplica: se já existe lançamento ligado à conta, não cria outro.
 */
export const idSaidaDaConta = (bill: BillItem) => `baixa-${bill.id}`;

/** O lançamento de saída que a baixa à mão de uma conta gera. */
function saidaDaConta(b: BillItem, hoje: string, criado = new Date().toISOString()): ManualEntry {
  return {
    id: idSaidaDaConta(b),
    tenant: String(b.tenantId),
    type: "despesa",
    date: String(b.paidAt || hoje).slice(0, 10),
    value: Number(b.value) || 0,
    desc: rotuloConta(b),
    ...(b.favorecido ? { counterpartyName: b.favorecido } : {}),
    apelido: b.apelido,
    catId: b.dreGrupo === "cmo" || b.dreGrupo === "cmv" ? b.dreGrupo : /cmo|m[aã]o de obra/i.test(b.cat || "") ? "cmo" : /cmv|fornecedor|insumo|mercadoria/i.test(b.cat || "") ? "cmv" : "conta_paga",
    ...(b.dreGrupo ? { dreGrupo: b.dreGrupo } : {}),
    catName: b.cat || "Conta paga",
    pay: b.payMethod || "",
    note: "Baixa da conta a pagar",
    billId: b.id,
    created: criado,
  };
}

const camposDaSaida = (e: Partial<ManualEntry>) => JSON.stringify([e.tenant, e.date, Number(e.value) || 0, e.desc, e.catId, e.catName, e.pay, e.dreGrupo || ""]);

export function saidasPelasBaixas(anteriores: BillItem[], novas: BillItem[], lancamentos: ManualEntry[], hoje = new Date().toISOString().slice(0, 10)): { criar: ManualEntry[]; remover: string[] } {
  const antes = new Map(anteriores.map((b) => [b.id, b]));
  const ligadas = new Set(lancamentos.filter((e) => e.billId).map((e) => String(e.billId)));
  const criar: ManualEntry[] = [];
  const remover: string[] = [];
  for (const b of novas) {
    const a = antes.get(b.id);
    const pagouAgora = b.status === "paid" && (!a || a.status !== "paid");
    const reabriu = b.status !== "paid" && a?.status === "paid";
    if (pagouAgora && b.pagoPor !== "conciliacao" && !ligadas.has(b.id) && b.tenantId) {
      criar.push(saidaDaConta(b, hoje));
    }
    if (reabriu) {
      const gerada = lancamentos.find((e) => e.id === idSaidaDaConta(b));
      if (gerada) remover.push(gerada.id);
    }
    // Conta paga editada (valor, data do pagamento, loja, categoria…): a saída gerada pela baixa acompanha.
    if (!pagouAgora && !reabriu && b.status === "paid" && b.tenantId) {
      const gerada = lancamentos.find((e) => e.id === idSaidaDaConta(b));
      if (gerada) {
        const nova = saidaDaConta({ ...b, paidAt: b.paidAt || gerada.date }, hoje, gerada.created);
        if (camposDaSaida(nova) !== camposDaSaida(gerada)) { remover.push(gerada.id); criar.push(nova); }
      }
    }
  }
  // Conta excluída depois de paga: a saída gerada pela baixa sai também.
  const idsNovas = new Set(novas.map((b) => b.id));
  for (const a of anteriores) {
    if (!idsNovas.has(a.id)) {
      const gerada = lancamentos.find((e) => e.id === `baixa-${a.id}`);
      if (gerada) remover.push(gerada.id);
    }
  }
  return { criar, remover };
}
