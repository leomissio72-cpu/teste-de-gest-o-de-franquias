import { CATALOGO, type IdRelatorio } from "./relatoriosCatalogo";
import type { RelatorioDados } from "./exportarRelatorio";
import { intervaloPeriodo } from "./periodoContas";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (d: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(String(d || "")) ? String(d).slice(0, 10).split("-").reverse().join("/") : String(d ?? ""));
const sem = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Prévia para o celular. Os totais usam o relatório completo. */
export function relatorioEmTexto(r: RelatorioDados, maxLinhas = 3): string {
  const partes = [r.titulo, [r.escopo, r.periodo, r.filtros].filter(Boolean).join(" · "), ""];
  for (const s of r.resumo) {
    const valor = s.tipo === "moeda" ? brl(Number(s.valor)) : s.tipo === "percentual" ? `${s.valor}%` : String(s.valor);
    partes.push(`${s.rotulo} · ${valor}`);
  }
  const indiceFav = r.colunas.findIndex(c => c.titulo === "Favorecido");
  const indiceDesc = r.colunas.findIndex(c => c.titulo === "Descrição");
  const indiceValor = r.colunas.findIndex(c => c.titulo === "Valor");
  const previa = r.linhas.slice(0, maxLinhas);
  if (previa.length) partes.push("", `Itens · ${previa.length} de ${r.linhas.length}`);
  for (const linha of previa) {
    const indices = indiceFav >= 0 && indiceValor >= 0
      ? [0, linha[indiceFav] ? indiceFav : indiceDesc, indiceValor]
      : linha.map((_, i) => i);
    const celulas = indices.filter(i => linha[i] != null && linha[i] !== "").map(i => {
      const tipo = r.colunas[i]?.tipo;
      if (tipo === "moeda") return brl(Number(linha[i]));
      if (tipo === "data") return data(linha[i]);
      const texto = String(linha[i]).replace(/\s+/g, " ").trim();
      return texto.length > 40 ? texto.slice(0, 39) + "…" : texto;
    });
    partes.push(celulas.join(" · "));
  }
  if (r.total && !r.resumo.some(s => /^total/i.test(s.rotulo))) {
    const valores = r.total.flatMap((v, i) => v == null || v === "" || /^total$/i.test(String(v)) ? [] :
      [r.colunas[i]?.tipo === "moeda" ? brl(Number(v)) : String(v)]);
    if (valores.length) partes.push(`Total · ${valores.join(" · ")}`);
  }
  if (r.linhas.length > previa.length) partes.push("", "Lista completa em PDF ou Excel na Central de Relatórios.");
  return partes.join("\n").slice(0, 3900);
}

const ATALHOS: Array<{ re: RegExp; id: IdRelatorio }> = [
  { re: /\bdre\b|resultado/, id: "dre" },
  { re: /fluxo/, id: "fluxo_diario" },
  { re: /categoria/, id: "despesas_categoria" },
  { re: /contas? pagas|pagas|pagamentos feitos/, id: "contas_pagas" },
  { re: /contas? a receber|receber/, id: "contas_receber" },
  { re: /contas? a pagar|vencimento|vencid|pendente/, id: "contas_pagar" },
  { re: /lancamento|entradas e saidas|extrato/, id: "lancamentos" },
  { re: /fechamento|caixa|vendas?/, id: "fechamento_caixa" },
  { re: /freelancer|reembolso|pessoas/, id: "pessoas" },
  { re: /notas?( fiscais?)?|nf-?e/, id: "notas" },
];

/** Entende "relatório de contas a pagar deste mês", "dre mês passado", "/relatorio vendas hoje". */
export function pedidoDeRelatorio(texto: string, hoje = new Date()): { id: IdRelatorio; inicio: string; fim: string; periodoNome: string } | null {
  const t = sem(texto).trim();
  const periodoDito = /hoje|ontem|semana|mes passado|mes anterior|este mes|deste mes|do mes|30 dias|tudo|todo o periodo|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro/.test(t);
  const quer = /^\/?relat[oó]rio|relatorio|\/rel\b|me (manda|envia|mande|envie)|baixar|gera(r)?\b/.test(t) || /^\/(dre|contas|vendas|fluxo|notas)\b/.test(t)
    // "dre mês passado", "contas a pagar esta semana": nome do relatório + período, sem pergunta.
    || (periodoDito && !/\?|quanto|quais|qual|como|tem\b|ha\b|existe/.test(t) && /^(dre|fluxo|contas? (a )?(pagar|receber)|contas? pagas|lancamentos|fechamento|vendas|notas?|freelancers?|reembolsos?|despesas)\b/.test(t));
  if (!quer) return null;
  const alvo = ATALHOS.find((a) => a.re.test(t));
  if (!alvo) return null;
  let periodo = "mes_atual"; let nome = "este mês";
  if (/hoje/.test(t)) { periodo = "hoje"; nome = "hoje"; }
  else if (/ontem/.test(t)) { periodo = "ontem"; nome = "ontem"; }
  else if (/semana/.test(t)) { periodo = "semana"; nome = "esta semana"; }
  else if (/mes passado|mes anterior/.test(t)) { periodo = "mes_passado"; nome = "mês passado"; }
  else if (/proximos? 30|30 dias/.test(t)) { periodo = "proximos_30"; nome = "próximos 30 dias"; }
  else if (/tudo|todo o periodo|geral/.test(t)) { periodo = "all"; nome = "todo o período"; }
  let faixa: { inicio?: string; fim?: string };
  // Mês pelo nome ("outubro", "relatório dre de março de 2026"): o mais recente que já começou.
  const MESES_N = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const mi = MESES_N.findIndex((n) => new RegExp(`\\b${n}\\b`).test(t));
  if (mi >= 0 && periodo === "mes_atual") {
    const anoDito = t.match(/\b(20\d{2})\b/);
    const ano = anoDito ? Number(anoDito[1]) : (mi > hoje.getMonth() ? hoje.getFullYear() - 1 : hoje.getFullYear());
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    return { id: alvo.id, inicio: iso(new Date(ano, mi, 1)), fim: iso(new Date(ano, mi + 1, 0)), periodoNome: `${MESES_N[mi].replace("marco", "março")}/${ano}` };
  }
  if (periodo === "mes_passado") { const d = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1); const f = new Date(hoje.getFullYear(), hoje.getMonth(), 0); const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; faixa = { inicio: iso(d), fim: iso(f) }; }
  else faixa = intervaloPeriodo(periodo, hoje);
  return { id: alvo.id, inicio: faixa.inicio || "", fim: faixa.fim || "", periodoNome: nome };
}

export const AJUDA_BOT = [
  "🤖 Sou o assistente do sistema de gestão. Pode perguntar em português, por exemplo:",
  "• quanto vendemos hoje?",
  "• quais contas vencem esta semana?",
  "• como está o CMV deste mês?",
  "• tem pedido para aprovar?",
  "",
  "Relatórios (chegam aqui em texto):",
  "• relatório de contas a pagar deste mês",
  "• dre mês passado · relatório de vendas hoje · fluxo de caixa esta semana",
  `• tipos: ${CATALOGO.map((c) => c.nome.toLowerCase()).join(", ")}`,
  "",
  "Comandos: /ajuda · /status (resumo do dia) · /relatorio <tipo> <período> · /meucodigo · /sair · /acessos (administrador)",
].join("\n");
