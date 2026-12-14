import type { VendaDiaria } from "./vendas";

export interface LinhaComanda { id: string; nome: string; total: number; fechado: boolean; ultimos7: number[] }
export interface Comanda { dia: string; linhas: LinhaComanda[]; total: number; faltam: LinhaComanda[]; mesmoDiaSemanaPassada: number; variacaoPct: number | null; semana: string[] }

const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
export const somarDias = (dia: string, n: number): string => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const hojeBR = (): string => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
export const diaDaSemana = (dia: string): string => new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });

/** Monta o "cupom" do dia: uma linha por loja (vendido ou pendente), total, variação sobre o mesmo dia da semana passada e os últimos 7 dias. */
export function montarComanda(unidades: Array<{ id: string; name: string }>, vendas: VendaDiaria[], dia: string): Comanda {
  const porLoja = new Map<string, Map<string, number>>();
  for (const v of vendas) { if (!porLoja.has(v.tenantId)) porLoja.set(v.tenantId, new Map()); porLoja.get(v.tenantId)!.set(v.data, Number(v.total) || 0); }
  const semana = Array.from({ length: 7 }, (_, i) => somarDias(dia, i - 6));
  const linhas: LinhaComanda[] = unidades.map((u) => {
    const m = porLoja.get(u.id);
    return { id: u.id, nome: u.name, total: m?.get(dia) ?? 0, fechado: m?.has(dia) ?? false, ultimos7: semana.map((d) => m?.get(d) ?? 0) };
  }).sort((a, b) => Number(b.fechado) - Number(a.fechado) || b.total - a.total || a.nome.localeCompare(b.nome));
  const total = Math.round(linhas.reduce((s, l) => s + l.total, 0) * 100) / 100;
  const passada = somarDias(dia, -7);
  const mesmoDiaSemanaPassada = Math.round(unidades.reduce((s, u) => s + (porLoja.get(u.id)?.get(passada) ?? 0), 0) * 100) / 100;
  return { dia, linhas, total, faltam: linhas.filter((l) => !l.fechado), mesmoDiaSemanaPassada, variacaoPct: mesmoDiaSemanaPassada > 0 ? Math.round(((total - mesmoDiaSemanaPassada) / mesmoDiaSemanaPassada) * 1000) / 10 : null, semana };
}
