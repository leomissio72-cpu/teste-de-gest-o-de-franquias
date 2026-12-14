import type { ManualEntry } from "../types";
import { classifyExpense } from "./calculations";

/**
 * Comparação com o segmento: cada linha em % do faturamento × uma faixa de referência do setor.
 * As faixas são valores de mercado usados como ponto de partida (o Administrador Geral pode ajustar).
 */
export type Indicador = "cmv" | "cmo" | "ocupacao" | "impostos" | "outras" | "resultado";
export interface Faixa { min: number; max: number }
export type Referencia = Record<Indicador, Faixa>;

export const NOME_INDICADOR: Record<Indicador, string> = {
  cmv: "CMV (mercadorias e insumos)", cmo: "CMO / folha (mão de obra)", ocupacao: "Ocupação (aluguel, condomínio, IPTU)",
  impostos: "Impostos", outras: "Outras despesas operacionais", resultado: "Resultado (lucro)",
};

/** Faixas de referência por segmento (% do faturamento). */
export const REFERENCIA_PADRAO: Record<string, Referencia> = {
  restaurante: { cmv: { min: 28, max: 35 }, cmo: { min: 20, max: 30 }, ocupacao: { min: 6, max: 10 }, impostos: { min: 6, max: 12 }, outras: { min: 10, max: 18 }, resultado: { min: 8, max: 15 } },
  "self-service": { cmv: { min: 30, max: 38 }, cmo: { min: 18, max: 28 }, ocupacao: { min: 6, max: 10 }, impostos: { min: 6, max: 12 }, outras: { min: 10, max: 18 }, resultado: { min: 7, max: 14 } },
  varejo: { cmv: { min: 45, max: 60 }, cmo: { min: 8, max: 15 }, ocupacao: { min: 5, max: 10 }, impostos: { min: 6, max: 14 }, outras: { min: 8, max: 15 }, resultado: { min: 5, max: 12 } },
  servicos: { cmv: { min: 5, max: 20 }, cmo: { min: 30, max: 45 }, ocupacao: { min: 5, max: 12 }, impostos: { min: 8, max: 16 }, outras: { min: 10, max: 20 }, resultado: { min: 10, max: 20 } },
  lavanderia: { cmv: { min: 3, max: 8 }, cmo: { min: 0, max: 15 }, ocupacao: { min: 8, max: 15 }, impostos: { min: 4, max: 10 }, outras: { min: 25, max: 40 }, resultado: { min: 15, max: 30 } },
  academia: { cmv: { min: 0, max: 5 }, cmo: { min: 25, max: 40 }, ocupacao: { min: 15, max: 25 }, impostos: { min: 4, max: 10 }, outras: { min: 12, max: 22 }, resultado: { min: 10, max: 25 } },
  beleza: { cmv: { min: 8, max: 15 }, cmo: { min: 35, max: 50 }, ocupacao: { min: 8, max: 15 }, impostos: { min: 4, max: 10 }, outras: { min: 8, max: 15 }, resultado: { min: 10, max: 20 } },
  educacao: { cmv: { min: 3, max: 8 }, cmo: { min: 35, max: 50 }, ocupacao: { min: 10, max: 18 }, impostos: { min: 4, max: 10 }, outras: { min: 8, max: 15 }, resultado: { min: 10, max: 20 } },
  saude: { cmv: { min: 5, max: 12 }, cmo: { min: 30, max: 45 }, ocupacao: { min: 8, max: 15 }, impostos: { min: 6, max: 14 }, outras: { min: 8, max: 15 }, resultado: { min: 12, max: 25 } },
  outro: { cmv: { min: 28, max: 35 }, cmo: { min: 20, max: 30 }, ocupacao: { min: 6, max: 10 }, impostos: { min: 6, max: 12 }, outras: { min: 10, max: 18 }, resultado: { min: 8, max: 15 } },
};

const OCUPACAO = /aluguel|condom[ií]nio|iptu|ocupa[cç][aã]o/i;

/** % do faturamento de cada indicador no período, pelo realizado. */
export function indicadoresDoPeriodo(lancamentos: ManualEntry[]): { faturamento: number; valores: Record<Indicador, number>; pct: Record<Indicador, number | null> } {
  let fat = 0;
  const v: Record<Indicador, number> = { cmv: 0, cmo: 0, ocupacao: 0, impostos: 0, outras: 0, resultado: 0 };
  for (const e of lancamentos) {
    if (e.isIntercompany || e.excludedFromDre) continue;
    const valor = Math.abs(Number(e.value) || 0);
    if (e.type === "entrada") { fat += valor; continue; }
    const g = classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc, dreGrupo: e.dreGrupo });
    if (g === "cmv") v.cmv += valor;
    else if (g === "cmo") v.cmo += valor;
    else if (g === "imposto") v.impostos += valor;
    else if (OCUPACAO.test(`${e.catName} ${e.desc}`)) v.ocupacao += valor;
    else v.outras += valor;
  }
  v.resultado = fat - v.cmv - v.cmo - v.impostos - v.ocupacao - v.outras;
  const pct = Object.fromEntries((Object.keys(v) as Indicador[]).map((k) => [k, fat > 0 ? Math.round((v[k] / fat) * 1000) / 10 : null])) as Record<Indicador, number | null>;
  return { faturamento: Math.round(fat * 100) / 100, valores: v, pct };
}

/** Dentro, acima ou abaixo da faixa (para o resultado, abaixo é ruim; para os custos, acima é ruim). */
export function avaliar(ind: Indicador, pct: number | null, f: Faixa): "ok" | "atencao" | "bom" | "sem" {
  if (pct == null) return "sem";
  if (ind === "resultado") return pct < f.min ? "atencao" : pct > f.max ? "bom" : "ok";
  return pct > f.max ? "atencao" : pct < f.min ? "bom" : "ok";
}
