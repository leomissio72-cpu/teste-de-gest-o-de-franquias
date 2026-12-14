import type { BillItem, ManualEntry, NotaFiscal } from "../types";
import { classifyExpense, ROTULO_GRUPO } from "./calculations";
import { rotuloConta, quandoMarcou } from "./contas";
import type { Celula, RelatorioDados } from "./exportarRelatorio";
import { FORMAS_VENDA, resumoCaixa, type VendaDiaria } from "./vendas";
import { ROTULO_STATUS, type Solicitacao } from "./solicitacoes";
import { situacaoReceber, type ContaReceber } from "./contasReceber";

/** Dados que os relatórios usam (já é o que a pessoa enxerga). */
export interface FonteRelatorios {
  escopo: string;
  /** A unidade está na visão escolhida (unidade, franquia ou rede)? */
  noEscopo: (tenantId?: string) => boolean;
  nomeUnidade: (tenantId?: string) => string;
  inicio: string; // AAAA-MM-DD ("" = sem limite)
  fim: string;
  bills: BillItem[];
  lancamentos: ManualEntry[];
  vendas: VendaDiaria[];
  solicitacoes: Solicitacao[];
  notas: NotaFiscal[];
  contasReceber?: ContaReceber[];
}

export type IdRelatorio = "contas_receber" | "contas_pagar" | "contas_pagas" | "lancamentos" | "despesas_categoria" | "dre" | "fluxo_diario" | "fechamento_caixa" | "pessoas" | "notas";

export const CATALOGO: Array<{ id: IdRelatorio; nome: string; descricao: string; grupo: string }> = [
  { id: "dre", nome: "DRE gerencial", descricao: "Receita, CMV, CMO, impostos, despesas e resultado do período.", grupo: "Resultados" },
  { id: "fluxo_diario", nome: "Fluxo de caixa realizado", descricao: "Entradas, saídas e saldo de cada dia.", grupo: "Resultados" },
  { id: "despesas_categoria", nome: "Despesas por categoria", descricao: "Quanto foi gasto em cada categoria, com a classificação (CMV, CMO…).", grupo: "Resultados" },
  { id: "contas_pagar", nome: "Contas a pagar (por vencimento)", descricao: "Favorecido, descrição, vencimento, data do pagamento e situação.", grupo: "Contas" },
  { id: "contas_receber", nome: "Contas a receber", descricao: "De quem, quanto, quando e o que já foi recebido.", grupo: "Contas" },
  { id: "contas_pagas", nome: "Contas pagas (por data do pagamento)", descricao: "O que foi pago no período, quando e quem deu a baixa.", grupo: "Contas" },
  { id: "lancamentos", nome: "Lançamentos (entradas e saídas)", descricao: "Todos os lançamentos e o extrato conciliado do período.", grupo: "Movimento" },
  { id: "fechamento_caixa", nome: "Fechamento de caixa / vendas do dia", descricao: "Vendas por forma de pagamento e diferença do caixa.", grupo: "Movimento" },
  { id: "pessoas", nome: "Freelancers e reembolsos", descricao: "Pedidos, aprovações e pagamentos.", grupo: "Pessoas" },
  { id: "notas", nome: "Notas fiscais", descricao: "Notas do período, emitente, valor e situação.", grupo: "Fiscal" },
];

const noPeriodo = (d: string | undefined, f: FonteRelatorios) => {
  const x = String(d || "").slice(0, 10);
  if (!x) return false;
  return (!f.inicio || x >= f.inicio) && (!f.fim || x <= f.fim);
};
const r2 = (v: number) => Math.round(v * 100) / 100;
const soma = (xs: number[]) => r2(xs.reduce((t, x) => t + (Number(x) || 0), 0));
const periodoTexto = (f: FonteRelatorios) => (f.inicio || f.fim ? `${f.inicio ? f.inicio.split("-").reverse().join("/") : "início"} a ${f.fim ? f.fim.split("-").reverse().join("/") : "hoje"}` : "Todo o período");
const situacao = (b: BillItem, hoje: string) => (b.status === "paid" ? "Paga" : String(b.vencimento).slice(0, 10) < hoje ? "Vencida" : String(b.vencimento).slice(0, 10) === hoje ? "Vence hoje" : "A vencer");
const valorAbs = (e: ManualEntry) => Math.abs(Number(e.value) || 0);
const grupoDe = (e: ManualEntry) => classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc, dreGrupo: e.dreGrupo });

export function montarRelatorio(id: IdRelatorio, f: FonteRelatorios, hoje = new Date().toISOString().slice(0, 10)): RelatorioDados {
  const base = { escopo: f.escopo, periodo: periodoTexto(f) };
  const lanc = f.lancamentos.filter((e) => f.noEscopo(e.tenant) && noPeriodo(e.date, f) && !e.isIntercompany && !e.excludedFromDre);

  if (id === "contas_pagar" || id === "contas_pagas") {
    const pagas = id === "contas_pagas";
    const lista = f.bills.filter((b) => f.noEscopo(b.tenantId) && (pagas ? b.status === "paid" && noPeriodo(b.paidAt, f) : noPeriodo(b.vencimento, f)))
      .sort((a, b) => String(pagas ? a.paidAt : a.vencimento).localeCompare(String(pagas ? b.paidAt : b.vencimento)));
    const total = soma(lista.map((b) => b.value));
    const aberto = soma(lista.filter((b) => b.status !== "paid").map((b) => b.value));
    const vencido = soma(lista.filter((b) => b.status !== "paid" && String(b.vencimento).slice(0, 10) < hoje).map((b) => b.value));
    if (pagas) {
      return {
        ...base, titulo: "Contas pagas", filtros: "Pela data do pagamento",
        resumo: [{ rotulo: "Total pago", valor: total, tipo: "moeda", tom: "verde" }, { rotulo: "Contas pagas", valor: lista.length, tipo: "numero" }, { rotulo: "Pagas depois do vencimento", valor: lista.filter((b) => String(b.paidAt || "") > String(b.vencimento).slice(0, 10)).length, tipo: "numero", tom: "vermelho" }],
        colunas: [{ titulo: "Pago em", tipo: "data" }, { titulo: "Vencimento", tipo: "data" }, { titulo: "Favorecido", peso: 2.2 }, { titulo: "Descrição", peso: 2.2 }, { titulo: "Unidade", peso: 1.4 }, { titulo: "Categoria", peso: 1.6 }, { titulo: "Baixa registrada", peso: 1.6 }, { titulo: "Valor", tipo: "moeda" }],
        linhas: lista.map((b) => [b.paidAt, b.vencimento, b.favorecido || "", b.favorecido ? b.desc : rotuloConta(b), f.nomeUnidade(b.tenantId), b.cat, b.pagoPor === "conciliacao" ? "Extrato (conciliação)" : [quandoMarcou(b.baixaEm), b.baixaPor].filter(Boolean).join(" · ") || "Manual", b.value]),
        total: ["Total", "", "", "", "", "", "", total],
      };
    }
    return {
      ...base, titulo: "Contas a pagar", filtros: "Pela data de vencimento",
      resumo: [{ rotulo: "Total no período", valor: total, tipo: "moeda" }, { rotulo: "Em aberto", valor: aberto, tipo: "moeda", tom: "azul" }, { rotulo: "Vencido", valor: vencido, tipo: "moeda", tom: "vermelho" }, { rotulo: "Pago", valor: r2(total - aberto), tipo: "moeda", tom: "verde" }],
      colunas: [{ titulo: "Vencimento", tipo: "data" }, { titulo: "Pago em", tipo: "data" }, { titulo: "Favorecido", peso: 2.2 }, { titulo: "Descrição", peso: 2.2 }, { titulo: "Unidade", peso: 1.4 }, { titulo: "Categoria", peso: 1.6 }, { titulo: "Situação" }, { titulo: "Valor", tipo: "moeda" }],
      linhas: lista.map((b) => [b.vencimento, b.status === "paid" ? b.paidAt : "", b.favorecido || "", b.favorecido ? b.desc : rotuloConta(b), f.nomeUnidade(b.tenantId), b.cat, situacao(b, hoje), b.value]),
      total: ["Total", "", "", "", "", "", "", total],
    };
  }

  if (id === "contas_receber") {
    const lista = (f.contasReceber || []).filter((c) => f.noEscopo(c.tenantId) && c.status !== "cancelada" && noPeriodo(c.vencimento, f)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const total = soma(lista.map((c) => c.valor));
    const recebido = soma(lista.filter((c) => c.status === "recebida").map((c) => c.valorRecebido ?? c.valor));
    const atrasado = soma(lista.filter((c) => c.status === "aberta" && c.vencimento < hoje).map((c) => c.valor));
    return {
      ...base, titulo: "Contas a receber", filtros: "Pela data prevista do recebimento",
      resumo: [{ rotulo: "Total previsto", valor: total, tipo: "moeda" }, { rotulo: "Recebido", valor: recebido, tipo: "moeda", tom: "verde" }, { rotulo: "Em aberto", valor: soma(lista.filter((c) => c.status === "aberta").map((c) => c.valor)), tipo: "moeda", tom: "azul" }, { rotulo: "Atrasado", valor: atrasado, tipo: "moeda", tom: "vermelho" }],
      colunas: [{ titulo: "Previsto para", tipo: "data" }, { titulo: "Recebido em", tipo: "data" }, { titulo: "De quem", peso: 2.2 }, { titulo: "Descrição", peso: 2.2 }, { titulo: "Unidade", peso: 1.4 }, { titulo: "Categoria", peso: 1.6 }, { titulo: "Situação" }, { titulo: "Valor", tipo: "moeda" }],
      linhas: lista.map((c) => [c.vencimento, c.recebidoEm, c.cliente, c.descricao || "", f.nomeUnidade(c.tenantId), c.categoria || "", situacaoReceber(c, hoje), c.status === "recebida" ? c.valorRecebido ?? c.valor : c.valor]),
      total: ["Total", "", "", "", "", "", "", total],
    };
  }

  if (id === "lancamentos") {
    const lista = [...lanc].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const ent = soma(lista.filter((e) => e.type === "entrada").map(valorAbs));
    const sai = soma(lista.filter((e) => e.type !== "entrada").map(valorAbs));
    return {
      ...base, titulo: "Lançamentos",
      resumo: [{ rotulo: "Entradas", valor: ent, tipo: "moeda", tom: "verde" }, { rotulo: "Saídas", valor: sai, tipo: "moeda", tom: "vermelho" }, { rotulo: "Saldo", valor: r2(ent - sai), tipo: "moeda", tom: ent - sai < 0 ? "vermelho" : "azul" }, { rotulo: "Lançamentos", valor: lista.length, tipo: "numero" }],
      colunas: [{ titulo: "Data", tipo: "data" }, { titulo: "Tipo" }, { titulo: "Descrição", peso: 3 }, { titulo: "Unidade", peso: 1.4 }, { titulo: "Categoria", peso: 1.6 }, { titulo: "Classificação", peso: 1.3 }, { titulo: "Forma" }, { titulo: "Valor", tipo: "moeda" }],
      linhas: lista.map((e) => [e.date, e.type === "entrada" ? "Entrada" : "Saída", e.desc, f.nomeUnidade(e.tenant), e.catName, e.type === "entrada" ? "Receita" : ROTULO_GRUPO[grupoDe(e)], e.pay, e.type === "entrada" ? valorAbs(e) : -valorAbs(e)]),
      total: ["Saldo", "", "", "", "", "", "", r2(ent - sai)],
    };
  }

  if (id === "despesas_categoria") {
    const desp = lanc.filter((e) => e.type !== "entrada");
    const mapa = new Map<string, { cat: string; grupo: string; qtd: number; total: number }>();
    for (const e of desp) {
      const k = e.catName || "Sem categoria";
      const g = mapa.get(k) || { cat: k, grupo: ROTULO_GRUPO[grupoDe(e)], qtd: 0, total: 0 };
      g.qtd++; g.total = r2(g.total + valorAbs(e));
      mapa.set(k, g);
    }
    const total = soma(desp.map(valorAbs));
    const lista = [...mapa.values()].sort((a, b) => b.total - a.total);
    return {
      ...base, titulo: "Despesas por categoria",
      resumo: [{ rotulo: "Total de despesas", valor: total, tipo: "moeda", tom: "vermelho" }, { rotulo: "Categorias", valor: lista.length, tipo: "numero" }, { rotulo: "Maior categoria", valor: lista[0]?.cat || "—" }],
      colunas: [{ titulo: "Categoria", peso: 3 }, { titulo: "Classificação", peso: 1.6 }, { titulo: "Lançamentos", tipo: "numero" }, { titulo: "Total", tipo: "moeda" }, { titulo: "% do total", tipo: "percentual" }],
      linhas: lista.map((g) => [g.cat, g.grupo, g.qtd, g.total, total ? r2((g.total / total) * 100) : 0]),
      total: ["Total", "", desp.length, total, total ? 100 : 0],
    };
  }

  if (id === "dre") {
    const receita = soma(lanc.filter((e) => e.type === "entrada").map(valorAbs));
    const desp = lanc.filter((e) => e.type !== "entrada");
    const porGrupo = (g: string) => soma(desp.filter((e) => grupoDe(e) === g).map(valorAbs));
    const cmv = porGrupo("cmv"), cmo = porGrupo("cmo"), imp = porGrupo("imposto"), outras = porGrupo("outra");
    const bruto = r2(receita - cmv), resultado = r2(receita - cmv - cmo - imp - outras);
    const pct = (v: number) => (receita ? r2((v / receita) * 100) : null);
    const linhas: Celula[][] = [
      ["Receita (entradas)", receita, pct(receita)],
      ["(−) CMV — mercadorias e insumos", -cmv, pct(cmv)],
      ["= Lucro bruto", bruto, pct(bruto)],
      ["(−) CMO — mão de obra", -cmo, pct(cmo)],
      ["(−) Impostos", -imp, pct(imp)],
      ["(−) Despesas operacionais", -outras, pct(outras)],
    ];
    return {
      ...base, titulo: "DRE gerencial",
      resumo: [{ rotulo: "Receita", valor: receita, tipo: "moeda", tom: "verde" }, { rotulo: "CMV", valor: cmv, tipo: "moeda" }, { rotulo: "CMO", valor: cmo, tipo: "moeda" }, { rotulo: "Resultado", valor: resultado, tipo: "moeda", tom: resultado < 0 ? "vermelho" : "verde" }, { rotulo: "Margem", valor: pct(resultado) ?? 0, tipo: "percentual" }],
      colunas: [{ titulo: "Linha", peso: 4 }, { titulo: "Valor", tipo: "moeda" }, { titulo: "% da receita", tipo: "percentual" }],
      linhas,
      total: ["= Resultado do período", resultado, pct(resultado)],
      observacao: "Pelo realizado: entradas e saídas lançadas ou conciliadas no período (transferências entre contas próprias ficam de fora).",
    };
  }

  if (id === "fluxo_diario") {
    const dias = new Map<string, { e: number; s: number }>();
    for (const e of lanc) {
      const d = String(e.date).slice(0, 10);
      const x = dias.get(d) || { e: 0, s: 0 };
      if (e.type === "entrada") x.e = r2(x.e + valorAbs(e)); else x.s = r2(x.s + valorAbs(e));
      dias.set(d, x);
    }
    let acc = 0;
    const lista = [...dias.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, x]) => { acc = r2(acc + x.e - x.s); return [d, x.e, x.s, r2(x.e - x.s), acc] as Celula[]; });
    const ent = soma([...dias.values()].map((x) => x.e)), sai = soma([...dias.values()].map((x) => x.s));
    return {
      ...base, titulo: "Fluxo de caixa realizado",
      resumo: [{ rotulo: "Entradas", valor: ent, tipo: "moeda", tom: "verde" }, { rotulo: "Saídas", valor: sai, tipo: "moeda", tom: "vermelho" }, { rotulo: "Saldo do período", valor: r2(ent - sai), tipo: "moeda", tom: ent - sai < 0 ? "vermelho" : "azul" }, { rotulo: "Dias com movimento", valor: lista.length, tipo: "numero" }],
      colunas: [{ titulo: "Dia", tipo: "data" }, { titulo: "Entradas", tipo: "moeda" }, { titulo: "Saídas", tipo: "moeda" }, { titulo: "Saldo do dia", tipo: "moeda" }, { titulo: "Acumulado", tipo: "moeda" }],
      linhas: lista,
      total: ["Total", ent, sai, r2(ent - sai), r2(ent - sai)],
    };
  }

  if (id === "fechamento_caixa") {
    const lista = f.vendas.filter((v) => f.noEscopo(v.tenantId) && noPeriodo(v.data, f)).sort((a, b) => a.data.localeCompare(b.data));
    const val = (v: VendaDiaria, k: string) => Number((v.valores as any)?.[k]) || 0;
    const quebra = (v: VendaDiaria) => (v.caixa ? resumoCaixa(val(v, "dinheiro"), v.caixa).diferenca ?? null : null);
    const total = soma(lista.map((v) => v.total));
    const quebras = lista.map(quebra).filter((x): x is number => x != null && Math.abs(x) >= 1);
    return {
      ...base, titulo: "Fechamento de caixa",
      resumo: [{ rotulo: "Vendas no período", valor: total, tipo: "moeda", tom: "verde" }, { rotulo: "Dias lançados", valor: lista.length, tipo: "numero" }, { rotulo: "Média por dia", valor: lista.length ? r2(total / lista.length) : 0, tipo: "moeda" }, { rotulo: "Dias com quebra de caixa", valor: quebras.length, tipo: "numero", tom: quebras.length ? "vermelho" : "verde" }],
      colunas: [{ titulo: "Dia", tipo: "data" }, { titulo: "Unidade", peso: 1.4 }, ...FORMAS_VENDA.map((x) => ({ titulo: x.nome.replace(" (iFood etc.)", "").replace("Vale-refeição / voucher", "Vale"), tipo: "moeda" as const })), { titulo: "Total", tipo: "moeda" }, { titulo: "Dif. do caixa", tipo: "moeda" }],
      linhas: lista.map((v) => [v.data, f.nomeUnidade(v.tenantId), ...FORMAS_VENDA.map((x) => val(v, x.id)), v.total, quebra(v)]),
      total: ["Total", "", ...FORMAS_VENDA.map((x) => soma(lista.map((v) => val(v, x.id)))), total, soma(quebras)],
    };
  }

  if (id === "pessoas") {
    const lista = f.solicitacoes.filter((s) => f.noEscopo(s.tenantId) && noPeriodo(s.criadoEm, f)).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
    const por = (st: string) => soma(lista.filter((s) => s.status === st).map((s) => s.valor));
    return {
      ...base, titulo: "Freelancers e reembolsos",
      resumo: [{ rotulo: "Pedidos", valor: lista.length, tipo: "numero" }, { rotulo: "Aguardando aprovação", valor: por("aguardando_aprovacao"), tipo: "moeda", tom: "azul" }, { rotulo: "Aprovado a pagar", valor: por("aprovado"), tipo: "moeda" }, { rotulo: "Pago", valor: por("pago"), tipo: "moeda", tom: "verde" }],
      colunas: [{ titulo: "Pedido em", tipo: "data" }, { titulo: "Tipo" }, { titulo: "Unidade", peso: 1.4 }, { titulo: "Descrição", peso: 3 }, { titulo: "Quem pediu", peso: 1.4 }, { titulo: "Situação", peso: 1.6 }, { titulo: "Aprovado em", tipo: "data" }, { titulo: "Pago em", tipo: "data" }, { titulo: "Valor", tipo: "moeda" }],
      linhas: lista.map((s) => [s.criadoEm.slice(0, 10), s.tipo === "freelancer" ? "Freelancer" : "Reembolso", f.nomeUnidade(s.tenantId), s.descricao, s.solicitante, ROTULO_STATUS[s.status], s.aprovadoEm?.slice(0, 10), s.pagoEm?.slice(0, 10), s.valor]),
      total: ["Total", "", "", "", "", "", "", "", soma(lista.map((s) => s.valor))],
    };
  }

  // notas
  const lista = f.notas.filter((n) => f.noEscopo(n.tenantId) && noPeriodo(n.dataEmissao, f)).sort((a, b) => String(a.dataEmissao).localeCompare(String(b.dataEmissao)));
  const total = soma(lista.map((n) => n.valor));
  return {
    ...base, titulo: "Notas fiscais",
    resumo: [{ rotulo: "Valor das notas", valor: total, tipo: "moeda" }, { rotulo: "Notas", valor: lista.length, tipo: "numero" }, { rotulo: "Emitentes", valor: new Set(lista.map((n) => n.cnpjEmitente)).size, tipo: "numero" }],
    colunas: [{ titulo: "Emissão", tipo: "data" }, { titulo: "Número" }, { titulo: "Emitente", peso: 3 }, { titulo: "CNPJ emitente", peso: 1.6 }, { titulo: "Unidade", peso: 1.4 }, { titulo: "Situação" }, { titulo: "Custo" }, { titulo: "Valor", tipo: "moeda" }],
    linhas: lista.map((n) => [n.dataEmissao, `${n.numero}${n.serie ? `/${n.serie}` : ""}`, n.nomeEmitente, n.cnpjEmitente, f.nomeUnidade(n.tenantId), String(n.status), n.tipoCusto ? n.tipoCusto.toUpperCase() : "", n.valor]),
    total: ["Total", "", "", "", "", "", "", total],
  };
}
