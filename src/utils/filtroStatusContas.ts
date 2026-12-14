/**
 * Filtro de status das Contas a Pagar com várias escolhas.
 * Lista vazia = todos os status. Com várias escolhas, a conta entra se bater com QUALQUER uma delas.
 */
export const OPCOES_STATUS_CONTAS: { v: string; l: string }[] = [
  { v: "futuras", l: "A Vencer / No Prazo" },
  { v: "overdue", l: "Vencidas" },
  { v: "today", l: "Vencem hoje" },
  { v: "soon", l: "Próximos 7 dias" },
  { v: "scheduled", l: "No prazo (mais de 7 dias)" },
  { v: "paid", l: "Pagas" },
];

const ROTULO: Record<string, string> = Object.fromEntries(OPCOES_STATUS_CONTAS.map((o) => [o.v, o.l]));

/** status: o semáforo da conta (overdue/today/soon/scheduled/paid); pago: se a conta foi baixada; dias: dias até o vencimento. */
export function contaNoStatus(sel: string[], status: string, pago: boolean, dias: number): boolean {
  if (!sel.length) return true;
  return sel.some((s) => (s === "futuras" ? !pago && dias >= 0 : s === status));
}

/** Texto do filtro para a tela, o PDF e o Excel: "Vencidas, Pagas" ou "Todos os status". */
export function rotuloStatusContas(sel: string[]): string {
  if (!sel.length) return "Todos os status";
  return OPCOES_STATUS_CONTAS.filter((o) => sel.includes(o.v)).map((o) => o.l).join(", ") || sel.map((s) => ROTULO[s] || s).join(", ");
}

/** Liga/desliga um status na seleção (usado pelos cartões do topo). */
export const alternarStatus = (sel: string[], v: string) => (sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v]);
