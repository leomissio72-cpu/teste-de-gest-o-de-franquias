import type { BillItem, Business, FranchiseUnit, IntercompanyRule, ManualEntry } from "../types";
import { rotuloConta } from "./contas";
import { findIntercompanyRule, isIntercompanyEntry } from "./intercompany";

/**
 * Como os lançamentos entram nos indicadores (Início, Analítico, DRE, Rede, Fluxo), SEM alterar o que está gravado:
 * - lançamento gravado com o código da franquia (marca) que tem uma única unidade conta para essa unidade;
 * - contas a pagar ainda em aberto entram como despesa na data de vencimento (opcional, com aviso na tela).
 * Contas pagas já entram pela saída do pagamento (ou pelo extrato), então não contam de novo.
 */
export function unidadeEfetiva(tenant: string | undefined, franchises: FranchiseUnit[]): string {
  const t = String(tenant || "");
  if (franchises.some((f) => f.id === t)) return t;
  const daMarca = franchises.filter((f) => f.businessId === t);
  return daMarca.length === 1 ? daMarca[0].id : t;
}

export interface LancamentoIndicador extends ManualEntry { contaEmAberto?: boolean }

export function contasAbertasComoDespesa(bills: BillItem[], franchises: FranchiseUnit[]): LancamentoIndicador[] {
  return (bills || [])
    .filter((b) => b.status !== "paid" && /^\d{4}-\d{2}-\d{2}/.test(String(b.vencimento || "")) && Number(b.value) > 0)
    .map((b) => ({
      id: `conta-aberta-${b.id}`,
      tenant: unidadeEfetiva(b.tenantId, franchises),
      type: "despesa" as const,
      date: String(b.vencimento).slice(0, 10),
      value: Number(b.value) || 0,
      desc: `${rotuloConta(b)} (a pagar)`,
      catId: b.dreGrupo === "cmo" || b.dreGrupo === "cmv" ? b.dreGrupo : "conta_a_pagar",
      catName: b.cat || "Conta a pagar",
      pay: b.payMethod || "",
      billId: b.id,
      ...(b.dreGrupo ? { dreGrupo: b.dreGrupo } : {}),
      contaEmAberto: true,
      created: b.createdAt || "",
    }));
}

/**
 * Regras de “transferência entre empresas” valem também para o que já foi lançado (como no DRE):
 * o lançamento que bate com uma regra ativa sai dos totais na hora de mostrar, sem mudar o que está gravado.
 */
export function marcarPelasRegras<T extends ManualEntry>(e: T, regras: IntercompanyRule[], franchises: FranchiseUnit[]): T {
  if (!regras.length || isIntercompanyEntry(e)) return e;
  const unidade = franchises.find((f) => f.id === e.tenant);
  const regra = findIntercompanyRule(
    { desc: e.desc, counterpartyDocument: e.counterpartyDocument, sourceAccount: e.sourceAccount, destinationAccount: e.destinationAccount, type: e.type },
    regras,
    { tenantId: e.tenant, businessId: unidade?.businessId },
  );
  return regra ? { ...e, isIntercompany: true, intercompanyRuleId: regra.id, intercompanyReason: `Regra "${regra.name}"` } : e;
}

export function lancamentosParaIndicadores(entries: ManualEntry[], bills: BillItem[], franchises: FranchiseUnit[], incluirContasAbertas: boolean, regras: IntercompanyRule[] = []): LancamentoIndicador[] {
  const ativas = (regras || []).filter((r) => r?.active);
  const normalizados = (entries || []).map((e) => {
    const t = unidadeEfetiva(e.tenant, franchises);
    return marcarPelasRegras(t === e.tenant ? e : { ...e, tenant: t }, ativas, franchises);
  });
  return incluirContasAbertas ? [...normalizados, ...contasAbertasComoDespesa(bills, franchises)] : normalizados;
}

/** Lançamentos que não estão em nenhuma unidade (nem dá para deduzir): a tela pede para definir. */
export function lancamentosSemUnidade(entries: ManualEntry[], franchises: FranchiseUnit[], businesses: Business[]): ManualEntry[] {
  void businesses;
  return (entries || []).filter((e) => !franchises.some((f) => f.id === unidadeEfetiva(e.tenant, franchises)));
}
