import type { ContaAnalise } from "./analiseContas";

export type GrupoSituacao = "atrasadas" | "semana" | "mes" | "pagas";
export interface GrupoContas { id: GrupoSituacao; titulo: string; total: number; contas: Array<ContaAnalise & { dias: number }>; sugestao: string }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: unknown) => Math.abs(Number(v) || 0);
const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/** Separa as contas por situação (em atraso, vencem em 7 dias, a vencer em 30 dias, pagas no mês) e sugere o que fazer em cada grupo. */
export function separarContas(contas: ContaAnalise[], hoje: string, periodo?: { inicio?: string; fim?: string }): GrupoContas[] {
  const mes = hoje.slice(0, 7);
  const noPeriodo = (d: string) => (!periodo?.inicio || d >= periodo.inicio) && (!periodo?.fim || d <= periodo.fim);
  const comPeriodo = Boolean(periodo?.inicio || periodo?.fim);
  const abertas = contas.filter((c) => c.status !== "paid" && /^\d{4}-\d{2}-\d{2}/.test(String(c.vencimento || "")) && noPeriodo(String(c.vencimento).slice(0, 10)));
  const comDias = abertas.map((c) => ({ ...c, dias: dias(hoje, String(c.vencimento).slice(0, 10)) }));
  const atrasadas = comDias.filter((c) => c.dias < 0).sort((a, b) => num(b.value) - num(a.value));
  const semana = comDias.filter((c) => c.dias >= 0 && c.dias <= 7).sort((a, b) => a.dias - b.dias);
  const mesL = comDias.filter((c) => c.dias > 7 && (comPeriodo || c.dias <= 30)).sort((a, b) => a.dias - b.dias);
  const pagas = contas.filter((c: any) => { const d = String(c.paidAt || c.vencimento || "").slice(0, 10); return c.status === "paid" && (comPeriodo ? noPeriodo(d) : d.slice(0, 7) === mes); }).map((c) => ({ ...c, dias: 0 }));
  const soma = (l: ContaAnalise[]) => l.reduce((s, c) => s + num(c.value), 0);
  const maisAntiga = atrasadas.length ? Math.max(...atrasadas.map((c) => -c.dias)) : 0;
  const maiores = [...new Set(atrasadas.map((c) => c.favorecido || c.desc).filter(Boolean))].slice(0, 3).join(", ");
  return [
    { id: "atrasadas", titulo: "Em atraso", total: soma(atrasadas), contas: atrasadas,
      sugestao: atrasadas.length
        ? `Pague primeiro as maiores (${maiores}) e as com juros/multa; a mais antiga está ${maisAntiga} dia(s) atrasada. Antes de pagar, confira na Conciliação se alguma já saiu do banco e só falta dar baixa. Se não houver caixa, negocie nova data com o fornecedor.`
        : "Nenhuma conta em atraso. Continue dando baixa logo que pagar." },
    { id: "semana", titulo: "Vencem em até 7 dias", total: soma(semana), contas: semana,
      sugestao: semana.length ? `Separe ${brl(soma(semana))} no caixa para esta semana. Agende os pagamentos para não virarem atraso; a próxima vence ${semana[0].dias === 0 ? "hoje" : `em ${semana[0].dias} dia(s)`}.` : "Nada vence nos próximos 7 dias." },
    { id: "mes", titulo: comPeriodo ? "A vencer depois de 7 dias" : "A vencer em 8 a 30 dias", total: soma(mesL), contas: mesL,
      sugestao: mesL.length ? `Planeje ${brl(soma(mesL))} para as próximas semanas e compare com a previsão do Fluxo de Caixa.` : "Nada previsto entre 8 e 30 dias." },
    { id: "pagas", titulo: comPeriodo ? "Pagas no período" : "Pagas neste mês", total: soma(pagas), contas: pagas,
      sugestao: pagas.length ? `${pagas.length} conta(s) pagas ${comPeriodo ? "no período" : "no mês"} (${brl(soma(pagas))}). Confira se os comprovantes estão anexados.` : (comPeriodo ? "Nenhuma conta paga no período." : "Nenhuma conta paga neste mês ainda.") },
  ];
}
