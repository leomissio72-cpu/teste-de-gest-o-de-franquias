import type { VendaDiaria } from "./vendas";

export interface AlertaVenda { tipo: "queda" | "alta" | "sem_fechamento"; gravidade: "alta" | "media"; unidade: string; titulo: string; detalhe: string }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const somar = (dia: string, n: number) => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const semana = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });

/** Vendas fora do padrão: o último dia fechado de cada loja contra a média do mesmo dia da semana nas 6 semanas anteriores; e quem não fechou ontem. */
export function analisarVendas(unidades: Array<{ id: string; name: string }>, vendas: VendaDiaria[], hoje: string): AlertaVenda[] {
  const alertas: AlertaVenda[] = [];
  const ontem = somar(hoje, -1);
  for (const u of unidades) {
    const dela = vendas.filter((v) => v.tenantId === u.id && Number(v.total) > 0);
    if (!dela.length) continue;
    const ultimo = dela.reduce((a, b) => (a.data >= b.data ? a : b));
    if (ultimo.data < ontem) {
      const dias = Math.round((Date.parse(`${ontem}T12:00:00Z`) - Date.parse(`${ultimo.data}T12:00:00Z`)) / 86400000);
      if (dias >= 1) alertas.push({ tipo: "sem_fechamento", gravidade: dias >= 3 ? "alta" : "media", unidade: u.name, titulo: `${u.name}: sem fechamento há ${dias} dia(s)`, detalhe: `O último fechamento lançado foi de ${ultimo.data.split("-").reverse().join("/")}.` });
    }
    const anteriores = [1, 2, 3, 4, 5, 6].map((n) => dela.find((v) => v.data === somar(ultimo.data, -7 * n))?.total).filter((x): x is number => typeof x === "number" && x > 0);
    if (anteriores.length < 3) continue;
    const media = anteriores.reduce((s, v) => s + v, 0) / anteriores.length;
    const t = Number(ultimo.total);
    const pct = Math.round(((t - media) / media) * 100);
    if (t < media * 0.7) alertas.push({ tipo: "queda", gravidade: t < media * 0.5 ? "alta" : "media", unidade: u.name, titulo: `${u.name}: vendas ${Math.abs(pct)}% abaixo do normal`, detalhe: `${brl(t)} em ${ultimo.data.split("-").reverse().join("/")} (${semana(ultimo.data)}); a média dos últimos ${anteriores.length} dias iguais é ${brl(media)}.` });
    else if (t > media * 1.5) alertas.push({ tipo: "alta", gravidade: "media", unidade: u.name, titulo: `${u.name}: vendas ${pct}% acima do normal`, detalhe: `${brl(t)} em ${ultimo.data.split("-").reverse().join("/")} (${semana(ultimo.data)}); a média dos últimos ${anteriores.length} dias iguais é ${brl(media)}. Confira se há lançamento em duplicidade.` });
  }
  return alertas.sort((a, b) => (a.gravidade === b.gravidade ? 0 : a.gravidade === "alta" ? -1 : 1));
}
