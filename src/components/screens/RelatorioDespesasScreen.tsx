import React, { useMemo, useState } from "react";
import { marcarPaga as marcarContaPaga, rotuloConta } from "../../utils/contas";
import { AlertTriangle, CheckCircle2, Clock, FileDown, FileSpreadsheet, MessageCircle, Search, Wallet, X } from "lucide-react";
import toast from "react-hot-toast";
import type { BillItem, Business, FranchiseUnit, ManualEntry } from "../../types";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { baixarExcelVencimentos, baixarPdfVencimentos, situacaoVencimento, type CabecalhoVencimento, type LinhaVencimento } from "../../utils/relatorioVencimentos";
import { isIntercompanyEntry } from "../../utils/intercompany";
import { GRUPOS_DRE, ROTULO_GRUPO, classifyExpense } from "../../utils/calculations";
import { DateMultiFilter } from "../DateMultiFilter";
import { FiltroCategoria, PeriodoRapido, naCategoria, rotuloCategorias } from "../comum/FiltroPeriodoCategoria";
import { useGlobalDateFilter, dataNoPeriodo, descreverPeriodo } from "../DateFilterContext";
import { ExportBar, ColunaExport } from "../ExportBar";
import { CentralAlertasVencimento, FaixaAlertaVencimentos, TITULO_CARTAO, calcularAlertas, cartaoDaConta, type Cartao } from "../AlertasVencimento";

interface Props {
  currentTenantId: string;
  /** Franquia (marca) escolhida no menu; "all" = rede toda. */
  currentBusinessId?: string;
  businesses?: Business[];
  franchises: FranchiseUnit[];
  bills: BillItem[];
  manualEntries: ManualEntry[];
  onSaveBills?: (bills: BillItem[]) => Promise<void>;
}

type Situacao = "vencida" | "vence7" | "no_prazo" | "paga";
interface Linha {
  id: string;
  origem: "Conta a pagar" | "Despesa lançada";
  descricao: string;
  loja: string;
  categoria: string;
  vencimento: string;
  valor: number;
  forma: string;
  situacao: Situacao;
  diasAtraso: number;
  fornecedor: string;
  pagamento: string;
}

const ROTULO: Record<Situacao, { texto: string; cls: string }> = {
  vencida: { texto: "Vencida", cls: "bg-red-50 text-red-700 border-red-200" },
  vence7: { texto: "Vence em até 7 dias", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  no_prazo: { texto: "No prazo", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  paga: { texto: "Paga", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};
const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d || "—");
const hojeIso = () => new Date().toISOString().slice(0, 10);

function situacaoDaConta(b: BillItem): { s: Situacao; dias: number } {
  if (b.status === "paid") return { s: "paga", dias: 0 };
  const hoje = Date.parse(hojeIso());
  const venc = Date.parse(String(b.vencimento || "").slice(0, 10));
  if (!Number.isFinite(venc)) return { s: "no_prazo", dias: 0 };
  const dias = Math.round((hoje - venc) / 86400000);
  if (dias > 0) return { s: "vencida", dias };
  return { s: dias >= -7 ? "vence7" : "no_prazo", dias };
}

export const RelatorioDespesasScreen: React.FC<Props> = ({ currentTenantId, currentBusinessId = "all", businesses = [], franchises, bills, manualEntries, onSaveBills }) => {
  // O que o menu está mostrando: unidade, franquia (todas as unidades dela) ou a rede toda.
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const [datas, setDatas] = useGlobalDateFilter();
  const [situacao, setSituacao] = useState<"todas" | "aberto" | "vencida" | "no_prazo" | "paga">("todas");
  const [incluirLancadas, setIncluirLancadas] = useState(true);
  const [categoria, setCategoria] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [visao, setVisao] = useState<"alertas" | "lista" | "linha">(() => {
    try { const v = sessionStorage.getItem("abrir_relatorio_despesas"); sessionStorage.removeItem("abrir_relatorio_despesas"); if (v === "lista" || v === "linha") return v; } catch {}
    return "alertas";
  });
  const contasNoEscopo = useMemo(() => bills.filter((b) => noEscopo(b.tenantId, escopo, franchises)), [bills, escopo, franchises]);
  const alertas = useMemo(() => calcularAlertas(contasNoEscopo, franchises, "dono"), [contasNoEscopo, franchises]);
  const marcarPaga = onSaveBills ? async (conta: BillItem) => {
    await onSaveBills(bills.map((b) => (b.id === conta.id ? marcarContaPaga(b, new Date().toISOString().slice(0, 10)) : b)));
    toast.success(`"${rotuloConta(conta)}" marcada como paga.`);
  } : undefined;
  // Contas já pagas (cartão "Pagas"): dá para voltar para "em aberto" ou editar.
  const pagas = useMemo(() => contasNoEscopo.filter((b) => b.status === "paid").map((b) => ({ conta: b, loja: franchises.find((f) => f.id === b.tenantId)?.name || "Matriz" })), [contasNoEscopo, franchises]);
  const reabrir = onSaveBills ? async (conta: BillItem) => {
    const aviso = conta.pagoPor === "conciliacao"
      ? `Voltar "${rotuloConta(conta)}" para em aberto?\n\nEla foi paga pela conciliação: o lançamento do extrato continua no sistema.`
      : `Voltar "${rotuloConta(conta)}" para em aberto?\n\nA saída que o pagamento gerou nos indicadores sai junto.`;
    if (!window.confirm(aviso)) throw new Error("cancelado");
    await onSaveBills(bills.map((b) => {
      if (b.id !== conta.id) return b;
      const { paidAt, pagoPor, baixaEm, baixaPor, ...resto } = b;
      void paidAt; void pagoPor; void baixaEm; void baixaPor;
      return { ...resto, status: "open" as const };
    }));
    toast.success(`"${rotuloConta(conta)}" voltou para em aberto.`);
  } : undefined;
  const [editando, setEditando] = useState<BillItem | null>(null);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const categoriasConhecidas = useMemo(() => Array.from(new Set(bills.map((b) => b.cat).filter(Boolean))).sort(), [bills]);
  const formasConhecidas = useMemo(() => Array.from(new Set(["Boleto", "Pix", "Cartão", "Transferência", "Dinheiro", ...bills.map((b) => b.payMethod).filter(Boolean)])), [bills]);
  const salvarEdicao = async () => {
    if (!editando || !onSaveBills) return;
    const valor = Number(String(editando.value).replace(",", "."));
    if (!editando.desc?.trim()) { toast.error("Informe a descrição."); return; }
    if (!(valor > 0)) { toast.error("Informe um valor maior que zero."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(editando.vencimento || ""))) { toast.error("Informe o vencimento."); return; }
    if (!franchises.some((f) => f.id === editando.tenantId)) { toast.error("Escolha a unidade da conta."); return; }
    if (editando.status === "paid" && !/^\d{4}-\d{2}-\d{2}$/.test(String(editando.paidAt || ""))) { toast.error("Informe a data do pagamento."); return; }
    const final: BillItem = (() => {
      const base = { ...editando, ...(editando.favorecido != null ? { favorecido: editando.favorecido.trim() } : {}), desc: editando.desc.trim(), value: valor };
      if (base.status === "paid") return { ...base, pagoPor: base.pagoPor || "manual", ...(base.baixaEm ? {} : { baixaEm: new Date().toISOString() }) };
      const { paidAt, pagoPor, baixaEm, baixaPor, ...resto } = base;
      void paidAt; void pagoPor; void baixaEm; void baixaPor;
      return { ...resto, status: "open" as const };
    })();
    setSalvandoEdicao(true);
    try {
      await onSaveBills(bills.map((b) => (b.id === final.id ? final : b)));
      toast.success("Conta atualizada.");
      setEditando(null);
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível salvar. Nada foi alterado.");
    } finally { setSalvandoEdicao(false); }
  };
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const nomeLoja = (id?: string) => franchises.find((f) => f.id === id)?.name || (id === "dono" || !id ? "Matriz" : businesses.some((b) => b.id === id) ? "Sem unidade definida" : id);

  const todas = useMemo<Linha[]>(() => {
    const contas = contasNoEscopo
      .map((b) => {
        const { s, dias } = situacaoDaConta(b);
        return { id: b.id, origem: "Conta a pagar" as const, descricao: rotuloConta(b), loja: nomeLoja(b.tenantId), categoria: b.cat || "Sem categoria", vencimento: String(b.vencimento || "").slice(0, 10), valor: Number(b.value) || 0, forma: b.payMethod || "", situacao: s, diasAtraso: Math.max(0, dias), fornecedor: b.apelido || "", pagamento: b.status === "paid" ? br(b.paidAt || "") || "-" : "-" };
      });
    const lancadas = incluirLancadas
      ? manualEntries
          // A saída gerada pelo pagamento de uma conta (billId) já é a própria conta paga: não conta duas vezes.
          .filter((e) => e.type === "despesa" && !e.billId && !isIntercompanyEntry(e) && noEscopo(e.tenant, escopo, franchises))
          .map((e) => ({ id: e.id, origem: "Despesa lançada" as const, descricao: e.desc || "", loja: nomeLoja(e.tenant), categoria: e.catName || "Sem categoria", vencimento: String(e.date || "").slice(0, 10), valor: Number(e.value) || 0, forma: e.pay || "", situacao: "paga" as Situacao, diasAtraso: 0, fornecedor: (e as any).apelido || "", pagamento: br(String(e.date || "")) }))
      : [];
    return [...contas, ...lancadas].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contasNoEscopo, manualEntries, escopo, franchises, incluirLancadas]);

  const categorias = useMemo(() => Array.from(new Set(todas.map((l) => l.categoria))).sort(), [todas]);
  // Busca, situação e categoria (valem para tudo); o período vale para Lista e Linha do tempo.
  const passaFiltros = (l: Linha) => {
    if (situacao === "aberto" && l.situacao === "paga") return false;
    if (situacao === "vencida" && l.situacao !== "vencida") return false;
    if (situacao === "no_prazo" && !(l.situacao === "no_prazo" || l.situacao === "vence7")) return false;
    if (situacao === "paga" && l.situacao !== "paga") return false;
    if (!naCategoria(categoria, l.categoria)) return false;
    if (busca && ![l.descricao, l.loja, l.categoria, l.forma].some((v) => v.toLowerCase().includes(busca.toLowerCase()))) return false;
    return true;
  };
  const linhas = todas.filter((l) => dataNoPeriodo(l.vencimento, datas) && passaFiltros(l));
  // Na visão Alertas (farol), o PDF/Excel leva só os cartões ligados em "Mostrar cartões" (o farol não depende do período).
  const [cartoes, setCartoes] = useState<Cartao[] | null>(null);
  const peloFarol = visao === "alertas" && cartoes !== null;
  const linhasRelatorio = peloFarol
    ? todas.filter((l) => { const c = cartaoDaConta(l.vencimento, l.situacao === "paga"); return c !== null && cartoes!.includes(c) && passaFiltros(l); })
    : linhas;

  const soma = (f: (l: Linha) => boolean) => linhas.filter(f).reduce((s, l) => s + l.valor, 0);
  const conta = (f: (l: Linha) => boolean) => linhas.filter(f).length;
  const resumo = {
    vencidas: { v: soma((l) => l.situacao === "vencida"), n: conta((l) => l.situacao === "vencida") },
    vence7: { v: soma((l) => l.situacao === "vence7"), n: conta((l) => l.situacao === "vence7") },
    noPrazo: { v: soma((l) => l.situacao === "no_prazo"), n: conta((l) => l.situacao === "no_prazo") },
    pagas: { v: soma((l) => l.situacao === "paga"), n: conta((l) => l.situacao === "paga") },
    total: soma(() => true),
  };
  const emAberto = resumo.vencidas.v + resumo.vence7.v + resumo.noPrazo.v;
  const porCategoria = Object.entries(linhas.reduce<Record<string, number>>((acc, l) => { acc[l.categoria] = (acc[l.categoria] || 0) + l.valor; return acc; }, {})).sort((a, b) => b[1] - a[1]);

  const colunas: ColunaExport<Linha>[] = [
    { titulo: "Vencimento", valor: (l) => br(l.vencimento) },
    { titulo: "Descrição", valor: (l) => l.descricao },
    { titulo: "Loja", valor: (l) => l.loja },
    { titulo: "Categoria", valor: (l) => l.categoria },
    { titulo: "Origem", valor: (l) => l.origem },
    { titulo: "Forma de pagamento", valor: (l) => l.forma },
    { titulo: "Situação", valor: (l) => ROTULO[l.situacao].texto + (l.diasAtraso ? ` (${l.diasAtraso} dia(s) de atraso)` : "") },
    { titulo: "Valor", valor: (l) => l.valor, numero: true },
  ];

  // ── PDF e Excel no modelo "Relatório de Extrato de Vencimentos" (seguem os filtros da tela) ──
  const [gerando, setGerando] = useState<"" | "pdf" | "xlsx">("");
  const textoFiltro = () => {
    const partes: string[] = [];
    partes.push({ todas: "Todos os lançamentos", aberto: "Em aberto", vencida: "Vencidas", no_prazo: "No prazo", paga: "Pagas" }[situacao]);
    if (categoria.length) partes.push(`Categoria: ${rotuloCategorias(categoria)}`);
    if (busca) partes.push(`Busca: "${busca}"`);
    if (!incluirLancadas) partes.push("Só contas a pagar");
    if (peloFarol) partes.push(`Cartões: ${cartoes!.map((c) => TITULO_CARTAO[c]).join(", ") || "nenhum"}`, `Farol a partir de ${new Date().toLocaleDateString("pt-BR")}`);
    else partes.push(`Período: ${descreverPeriodo(datas)}`);
    return partes.join(" · ");
  };
  const montarRelatorio = (): { cab: CabecalhoVencimento; itens: LinhaVencimento[] } => {
    const empresa = escopo.unidade ? (businesses.find((b) => b.id === escopo.unidade?.businessId)?.name || escopo.unidade.name)
      : escopo.marcaId ? (businesses.find((b) => b.id === escopo.marcaId)?.name || escopo.marcaId) : "Rede";
    const escopoTxt = escopo.unidade ? `${empresa} - ${escopo.unidade.name}` : `${empresa} - Todas as Unidades e Filiais`;
    const itens: LinhaVencimento[] = linhasRelatorio.map((l) => ({
      vencimento: l.vencimento,
      unidade: l.loja,
      pagamento: l.pagamento,
      descricao: l.descricao,
      forma: l.forma || "-",
      categoria: l.categoria,
      valor: l.valor,
      aPagar: l.situacao === "paga" ? 0 : l.valor,
      situacao: situacaoVencimento(l.vencimento, l.situacao === "paga"),
    }));
    const vencs = itens.map((i) => i.vencimento).filter(Boolean).sort();
    const periodo = peloFarol ? { inicio: vencs[0], fim: vencs[vencs.length - 1] } : { inicio: datas.inicio, fim: datas.fim };
    return { cab: { empresa, escopo: escopoTxt, ...periodo, filtro: textoFiltro() }, itens };
  };
  const baixarRelatorio = async (tipo: "pdf" | "xlsx") => {
    if (!linhasRelatorio.length) { toast.error(peloFarol ? "Nenhuma conta nos cartões escolhidos. Ligue um cartão em \"Mostrar cartões\"." : "Nada para exportar com esses filtros."); return; }
    setGerando(tipo);
    try {
      const { cab, itens } = montarRelatorio();
      if (tipo === "pdf") await baixarPdfVencimentos(cab, itens, `relatorio_vencimentos_${cab.empresa}`);
      else await baixarExcelVencimentos(cab, itens, `relatorio_vencimentos_${cab.empresa}`);
      toast.success(tipo === "pdf" ? "PDF baixado." : "Excel baixado.");
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível gerar o arquivo.");
    } finally {
      setGerando("");
    }
  };

  // ── Linha do tempo: saídas por dia de vencimento ─────────────────────────
  const hoje = hojeIso();
  const dias = useMemo(() => {
    const mapa = new Map<string, { aPagar: number; pago: number; itens: Linha[] }>();
    linhas.forEach((l) => {
      if (!l.vencimento) return;
      const d = mapa.get(l.vencimento) || { aPagar: 0, pago: 0, itens: [] };
      if (l.situacao === "paga") d.pago += l.valor; else d.aPagar += l.valor;
      d.itens.push(l);
      mapa.set(l.vencimento, d);
    });
    let acumulado = 0;
    return Array.from(mapa.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([data, d]) => {
      const total = d.aPagar + d.pago;
      acumulado += total;
      return { data, ...d, total, acumulado };
    });
  }, [linhas]);
  const maiorDia = Math.max(1, ...dias.map((d) => d.total));
  // Gráfico em dias corridos (até ~3 meses), para os intervalos sem saída aparecerem.
  const diasGrafico = useMemo(() => {
    if (!dias.length) return [];
    const ini = Date.parse(`${dias[0].data}T12:00:00`);
    const fim = Date.parse(`${dias[dias.length - 1].data}T12:00:00`);
    const total = Math.round((fim - ini) / 86400000) + 1;
    if (total > 92) return dias;
    const porData = new Map(dias.map((d) => [d.data, d]));
    return Array.from({ length: total }, (_, i) => {
      const iso = new Date(ini + i * 86400000).toISOString().slice(0, 10);
      return porData.get(iso) || { data: iso, aPagar: 0, pago: 0, itens: [] as Linha[], total: 0, acumulado: 0 };
    });
  }, [dias]);
  const semana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const diaSemana = (iso: string) => semana[new Date(`${iso}T12:00:00`).getDay()];
  const colunasDias: ColunaExport<(typeof dias)[number]>[] = [
    { titulo: "Data", valor: (d) => br(d.data) },
    { titulo: "Dia", valor: (d) => diaSemana(d.data) },
    { titulo: "A pagar", valor: (d) => d.aPagar, numero: true },
    { titulo: "Pago", valor: (d) => d.pago, numero: true },
    { titulo: "Total do dia", valor: (d) => d.total, numero: true },
    { titulo: "Acumulado", valor: (d) => d.acumulado, numero: true },
    { titulo: "Itens", valor: (d) => d.itens.map((i) => `${i.descricao} (${brl(i.valor)})`).join(" / ") },
  ];

  const copiarWhatsApp = async () => {
    const vencidas = linhas.filter((l) => l.situacao === "vencida").slice(0, 15);
    const proximas = linhas.filter((l) => l.situacao === "vence7").slice(0, 15);
    const item = (l: Linha) => `• ${br(l.vencimento)} · ${l.descricao} · ${l.loja} · ${brl(l.valor)}`;
    const texto = [
      `*Relatório de Despesas* — ${descreverPeriodo(datas)}`,
      "",
      `🔴 Vencidas: ${brl(resumo.vencidas.v)} (${resumo.vencidas.n})`,
      `🟡 Vencem em 7 dias: ${brl(resumo.vence7.v)} (${resumo.vence7.n})`,
      `🔵 No prazo: ${brl(resumo.noPrazo.v)} (${resumo.noPrazo.n})`,
      `🟢 Pagas: ${brl(resumo.pagas.v)} (${resumo.pagas.n})`,
      `*Total em aberto: ${brl(emAberto)}*`,
      ...(vencidas.length ? ["", "*Vencidas:*", ...vencidas.map(item)] : []),
      ...(proximas.length ? ["", "*Vencem nos próximos 7 dias:*", ...proximas.map(item)] : []),
    ].join("\n");
    try { await navigator.clipboard.writeText(texto); toast.success("Resumo copiado. Cole no WhatsApp."); } catch { window.prompt("Copie o resumo:", texto); }
  };

  const card = "rounded-2xl border border-[#e5eaf1] bg-white shadow-xs";
  const sel = "rounded-xl border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-semibold text-[#152238]";

  return (
    <div className="space-y-4">
      <FaixaAlertaVencimentos alertas={alertas} onVerCentral={visao === "alertas" ? undefined : () => setVisao("alertas")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { l: "Vencidas", v: resumo.vencidas, c: "text-red-600", i: <AlertTriangle className="h-4 w-4" /> },
          { l: "Vencem em 7 dias", v: resumo.vence7, c: "text-amber-700", i: <Clock className="h-4 w-4" /> },
          { l: "No prazo", v: resumo.noPrazo, c: "text-sky-700", i: <Clock className="h-4 w-4" /> },
          { l: "Pagas", v: resumo.pagas, c: "text-emerald-700", i: <CheckCircle2 className="h-4 w-4" /> },
        ].map((k) => (
          <button key={k.l} type="button" onClick={() => setSituacao(k.l === "Vencidas" ? "vencida" : k.l === "Pagas" ? "paga" : "no_prazo")} className={`${card} px-4 py-3 text-left hover:border-[#3c63da]`}>
            <p className={`flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest ${k.c}`}>{k.i}{k.l}</p>
            <p className={`mt-1 text-lg font-black ${k.c}`}>{brl(k.v.v)}</p>
            <p className="text-[10px] text-[#8ea1be]">{k.v.n} item(ns)</p>
          </button>
        ))}
        <div className={`${card} border-[#3c63da] bg-[#eff4ff] px-4 py-3`}>
          <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#3c63da]"><Wallet className="h-4 w-4" />Total em aberto</p>
          <p className="mt-1 text-lg font-black text-[#152238]">{brl(emAberto)}</p>
          <p className="text-[10px] text-[#8ea1be]">de {brl(resumo.total)} no período</p>
        </div>
      </div>

      <div className={`${card} space-y-3 p-4`}>
        <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#8ea1be]">Período de vencimento · vale para todo o sistema</p>
        <div className="mb-2"><PeriodoRapido selection={datas} onChange={setDatas} /></div>
        <DateMultiFilter selection={datas} onChange={setDatas} />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94a3b8]" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por descrição, loja, categoria..." className={`${sel} w-full pl-9`} />
          </div>
          <select value={situacao} onChange={(e) => setSituacao(e.target.value as any)} className={sel} aria-label="Situação">
            <option value="todas">Todas as situações</option>
            <option value="aberto">Em aberto + vencidas</option>
            <option value="vencida">Só vencidas</option>
            <option value="no_prazo">Só no prazo</option>
            <option value="paga">Só pagas</option>
          </select>
          <FiltroCategoria valor={categoria} onChange={setCategoria} categorias={categorias} />
          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#4b5e7a]"><input type="checkbox" checked={incluirLancadas} onChange={(e) => setIncluirLancadas(e.target.checked)} /> Incluir despesas já lançadas</label>
          {(busca || situacao !== "todas" || categoria.length > 0) && <button onClick={() => { setBusca(""); setSituacao("todas"); setCategoria([]); }} className="flex items-center gap-1 text-xs text-[#94a3b8] hover:text-red-500"><X className="h-3.5 w-3.5" /> Limpar</button>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={copiarWhatsApp} className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"><MessageCircle className="h-3.5 w-3.5" /> Resumo para WhatsApp</button>
          <div className="mr-auto flex gap-1">
            {([["alertas", "Alertas (farol)"], ["lista", "Lista"], ["linha", "Linha do tempo (dia a dia)"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setVisao(k)} className={`rounded-xl px-3 py-2 text-xs font-bold ${visao === k ? "bg-[#3c63da] text-white" : "border border-[#e5eaf1] bg-white text-[#4b5e7a]"}`}>{l}</button>
            ))}
          </div>
          {/* PDF e Excel sempre à vista, em qualquer visão (alertas, lista ou linha do tempo), com os filtros aplicados. */}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void baixarRelatorio("pdf")} disabled={!!gerando} className="flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50" title="Baixar PDF no modelo Relatório de Extrato de Vencimentos, com os filtros aplicados">
              <FileDown className="h-3.5 w-3.5" /> {gerando === "pdf" ? "Gerando…" : "Baixar PDF"}
            </button>
            <button type="button" onClick={() => void baixarRelatorio("xlsx")} disabled={!!gerando} className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50" title="Baixar Excel com as mesmas colunas do PDF, com os filtros aplicados">
              <FileSpreadsheet className="h-3.5 w-3.5" /> {gerando === "xlsx" ? "Gerando…" : "Baixar Excel"}
            </button>
            {visao === "linha" && <ExportBar nome="Fluxo de saídas dia a dia" subtitulo={`Período: ${descreverPeriodo(datas)} · Total: ${brl(resumo.total)}`} colunas={colunasDias} linhas={dias} />}
          </div>
        </div>
      </div>

      {visao === "alertas" && (
        <div className="space-y-2">
          <p className="px-1 text-[11px] text-[#69778c]">Farol das contas em aberto a partir de hoje ({new Date().toLocaleDateString("pt-BR")}), em ordem de urgência. Segue o filtro lateral; não depende do período escolhido acima. O PDF e o Excel levam só os cartões ligados em "Mostrar cartões" (e a busca, situação e categoria escolhidas).</p>
          <CentralAlertasVencimento alertas={alertas} onMarcarPaga={marcarPaga} pagas={pagas} onReabrir={reabrir} onEditar={onSaveBills ? (c) => setEditando({ ...c }) : undefined} onCartoesVisiveis={setCartoes} />
        </div>
      )}

      {visao === "linha" && (
        <div className="space-y-4">
          <div className={`${card} p-4`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-[#152238]">Saídas de caixa por dia de vencimento</h4>
              <div className="flex items-center gap-3 text-[10px] font-bold text-[#69778c]">
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#3c63da]" /> a pagar</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> atrasado</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> pago</span>
              </div>
            </div>
            {dias.length === 0 ? <p className="py-10 text-center text-xs text-[#94a3b8]">Nenhuma saída no período e filtros escolhidos.</p> : (
              <div className="overflow-x-auto">
                <div className="flex h-56 min-w-full items-end gap-1.5 border-b border-[#e5eaf1] pb-1" style={{ minWidth: `${diasGrafico.length * 22}px` }}>
                  {diasGrafico.map((d) => {
                    const atrasado = d.data < hoje && d.aPagar > 0;
                    return (
                      <button key={d.data} type="button" disabled={!d.total} onClick={() => setDiaAberto(diaAberto === d.data ? null : d.data)} title={d.total ? `${br(d.data)} · a pagar ${brl(d.aPagar)} · pago ${brl(d.pago)}` : `${br(d.data)} · sem saída`} className="group flex h-full flex-1 flex-col items-center justify-end" style={{ minWidth: 16 }}>
                        <span className="mb-1 hidden text-[9px] font-bold text-[#152238] group-hover:block">{brl(d.total).replace("R$", "").trim()}</span>
                        <div className={`flex w-full flex-col justify-end overflow-hidden rounded-t-md ${d.data === hoje ? "ring-2 ring-[#3c63da]/40" : ""}`} style={{ height: d.total ? `${Math.max(3, (d.total / maiorDia) * 100)}%` : "2px", background: d.total ? undefined : "#eef2f8" }}>
                          {d.aPagar > 0 && <div className={atrasado ? "bg-red-500" : "bg-[#3c63da]"} style={{ height: `${(d.aPagar / d.total) * 100}%` }} />}
                          {d.pago > 0 && <div className="bg-emerald-500" style={{ height: `${(d.pago / d.total) * 100}%` }} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-1.5 pt-1" style={{ minWidth: `${diasGrafico.length * 22}px` }}>
                  {diasGrafico.map((d, i) => <span key={d.data} className={`flex-1 text-center text-[9px] font-bold ${d.data === hoje ? "text-[#3c63da]" : d.total ? "text-[#4b5e7a]" : "text-[#cbd5e1]"}`} style={{ minWidth: 16 }}>{d.total || d.data === hoje || i === 0 || d.data.endsWith("-01") || diasGrafico.length <= 31 ? `${d.data.slice(8, 10)}${diasGrafico.length <= 31 ? "" : `/${d.data.slice(5, 7)}`}` : ""}</span>)}
                </div>
              </div>
            )}
          </div>

          <div className={`${card} overflow-hidden`}>
            <div className="divide-y divide-[#f0f4fb]">
              {dias.map((d) => {
                const atrasado = d.data < hoje && d.aPagar > 0;
                const ehHoje = d.data === hoje;
                const aberto = diaAberto === d.data;
                return (
                  <div key={d.data} className={ehHoje ? "bg-[#eff4ff]" : ""}>
                    <button type="button" onClick={() => setDiaAberto(aberto ? null : d.data)} className="grid w-full grid-cols-[110px_1fr_auto] items-center gap-3 px-4 py-2.5 text-left text-xs hover:bg-[#f8faff] sm:grid-cols-[130px_1fr_120px_120px]">
                      <span className={`font-extrabold ${atrasado ? "text-red-600" : ehHoje ? "text-[#3c63da]" : "text-[#152238]"}`}>{br(d.data)} <span className="font-semibold text-[#94a3b8]">{diaSemana(d.data)}</span>{ehHoje && <span className="ml-1 rounded-full bg-[#3c63da] px-1.5 text-[9px] text-white">hoje</span>}</span>
                      <span className="truncate text-[#69778c]">{d.itens.length} item(ns){d.aPagar > 0 ? ` · a pagar ${brl(d.aPagar)}` : ""}{d.pago > 0 ? ` · pago ${brl(d.pago)}` : ""}{atrasado ? " · atrasado" : ""}</span>
                      <span className="text-right font-black text-[#152238]">{brl(d.total)}</span>
                      <span className="hidden text-right text-[11px] text-[#69778c] sm:block">acum. {brl(d.acumulado)}</span>
                    </button>
                    {aberto && (
                      <div className="space-y-1 bg-[#fbfcff] px-4 pb-3">
                        {d.itens.map((l) => (
                          <div key={`${l.origem}-${l.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-[#eef2f8] bg-white px-3 py-1.5 text-[11px]">
                            <span className="min-w-0 truncate"><b className="text-[#152238]">{l.descricao}</b> <span className="text-[#8ea1be]">· {l.loja} · {l.categoria}</span></span>
                            <span className="flex shrink-0 items-center gap-2"><span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${ROTULO[l.situacao].cls}`}>{ROTULO[l.situacao].texto}</span><b>{brl(l.valor)}</b></span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {dias.length > 0 && <div className="flex justify-between border-t-2 border-[#e5eaf1] bg-[#f8faff] px-4 py-2.5 text-xs font-extrabold"><span className="text-[#69778c]">{dias.length} dia(s) com saída</span><span className="text-[#152238]">Total {brl(resumo.total)}</span></div>}
          </div>
        </div>
      )}

      {visao === "lista" && <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-[#e5eaf1] bg-[#f8faff] text-[10px] font-extrabold uppercase tracking-wider text-[#8ea1be]">
                <th className="px-3 py-3 text-left">Vencimento</th><th className="px-3 py-3 text-left">Descrição</th><th className="px-3 py-3 text-left">Loja</th>
                <th className="px-3 py-3 text-left">Categoria</th><th className="px-3 py-3 text-left">Situação</th><th className="px-3 py-3 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f4fb]">
              {linhas.length === 0 ? (
                <tr><td colSpan={6} className="py-12 text-center text-[#94a3b8]">Nenhuma despesa no período e filtros escolhidos.</td></tr>
              ) : linhas.map((l) => (
                <tr key={`${l.origem}-${l.id}`} className="hover:bg-[#f8faff]">
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-[#152238]">{br(l.vencimento)}</td>
                  <td className="px-3 py-2.5"><b className="block max-w-[260px] truncate text-[#152238]">{l.descricao}</b><span className="text-[10px] text-[#8ea1be]">{l.origem}{l.forma ? ` · ${l.forma}` : ""}</span></td>
                  <td className="px-3 py-2.5 text-[#4b5e7a]">{l.loja}</td>
                  <td className="px-3 py-2.5 text-[#4b5e7a]">{l.categoria}</td>
                  <td className="px-3 py-2.5"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ROTULO[l.situacao].cls}`}>{ROTULO[l.situacao].texto}{l.diasAtraso ? ` · ${l.diasAtraso}d` : ""}</span></td>
                  <td className="px-3 py-2.5 text-right font-extrabold text-[#152238]">{brl(l.valor)}</td>
                </tr>
              ))}
            </tbody>
            {linhas.length > 0 && <tfoot><tr className="border-t-2 border-[#e5eaf1] bg-[#f8faff]"><td colSpan={5} className="px-3 py-2.5 text-right text-[11px] font-extrabold uppercase text-[#69778c]">Total ({linhas.length})</td><td className="px-3 py-2.5 text-right font-black text-[#152238]">{brl(resumo.total)}</td></tr></tfoot>}
          </table>
        </div>
        <div className={`${card} space-y-2 p-4`}>
          <h4 className="text-sm font-extrabold text-[#152238]">Por categoria</h4>
          {porCategoria.length === 0 ? <p className="text-xs text-[#94a3b8]">Sem dados.</p> : porCategoria.map(([c, v]) => (
            <div key={c} className="space-y-1">
              <div className="flex justify-between gap-2 text-xs"><span className="truncate text-[#4b5e7a]">{c}</span><b className="shrink-0 text-[#152238]">{brl(v)}</b></div>
              <div className="h-1.5 rounded-full bg-[#eef2f8]"><div className="h-full rounded-full bg-[#3c63da]" style={{ width: `${Math.max(3, (v / (porCategoria[0][1] || 1)) * 100)}%` }} /></div>
            </div>
          ))}
        </div>
      </div>}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-editar-conta">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 id="titulo-editar-conta" className="text-base font-extrabold text-[#152238]">Editar conta</h3>
              <button type="button" onClick={() => setEditando(null)} aria-label="Fechar" className="rounded-lg p-1 text-[#69778c] hover:bg-[#f4f7fb]"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2"><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Favorecido</span><input value={editando.favorecido || ""} onChange={(e) => setEditando({ ...editando, favorecido: e.target.value })} placeholder="Nome que está no boleto" aria-label="Favorecido da conta" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /></label>
              <label className="sm:col-span-2"><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Descrição</span><input value={editando.desc} onChange={(e) => setEditando({ ...editando, desc: e.target.value })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /></label>
              <label><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Valor (R$)</span><input inputMode="decimal" value={String(editando.value)} onChange={(e) => setEditando({ ...editando, value: e.target.value as any })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /></label>
              <label><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Vencimento</span><input type="date" value={String(editando.vencimento || "").slice(0, 10)} onChange={(e) => setEditando({ ...editando, vencimento: e.target.value })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /></label>
              <label><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Categoria</span><input list="categorias-contas" value={editando.cat || ""} onChange={(e) => setEditando({ ...editando, cat: e.target.value })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /><datalist id="categorias-contas">{categoriasConhecidas.map((c) => <option key={c} value={c} />)}</datalist></label>
              <label><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Forma de pagamento</span><input list="formas-contas" value={editando.payMethod || ""} onChange={(e) => setEditando({ ...editando, payMethod: e.target.value })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /><datalist id="formas-contas">{formasConhecidas.map((c) => <option key={c} value={c} />)}</datalist></label>
              <label className="sm:col-span-2"><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Unidade</span>
                <select value={editando.tenantId || ""} onChange={(e) => setEditando({ ...editando, tenantId: e.target.value })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]">
                  <option value="">Escolha a unidade…</option>
                  {(escopo.redeToda ? franchises : Array.from(new Set([...escopo.unidades, ...franchises.filter((f) => f.id === editando.tenantId)]))).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>
              <label className="sm:col-span-2"><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Classificação no DRE / Analítico</span>
                <select aria-label="Classificação da conta" value={editando.dreGrupo || ""} onChange={(e) => setEditando({ ...editando, dreGrupo: (e.target.value || undefined) as BillItem["dreGrupo"] })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]">
                  {GRUPOS_DRE.map((g) => <option key={g.v} value={g.v}>{g.v ? g.l : `Automático — ${ROTULO_GRUPO[classifyExpense({ catId: "", catName: editando.cat || "", desc: editando.desc })]}`}</option>)}
                </select>
              </label>
              <label><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Situação</span>
                <select value={editando.status} onChange={(e) => setEditando({ ...editando, status: e.target.value as BillItem["status"], paidAt: e.target.value === "paid" ? (editando.paidAt || hojeIso()) : editando.paidAt })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]">
                  <option value="open">Em aberto</option>
                  <option value="paid">Paga</option>
                </select>
              </label>
              {editando.status === "paid" && <label><span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Data do pagamento</span><input type="date" value={String(editando.paidAt || "").slice(0, 10)} onChange={(e) => setEditando({ ...editando, paidAt: e.target.value })} className="w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-sm text-[#152238] outline-none focus:border-[#3c63da]" /></label>}
            </div>
            <p className="mt-3 text-[11px] text-[#69778c]">Se a conta estiver paga, a saída nos indicadores (Analítico, DRE, Fluxo) é atualizada junto. Voltar para “Em aberto” tira essa saída.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setEditando(null)} className="rounded-lg border border-[#e5eaf1] px-4 py-2 text-xs font-bold text-[#526078] hover:bg-[#f8faff]">Cancelar</button>
              <button type="button" disabled={salvandoEdicao} onClick={salvarEdicao} className="rounded-lg bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-60">{salvandoEdicao ? "Salvando…" : "Salvar alterações"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
