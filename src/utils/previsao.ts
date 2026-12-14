import type { BillItem, ManualEntry } from "../types";
import { rotuloConta } from "./contas";

/**
 * Previsão do fluxo de caixa além do que já está agendado (só para mostrar; nada é gravado):
 *  - Recorrentes: despesas que se repetem todo mês (mesmo favorecido/descrição em 2 dos últimos
 *    3 meses) e ainda não têm conta agendada no mês previsto.
 *  - Entradas estimadas: média das entradas de cada dia da semana nas últimas 8 semanas
 *    (sazonalidade da semana), ajustada pelo mês do ano quando há histórico do ano anterior.
 */
export interface Estimativa { id: string; data: string; tipo: "entrada" | "saida"; descricao: string; categoria: string; tenant?: string; valor: number; origem: string }

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const somaDias = (base: string, n: number) => { const d = new Date(`${base}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const mes = (d: string) => d.slice(0, 7);
const somaMeses = (m: string, n: number) => { const [a, b] = m.split("-").map(Number); const d = new Date(a, b - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const norm = (t: string) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\(\d+\/\d+\)/g, "").replace(/\d{2}\/\d{4}|\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\w*\b/g, "").replace(/[^a-z]+/g, " ").trim();
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Despesas mensais que se repetem e ainda não foram agendadas no período. */
export function estimarRecorrentes(contas: BillItem[], lancamentos: ManualEntry[], hoje: string, fim: string): Estimativa[] {
  type Ocorrencia = { chave: string; dia: number; valor: number; mes: string; desc: string; cat: string; tenant?: string };
  const ocorr: Ocorrencia[] = [];
  const mesAtual = mes(hoje);
  const ultimos3 = [somaMeses(mesAtual, -3), somaMeses(mesAtual, -2), somaMeses(mesAtual, -1)];
  for (const b of contas) {
    const d = String(b.vencimento || "").slice(0, 10);
    if (!ultimos3.includes(mes(d))) continue;
    const chave = `${b.tenantId || ""}|${norm(b.favorecido || b.desc)}`;
    if (!norm(b.favorecido || b.desc)) continue;
    ocorr.push({ chave, dia: Number(d.slice(8, 10)), valor: Number(b.value) || 0, mes: mes(d), desc: rotuloConta(b).replace(/\s*\(\d+\/\d+\)\s*$/, ""), cat: b.cat || "", tenant: b.tenantId });
  }
  for (const e of lancamentos) {
    if (e.type === "entrada" || (e as any).billId) continue; // saída gerada por conta paga já conta acima
    const d = String(e.date || "").slice(0, 10);
    if (!ultimos3.includes(mes(d)) || !norm(e.desc)) continue;
    ocorr.push({ chave: `${e.tenant || ""}|${norm(e.desc)}`, dia: Number(d.slice(8, 10)), valor: Number(e.value) || 0, mes: mes(d), desc: e.desc, cat: e.catName || "", tenant: e.tenant });
  }
  const grupos = new Map<string, Ocorrencia[]>();
  for (const o of ocorr) grupos.set(o.chave, [...(grupos.get(o.chave) || []), o]);
  // O que já está agendado (em aberto) não é estimado de novo.
  const agendado = new Set(contas.filter((b) => b.status !== "paid").map((b) => `${b.tenantId || ""}|${norm(b.favorecido || b.desc)}|${mes(String(b.vencimento || ""))}`));
  const out: Estimativa[] = [];
  for (const [chave, lista] of grupos) {
    const meses = new Set(lista.map((o) => o.mes));
    if (meses.size < 2) continue;
    // Uma ocorrência por mês (a última), para não somar parcelas do mesmo mês.
    const porMes = [...meses].map((m) => lista.filter((o) => o.mes === m).sort((a, b) => b.dia - a.dia)[0]);
    const valor = r2(porMes.reduce((t, o) => t + o.valor, 0) / porMes.length);
    const dia = Math.round(porMes.reduce((t, o) => t + o.dia, 0) / porMes.length);
    const ref = porMes[porMes.length - 1];
    for (let m = mesAtual; m <= mes(fim); m = somaMeses(m, 1)) {
      if (agendado.has(`${chave}|${m}`)) continue;
      const [a, b] = m.split("-").map(Number);
      const ultimoDia = new Date(a, b, 0).getDate();
      const data = `${m}-${String(Math.min(dia, ultimoDia)).padStart(2, "0")}`;
      if (data <= hoje || data > fim) continue;
      out.push({ id: `rec-${chave}-${m}`, data, tipo: "saida", descricao: ref.desc, categoria: ref.cat, tenant: ref.tenant, valor, origem: "Recorrente (estimado)" });
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}

/** Entradas estimadas por dia: média do mesmo dia da semana nas últimas 8 semanas (ajuste do mês, se houver ano anterior). */
export function estimarEntradas(lancamentos: ManualEntry[], hoje: string, fim: string): Estimativa[] {
  const inicio = somaDias(hoje, -56);
  const porDia = new Map<string, number>();
  for (const e of lancamentos) {
    if (e.type !== "entrada") continue;
    const d = String(e.date || "").slice(0, 10);
    if (d < inicio || d > hoje) continue;
    porDia.set(d, (porDia.get(d) || 0) + (Number(e.value) || 0));
  }
  if (porDia.size < 7) return []; // pouco histórico: melhor não estimar
  const semana: number[][] = [[], [], [], [], [], [], []];
  for (let i = 1; i <= 56; i++) {
    const d = somaDias(hoje, -i);
    semana[new Date(`${d}T12:00:00`).getDay()].push(porDia.get(d) || 0);
  }
  const media = semana.map((xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0));
  // Sazonalidade do mês: compara o mês do ano passado com a média dos 3 meses antes dele.
  const totalMes = (m: string) => lancamentos.filter((e) => e.type === "entrada" && String(e.date || "").startsWith(m)).reduce((t, e) => t + (Number(e.value) || 0), 0);
  const fator = (m: string) => {
    const anoPassado = somaMeses(m, -12);
    const base = [1, 2, 3].map((k) => totalMes(somaMeses(anoPassado, -k))).filter((v) => v > 0);
    const alvo = totalMes(anoPassado);
    if (!alvo || base.length < 2) return 1;
    const f = alvo / (base.reduce((t, v) => t + v, 0) / base.length);
    return Math.min(1.5, Math.max(0.6, f));
  };
  const out: Estimativa[] = [];
  for (let d = somaDias(hoje, 1); d <= fim; d = somaDias(d, 1)) {
    const v = r2(media[new Date(`${d}T12:00:00`).getDay()] * fator(mes(d)));
    if (v <= 0) continue;
    out.push({ id: `est-${d}`, data: d, tipo: "entrada", descricao: "Entradas estimadas (média do dia da semana)", categoria: "Receita estimada", valor: v, origem: "Estimativa" });
  }
  return out;
}
