import { chaveFornecedor } from "../components/AlertasVencimento";

export interface ContaAnalise { id: string; desc?: string; favorecido?: string; apelido?: string; value: unknown; vencimento?: string; status?: string; cat?: string; tenantId?: string }
export interface Destaque { id: string; tipo: "valor_alto" | "categoria_subiu" | "duplicada" | "atipico"; gravidade: "alta" | "media"; titulo: string; detalhe: string; valor: number }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: unknown) => Math.abs(Number(v) || 0);
const mediana = (l: number[]) => { const s = [...l].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dia = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : "");
const dias = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00`) - Date.parse(`${b}T12:00:00`)) / 86400000;
const chaveDaConta = (c: ContaAnalise) => `${c.tenantId || ""}|${chaveFornecedor(c.favorecido || c.apelido || c.desc || "") || String(c.favorecido || c.desc || "").toLowerCase().trim()}`;

/** Contas fora do padrão: valor muito acima do normal do fornecedor, categoria que disparou no mês, possíveis duplicadas. Funciona sem IA. */
export function analisarContas(contas: ContaAnalise[], hoje: string): { destaques: Destaque[]; resumo: string } {
  const validas = contas.filter((c) => num(c.value) > 0 && dia(c.vencimento));
  const destaques: Destaque[] = [];
  const marcado = new Set<string>();
  const add = (d: Destaque) => { if (marcado.has(`${d.id}:${d.tipo}`)) return; marcado.add(`${d.id}:${d.tipo}`); destaques.push(d); };

  // 1) Valor muito acima do normal do mesmo fornecedor (contas em aberto comparadas com o histórico, pago ou não).
  const porForn = new Map<string, ContaAnalise[]>();
  for (const c of validas) { const k = chaveDaConta(c); porForn.set(k, [...(porForn.get(k) || []), c]); }
  for (const c of validas.filter((x) => x.status !== "paid")) {
    const outras = (porForn.get(chaveDaConta(c)) || []).filter((o) => o.id !== c.id && dias(dia(o.vencimento), dia(c.vencimento)) <= 365);
    if (outras.length < 3) continue;
    const m = mediana(outras.map((o) => num(o.value)));
    const v = num(c.value);
    if (m > 0 && v > m * 1.4 && v - m > 50) {
      const pct = Math.round(((v - m) / m) * 100);
      add({ id: c.id, tipo: "valor_alto", gravidade: v >= m * 2 ? "alta" : "media", titulo: `${c.favorecido || c.desc}: ${pct}% acima do normal`, detalhe: `${brl(v)} com vencimento em ${dia(c.vencimento).split("-").reverse().join("/")}. O comum para este fornecedor é cerca de ${brl(m)} (${outras.length} contas anteriores).`, valor: v });
    }
  }

  // 2) Categoria que disparou no mês (comparada com a média dos 3 meses anteriores).
  const mes = (d: string) => d.slice(0, 7);
  const mesAtual = hoje.slice(0, 7);
  const anteriores = [1, 2, 3].map((n) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); });
  const porCat = new Map<string, { atual: number; ant: number[] }>();
  for (const c of validas) {
    const cat = String(c.cat || "Sem categoria"); const m = mes(dia(c.vencimento));
    const e = porCat.get(cat) || { atual: 0, ant: [0, 0, 0] };
    if (m === mesAtual) e.atual += num(c.value); const i = anteriores.indexOf(m); if (i >= 0) e.ant[i] += num(c.value);
    porCat.set(cat, e);
  }
  for (const [cat, e] of porCat) {
    const media = e.ant.reduce((s, v) => s + v, 0) / 3;
    if (media >= 300 && e.atual > media * 1.3) add({ id: `cat:${cat}`, tipo: "categoria_subiu", gravidade: e.atual > media * 1.8 ? "alta" : "media", titulo: `${cat}: ${Math.round(((e.atual - media) / media) * 100)}% acima da média`, detalhe: `${brl(e.atual)} neste mês, contra uma média de ${brl(media)} nos 3 meses anteriores.`, valor: e.atual });
  }

  // 3) Possível duplicada: mesmo fornecedor e mesmo valor em até 10 dias (uma delas em aberto).
  for (const lista of porForn.values()) {
    for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j];
      if (a.status === "paid" && b.status === "paid") continue;
      if (Math.abs(num(a.value) - num(b.value)) < 0.01 && dias(dia(a.vencimento), dia(b.vencimento)) <= 10) {
        const aberta = a.status !== "paid" ? a : b;
        add({ id: aberta.id, tipo: "duplicada", gravidade: "media", titulo: `Possível duplicada: ${aberta.favorecido || aberta.desc}`, detalhe: `Duas contas de ${brl(num(a.value))} do mesmo fornecedor com vencimentos em ${dia(a.vencimento).split("-").reverse().join("/")} e ${dia(b.vencimento).split("-").reverse().join("/")}.`, valor: num(aberta.value) });
      }
    }
  }

  // 4) Valor atípico no geral (muito acima do conjunto todo), se ainda não apareceu.
  const abertos = validas.filter((c) => c.status !== "paid");
  if (validas.length >= 20) {
    const v = validas.map((c) => num(c.value)); const med = mediana(v); const desvio = Math.sqrt(v.reduce((s, x) => s + (x - med) ** 2, 0) / v.length);
    for (const c of abertos) if (num(c.value) > med + 4 * desvio && num(c.value) > 1000 && !destaques.some((d) => d.id === c.id)) add({ id: c.id, tipo: "atipico", gravidade: "media", titulo: `Valor fora do padrão: ${c.favorecido || c.desc}`, detalhe: `${brl(num(c.value))} é muito maior que o normal das suas contas (mediana ${brl(med)}).`, valor: num(c.value) });
  }

  destaques.sort((a, b) => (a.gravidade === b.gravidade ? b.valor - a.valor : a.gravidade === "alta" ? -1 : 1));
  const resumo = destaques.length
    ? `${destaques.length} ponto(s) fora do padrão em ${abertos.length} conta(s) em aberto: ${destaques.slice(0, 3).map((d) => d.titulo).join("; ")}.`
    : `Nenhuma conta fora do padrão entre as ${abertos.length} em aberto.`;
  return { destaques, resumo };
}
