import { TextoDeArquivo } from "../TextoDeArquivo";
import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileDown, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { baixarRelatorio } from "../../utils/exportarRelatorio";
import { somarDias } from "../../utils/comandaDoDia";
import type { Business, FranchiseUnit, ScreenType } from "../../types";
import { FAROL_INFO, estatisticasVendas, farolDoMes, type VendaDiaria } from "../../utils/vendas";
import { EstatisticasVendasCard } from "../comum/EstatisticasVendasCard";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { analisarContas, type ContaAnalise } from "../../utils/analiseContas";
import { analisarVendas } from "../../utils/analiseVendas";
import { separarContas, type GrupoSituacao } from "../../utils/situacaoContas";
import { hojeBR } from "../../utils/comandaDoDia";
import { perguntarAssistenteIA } from "../../api";
import { intervaloPeriodo } from "../../utils/periodoContas";
import { FiltroCategoria, naCategoria, rotuloCategorias } from "../comum/FiltroPeriodoCategoria";
import { DateMultiFilter, type DateFilterSelection } from "../DateMultiFilter";
import { dataNoPeriodo, descreverPeriodo, selecaoTudo } from "../DateFilterContext";

interface Props { franchises: FranchiseUnit[]; businesses: Business[]; currentTenantId: string; currentBusinessId: string; bills: ContaAnalise[]; vendas: VendaDiaria[]; onNavigate: (s: ScreenType) => void }

/** Página de Análise de IA: o que está fora do padrão nas contas e nas vendas, com explicação da IA. A conta é feita pelo sistema; a IA só explica. */
export const AnaliseIAScreen: React.FC<Props> = ({ franchises, businesses, currentTenantId, currentBusinessId, bills, vendas, onNavigate }) => {
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const contas = useMemo(() => bills.filter((b) => noEscopo(b.tenantId, escopo, franchises)), [bills, escopo, franchises]);
  const vendasEscopo = useMemo(() => vendas.filter((v) => noEscopo(v.tenantId, escopo, franchises)), [vendas, escopo, franchises]);
  const hoje = hojeBR();
  const resContas = useMemo(() => analisarContas(contas, hoje), [contas, hoje]);
  const alertasVendas = useMemo(() => analisarVendas(escopo.unidades.map((u) => ({ id: u.id, name: u.name })), vendasEscopo, hoje), [escopo, vendasEscopo, hoje]);
  // Farol do caixa do mês por loja (só lojas com fechamento de caixa no mês).
  const faroisDoMes = useMemo(() => escopo.unidades.map((u) => ({ unidade: u, farol: farolDoMes(vendasEscopo, hoje.slice(0, 7), [u.id]) }))
    .filter((x) => vendasEscopo.some((v) => v.tenantId === x.unidade.id && v.caixa && v.data.startsWith(hoje.slice(0, 7))))
    .sort((a, b) => b.farol.total - a.farol.total), [escopo, vendasEscopo, hoje]);
  // Filtros: período (vencimento das contas em aberto; data do pagamento das pagas) e situação.
  type Preset = "mes" | "mes_passado" | "ult30" | "prox30" | "ano" | "tudo" | "personalizado" | "hoje" | "ontem" | "amanha" | "semana" | "dia" | "proximos_7";
  const [diaEsc, setDiaEsc] = useState(() => hojeBR());
  const [categoria, setCategoria] = useState<string[]>([]);
  const [anoMesDia, setAnoMesDia] = useState<DateFilterSelection>(selecaoTudo);
  const categoriasContas = useMemo(() => [...new Set(contas.map((c) => c.cat || "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [contas]);
  const contasCat = useMemo(() => contas.filter((c) => naCategoria(categoria, c.cat) && dataNoPeriodo(String(c.status === "paid" && (c as any).paidAt ? (c as any).paidAt : c.vencimento || ""), anoMesDia)), [contas, categoria, anoMesDia]);
  const [preset, setPreset] = useState<Preset>("tudo");
  const [ini, setIni] = useState(""); const [fim, setFim] = useState("");
  const [situacao, setSituacao] = useState<"todas" | "aberto" | "atrasadas" | "avencer" | "pagas">("todas");
  const periodo = useMemo(() => {
    const m = hoje.slice(0, 7);
    const ultimoDia = (ym: string) => { const [a, mm] = ym.split("-").map(Number); return `${ym}-${String(new Date(Date.UTC(a, mm, 0)).getUTCDate()).padStart(2, "0")}`; };
    const mesPassado = (() => { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
    switch (preset) {
      case "mes": return { inicio: `${m}-01`, fim: ultimoDia(m) };
      case "mes_passado": return { inicio: `${mesPassado}-01`, fim: ultimoDia(mesPassado) };
      case "ult30": return { inicio: somarDias(hoje, -30), fim: hoje };
      case "prox30": return { inicio: hoje, fim: somarDias(hoje, 30) };
      case "ano": return { inicio: `${hoje.slice(0, 4)}-01-01`, fim: `${hoje.slice(0, 4)}-12-31` };
      case "personalizado": return { inicio: ini || undefined, fim: fim || undefined };
      case "hoje": case "ontem": case "amanha": case "semana": case "proximos_7": return intervaloPeriodo(preset, new Date(`${hoje}T12:00:00`));
      case "dia": return { inicio: diaEsc, fim: diaEsc };
      default: return {};
    }
  }, [preset, ini, fim, hoje, diaEsc]);
  const textoPeriodo = periodo.inicio || periodo.fim ? `${periodo.inicio ? periodo.inicio.split("-").reverse().join("/") : "início"} a ${periodo.fim ? periodo.fim.split("-").reverse().join("/") : "hoje"}` : "Todo o período";
  const gruposTodos = useMemo(() => separarContas(contasCat, hoje, periodo), [contasCat, hoje, periodo]);
  const grupos = useMemo(() => gruposTodos.filter((g) => situacao === "todas" || (situacao === "aberto" && g.id !== "pagas") || (situacao === "atrasadas" && g.id === "atrasadas") || (situacao === "avencer" && (g.id === "semana" || g.id === "mes")) || (situacao === "pagas" && g.id === "pagas")), [gruposTodos, situacao]);
  const [aberto, setAberto] = useState<GrupoSituacao | null>("atrasadas");
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const baixarPdf = async () => {
    const linhas = grupos.flatMap((g) => g.contas.map((c: any) => [g.titulo, c.favorecido || c.desc || "", String(c.vencimento || "").slice(0, 10), c.status === "paid" ? String(c.paidAt || "").slice(0, 10) : "", Math.abs(Number(c.value) || 0), c.status === "paid" ? "Paga" : c.dias < 0 ? `${-c.dias} dia(s) de atraso` : c.dias === 0 ? "Vence hoje" : `Vence em ${c.dias} dia(s)`]));
    if (!linhas.length && !resContas.destaques.length) { toast.error("Nada para o PDF com esses filtros."); return; }
    setGerandoPdf(true);
    try {
      await baixarRelatorio({
        titulo: "Análise de contas",
        escopo: escopo.rotulo,
        periodo: textoPeriodo,
        filtros: `Situação: ${{ todas: "todas", aberto: "em aberto", atrasadas: "em atraso", avencer: "a vencer", pagas: "pagas" }[situacao]}${categoria.length ? ` · Categoria: ${rotuloCategorias(categoria)}` : ""} · Ano/mês/dia: ${descreverPeriodo(anoMesDia)}`,
        resumo: grupos.map((g) => ({ rotulo: `${g.titulo} (${g.contas.length})`, valor: g.total, tipo: "moeda" as const, tom: g.id === "atrasadas" ? "vermelho" as const : g.id === "pagas" ? "verde" as const : "azul" as const })),
        colunas: [{ titulo: "Situação" }, { titulo: "Favorecido", peso: 2 }, { titulo: "Vencimento", tipo: "data" }, { titulo: "Pago em", tipo: "data" }, { titulo: "Valor", tipo: "moeda" }, { titulo: "Observação", peso: 1.5 }],
        linhas,
        total: ["Total", "", "", "", grupos.reduce((s, g) => s + g.total, 0), ""],
        observacao: [...grupos.map((g) => `${g.titulo}: ${g.sugestao}`), ...resContas.destaques.slice(0, 10).map((d) => `Fora do padrão — ${d.titulo}: ${d.detalhe}`), ...(texto?.t ? [`Análise da IA: ${texto.t}`] : [])].join("\n"),
      }, "pdf");
      toast.success("PDF baixado.");
    } catch (e: any) { toast.error(e?.message || "Não foi possível gerar o PDF."); }
    finally { setGerandoPdf(false); }
  };
  const [explicando, setExplicando] = useState(false);
  const [texto, setTexto] = useState<{ t: string; aviso?: string } | null>(null);
  const faroisAcesos = faroisDoMes.filter((x) => x.farol.nivel === "vermelho" || x.farol.nivel === "critico").length;
  const total = resContas.destaques.length + alertasVendas.length + faroisAcesos;

  const explicarTudo = async () => {
    setExplicando(true); setTexto(null);
    const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const est = estatisticasVendas(vendasEscopo, hoje.slice(0, 7));
    const linhaEstatisticas = est.dias ? `Vendas do mês (${est.dias} dia(s)): total ${brl(est.total)}, média ${brl(est.media)} por dia${est.mesAnterior.variacaoPct != null ? `, ${est.mesAnterior.variacaoPct > 0 ? "+" : ""}${est.mesAnterior.variacaoPct}% contra o mesmo período do mês anterior` : ""}${est.variacaoPct != null ? `, variação entre os dias ${est.variacaoPct}%` : ""}.` : "Sem vendas lançadas neste mês.";
    const linhasFarol = faroisDoMes.filter((x) => x.farol.nivel !== "verde").map((x) => `• Farol do caixa ${FAROL_INFO[x.farol.nivel].nome} — ${x.unidade.name}: ${brl(x.farol.total)} não entraram no mês (${brl(x.farol.semJustificativa)} sem justificativa)`);
    const resumoTexto = [...grupos.map((g) => `${g.titulo}: ${g.contas.length} conta(s), ${g.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Sugestão: ${g.sugestao}`), `Contas: ${resContas.resumo}`, ...resContas.destaques.slice(0, 8).map((d) => `• ${d.titulo} — ${d.detalhe}`), `Vendas: ${alertasVendas.length ? `${alertasVendas.length} ponto(s)` : "nada fora do padrão"}`, ...alertasVendas.slice(0, 8).map((a) => `• ${a.titulo} — ${a.detalhe}`), linhaEstatisticas, ...linhasFarol].join("\n");
    try {
      const r = await perguntarAssistenteIA({ tela: "contas", tenantId: currentTenantId, contexto: { resumoTexto, destaques: resContas.destaques.slice(0, 10), vendas: alertasVendas.slice(0, 10) }, conversa: [{ papel: "usuario", texto: "Resuma o que merece atenção primeiro (contas e vendas) e o que devo conferir." }] });
      setTexto({ t: r.resposta, aviso: r.avisoIA });
    } catch (e: any) { setTexto({ t: "", aviso: e?.message || "Não consegui explicar agora." }); }
    finally { setExplicando(false); }
  };

  return (
    <div className="space-y-4" aria-label="Análise de IA">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Financeiro</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#152238]"><Sparkles className="h-5 w-5 text-[#3c63da]" />Análise de IA</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">{escopo.rotulo} · o sistema compara com o histórico e avisa o que foge do normal; a IA explica o que conferir.</p>
      </div>
      <TextoDeArquivo tenantId={escopo.unidade?.id} />

      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${total ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
        <p className={`flex items-center gap-2 text-sm font-bold ${total ? "text-amber-900" : "text-emerald-800"}`}>{total ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}{total ? `${total} ponto(s) para conferir: ${resContas.destaques.length} em contas, ${alertasVendas.length} em vendas${faroisAcesos ? `, ${faroisAcesos} no farol do caixa` : ""}` : "Nada fora do padrão agora"}</p>
        {total > 0 && <button type="button" disabled={explicando} onClick={() => void explicarTudo()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-60"><Sparkles className="h-4 w-4" />{explicando ? "Analisando…" : "Explicar tudo com a IA"}</button>}
      </div>
      {texto && (
        <div className="space-y-1 rounded-2xl border border-[#cfd8e8] bg-white p-4 text-sm text-[#152238]" role="status">
          {texto.t && <p className="whitespace-pre-wrap">{texto.t}</p>}
          {texto.aviso && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">{texto.aviso}</p>}
        </div>
      )}

      <section className="space-y-3" aria-label="Contas por situação">
        <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-[#e5eaf1] bg-white p-3" aria-label="Filtros da análise">
          <label className="text-[11px] font-bold text-[#526078]">Período
            <select value={preset} onChange={(e) => setPreset(e.target.value as Preset)} aria-label="Período da análise" className="mt-1 block rounded-lg border border-[#dce4f0] bg-white px-2 py-2 text-xs font-semibold text-[#152238]">
              <option value="tudo">Todo o período</option><option value="hoje">Hoje</option><option value="ontem">Ontem</option><option value="amanha">Amanhã</option><option value="semana">Esta semana</option><option value="dia">Dia específico…</option><option value="proximos_7">Próximos 7 dias</option><option value="mes">Este mês</option><option value="mes_passado">Mês passado</option><option value="ult30">Últimos 30 dias</option><option value="prox30">Próximos 30 dias</option><option value="ano">Este ano</option><option value="personalizado">Escolher datas…</option>
            </select>
          </label>
          {preset === "personalizado" && <>
            <label className="text-[11px] font-bold text-[#526078]">De<input type="date" value={ini} onChange={(e) => setIni(e.target.value)} aria-label="Data inicial" className="mt-1 block rounded-lg border border-[#dce4f0] px-2 py-1.5 text-xs" /></label>
            <label className="text-[11px] font-bold text-[#526078]">Até<input type="date" value={fim} onChange={(e) => setFim(e.target.value)} aria-label="Data final" className="mt-1 block rounded-lg border border-[#dce4f0] px-2 py-1.5 text-xs" /></label>
          </>}
          {preset === "dia" && <label className="text-[11px] font-bold text-[#526078]">Dia<input type="date" value={diaEsc} onChange={(e) => setDiaEsc(e.target.value)} aria-label="Dia" className="mt-1 block rounded-lg border border-[#dce4f0] bg-white px-2 py-2 text-xs font-semibold text-[#152238]" /></label>}
          <label className="text-[11px] font-bold text-[#526078]">Categoria
            <div className="mt-1"><FiltroCategoria valor={categoria} onChange={setCategoria} categorias={categoriasContas} /></div>
          </label>
          <label className="text-[11px] font-bold text-[#526078]">Situação
            <select value={situacao} onChange={(e) => setSituacao(e.target.value as any)} aria-label="Situação das contas" className="mt-1 block rounded-lg border border-[#dce4f0] bg-white px-2 py-2 text-xs font-semibold text-[#152238]">
              <option value="todas">Todas</option><option value="aberto">Em aberto (atraso + a vencer)</option><option value="atrasadas">Só em atraso</option><option value="avencer">Só a vencer</option><option value="pagas">Só pagas</option>
            </select>
          </label>
          <button type="button" disabled={gerandoPdf} onClick={() => void baixarPdf()} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-50"><FileDown className="h-4 w-4" />{gerandoPdf ? "Gerando…" : "Baixar PDF"}</button>
        </div>
        <div className="rounded-2xl border border-[#e5eaf1] bg-white p-3" aria-label="Ano, mês e dia"><DateMultiFilter selection={anoMesDia} onChange={setAnoMesDia} /></div>
        <h3 className="text-sm font-extrabold text-[#152238]">Contas a pagar por situação <span className="font-normal text-[#69778c]">· {textoPeriodo}</span></h3>
        <div className={`grid grid-cols-2 gap-3 ${grupos.length >= 4 ? "lg:grid-cols-4" : grupos.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
          {grupos.map((g) => {
            const cor = g.id === "atrasadas" ? "border-red-200 text-red-700" : g.id === "semana" ? "border-amber-200 text-amber-700" : g.id === "mes" ? "border-[#cfd8e8] text-[#315bc5]" : "border-emerald-200 text-emerald-700";
            return (
              <button key={g.id} type="button" onClick={() => setAberto(aberto === g.id ? null : g.id)} aria-pressed={aberto === g.id} className={`rounded-2xl border bg-white p-4 text-left hover:shadow-sm ${cor} ${aberto === g.id ? "ring-2 ring-[#3c63da]/30" : ""}`}>
                <span className="block text-xs font-bold">{g.titulo}</span>
                <span className="mt-1 block text-lg font-extrabold text-[#152238]">{g.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                <span className="text-[11px] text-[#69778c]">{g.contas.length} conta(s)</span>
              </button>
            );
          })}
        </div>
        {aberto && grupos.some((x) => x.id === aberto) && (() => { const g = grupos.find((x) => x.id === aberto)!; return (
          <div className="space-y-2 rounded-2xl border border-[#cfd8e8] bg-[#f5f8ff] p-4">
            <p className="flex items-start gap-2 text-xs text-[#152238]"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3c63da]" /><span><b>Sugestão:</b> {g.sugestao}</span></p>
            {g.contas.length > 0 && (
              <ul className="max-h-72 divide-y divide-[#e5eaf1] overflow-y-auto rounded-lg border border-[#e5eaf1] bg-white text-xs">
                {g.contas.slice(0, 50).map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0"><b className="block truncate text-[#152238]">{c.favorecido || c.desc}</b><span className="text-[#69778c]">{g.id === "pagas" ? `paga em ${String((c as any).paidAt || c.vencimento).slice(0, 10).split("-").reverse().join("/")}` : `vence ${String(c.vencimento).slice(0, 10).split("-").reverse().join("/")}${c.dias < 0 ? ` · ${-c.dias} dia(s) de atraso` : c.dias === 0 ? " · hoje" : ` · em ${c.dias} dia(s)`}`}</span></span>
                    <b className="shrink-0 tabular-nums text-[#152238]">{Math.abs(Number(c.value) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => onNavigate("rp")} className="rounded-lg border border-[#cfd8e8] bg-white px-3 py-1.5 text-[11px] font-bold text-[#315bc5]">Abrir Contas a Pagar</button>
          </div>
        ); })()}
      </section>

      <section className="rounded-2xl border border-[#cfd8e8] bg-[#f5f8ff] p-4" aria-label="Análise de vendas">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><Sparkles className="h-4 w-4 text-[#3c63da]" />Vendas por loja
          {alertasVendas.length ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">{alertasVendas.length} fora do padrão</span> : <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">tudo normal</span>}
        </h3>
        {alertasVendas.length === 0
          ? <p className="mt-2 text-xs text-[#4b5e7a]">As vendas do último fechamento de cada loja estão dentro do normal para o dia da semana.</p>
          : <ul className="mt-2 space-y-1.5">{alertasVendas.map((a, i) => (
              <li key={i} className={`flex items-start gap-2 rounded-lg border bg-white px-3 py-2 text-xs ${a.gravidade === "alta" ? "border-red-200" : "border-amber-200"}`}>
                <AlertTriangle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${a.gravidade === "alta" ? "text-red-600" : "text-amber-600"}`} />
                <span className="flex-1"><b className="block text-[#152238]">{a.titulo}</b><span className="text-[#4b5e7a]">{a.detalhe}</span></span>
                {a.tipo === "sem_fechamento" && <button type="button" onClick={() => onNavigate("vendas_dia")} className="shrink-0 rounded-lg border border-[#cfd8e8] px-2 py-1 text-[11px] font-bold text-[#315bc5]">Lançar</button>}
              </li>))}</ul>}
        {faroisDoMes.length > 0 && (
          <div className="mt-3 space-y-1" aria-label="Farol do caixa por loja">
            <span className="block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]">Farol do caixa no mês (o que não entrou no caixa)</span>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {faroisDoMes.map(({ unidade, farol }) => (
                <li key={unidade.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-xs">
                  <span className="flex min-w-0 items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded-full ${{ verde: "bg-emerald-500", amarelo: "bg-amber-400", vermelho: "bg-red-500", critico: "bg-purple-700" }[farol.nivel]}`} aria-hidden /><b className="truncate text-[#152238]">{unidade.name}</b><span className="text-[#69778c]">{FAROL_INFO[farol.nivel].nome}</span></span>
                  <span className="shrink-0 text-right"><b className="tabular-nums text-[#152238]">{farol.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b>{farol.semJustificativa > 0 && <span className="block text-[10px] text-red-700">{farol.semJustificativa.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} sem justificativa</span>}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <EstatisticasVendasCard vendas={vendasEscopo} titulo={escopo.rotulo} mesInicial={hoje.slice(0, 7)} />
    </div>
  );
};
