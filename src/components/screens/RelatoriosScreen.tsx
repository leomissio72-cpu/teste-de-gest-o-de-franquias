import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { FileDown, FileSpreadsheet, FileText, FileType2, Printer } from "lucide-react";
import type { BillItem, Business, FranchiseUnit, ManualEntry, NotaFiscal } from "../../types";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { baixarRelatorio, formatar, type FormatoRel } from "../../utils/exportarRelatorio";
import { CATALOGO, montarRelatorio, type IdRelatorio } from "../../utils/relatoriosCatalogo";
import { intervaloPeriodo } from "../../utils/periodoContas";
import { FiltroCategoria, naCategoria, rotuloCategorias } from "../comum/FiltroPeriodoCategoria";
import { DateMultiFilter, type DateFilterSelection } from "../DateMultiFilter";
import { dataNoPeriodo, descreverPeriodo, selecaoTudo } from "../DateFilterContext";
import { lerMarcaDagua, salvarMarcaDagua } from "../../utils/marcaDagua";
import type { VendaDiaria } from "../../utils/vendas";
import type { Solicitacao } from "../../utils/solicitacoes";

interface Props {
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  bills: BillItem[];
  lancamentos: ManualEntry[];
  vendas: VendaDiaria[];
  solicitacoes: Solicitacao[];
  notas: NotaFiscal[];
  contasReceber?: import("../../utils/contasReceber").ContaReceber[];
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const faixaDe = (p: string): [string, string] => { const r = intervaloPeriodo(p, new Date()); return [r.inicio || "", r.fim || ""]; };
const ATALHOS: Array<{ id: string; nome: string; faixa: () => [string, string] }> = [
  { id: "hoje", nome: "Hoje", faixa: () => faixaDe("hoje") },
  { id: "ontem", nome: "Ontem", faixa: () => faixaDe("ontem") },
  { id: "amanha", nome: "Amanhã", faixa: () => faixaDe("amanha") },
  { id: "semana", nome: "Esta semana", faixa: () => faixaDe("semana") },
  { id: "proximos_30", nome: "Próximos 30 dias", faixa: () => faixaDe("proximos_30") },
  { id: "mes", nome: "Este mês", faixa: () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))]; } },
  { id: "mes_passado", nome: "Mês passado", faixa: () => { const d = new Date(); return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]; } },
  { id: "90", nome: "Últimos 90 dias", faixa: () => { const d = new Date(); const i = new Date(); i.setDate(i.getDate() - 90); return [iso(i), iso(d)]; } },
  { id: "ano", nome: "Este ano", faixa: () => { const d = new Date(); return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`]; } },
  { id: "tudo", nome: "Tudo", faixa: () => ["", ""] },
];
const rot = "mb-1 block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]";
const campo = "w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none";

/** Central de relatórios: escolhe o relatório, a unidade e o período, vê a prévia e baixa em PDF, Word, Excel ou CSV. */
export const RelatoriosScreen: React.FC<Props> = (p) => {
  const escopo = useMemo(() => escopoAtual(p.currentTenantId, p.currentBusinessId, p.franchises, (id) => p.businesses.find((b) => b.id === id)?.name), [p.currentTenantId, p.currentBusinessId, p.franchises, p.businesses]);
  const [relId, setRelId] = useState<IdRelatorio>("dre");
  const [unidade, setUnidade] = useState<string>(escopo.unidade?.id || "");
  const [[inicio, fim], setFaixa] = useState<[string, string]>(ATALHOS.find((a) => a.id === "mes")!.faixa());
  const [atalho, setAtalho] = useState("mes");
  const [baixando, setBaixando] = useState<FormatoRel | "">("");
  const [marcaDagua, setMarcaDagua] = useState(lerMarcaDagua());
  const unidadeSel = p.franchises.find((f) => f.id === unidade);
  const marca = (id?: string | null) => p.businesses.find((b) => b.id === id)?.name || "";
  const nomeEscopo = unidadeSel ? `${unidadeSel.name}${marca(unidadeSel.businessId) ? ` — ${marca(unidadeSel.businessId)}` : ""}` : escopo.rotulo;
  const [categoria, setCategoria] = useState<string[]>([]);
  const categorias = useMemo(() => [
    ...p.bills.map((b) => b.cat || ""), ...p.lancamentos.map((e) => e.catName || ""), ...(p.contasReceber || []).map((c) => c.categoria || ""),
  ].filter(Boolean), [p.bills, p.lancamentos, p.contasReceber]);
  const naCat = (c?: string) => naCategoria(categoria, c);
  const [anoMesDia, setAnoMesDia] = useState<DateFilterSelection>(selecaoTudo);
  const amdFiltra = descreverPeriodo(anoMesDia) !== descreverPeriodo(selecaoTudo());
  const naData = (...datas: Array<string | undefined | null>) => !amdFiltra || datas.some((d) => d && dataNoPeriodo(String(d), anoMesDia));
  const relBase = useMemo(() => montarRelatorio(relId, {
    escopo: nomeEscopo,
    noEscopo: (t) => (unidade ? t === unidade : noEscopo(t, escopo, p.franchises)),
    nomeUnidade: (t) => p.franchises.find((f) => f.id === t)?.name || (t ? marca(t) || "Matriz" : "Sem unidade"),
    inicio, fim,
    bills: p.bills.filter((b) => naCat(b.cat) && naData(b.vencimento, b.paidAt)), lancamentos: p.lancamentos.filter((e) => naCat(e.catName) && naData(e.date)), vendas: p.vendas.filter((v) => naData(v.data)), solicitacoes: p.solicitacoes.filter((x: any) => naData(x.dataPrevista, x.criadoEm)),
    notas: p.notas.filter((n) => naCategoria(categoria, n.tipoCusto ? n.tipoCusto.toUpperCase() : "") && naData(n.dataEmissao)), contasReceber: (p.contasReceber || []).filter((c) => naCat(c.categoria) && naData(c.vencimento, c.recebidoEm)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [relId, unidade, inicio, fim, categoria, anoMesDia, p.bills, p.lancamentos, p.vendas, p.solicitacoes, p.notas, p.contasReceber, escopo, nomeEscopo]);
  const rel = useMemo(() => (!categoria.length && !amdFiltra ? relBase : { ...relBase, filtros: [relBase.filtros, categoria.length ? `Categoria: ${rotuloCategorias(categoria)}` : "", amdFiltra ? `Ano/mês/dia: ${descreverPeriodo(anoMesDia)}` : ""].filter(Boolean).join(" · ") }), [relBase, categoria, anoMesDia, amdFiltra]);

  const baixar = async (formato: FormatoRel) => {
    setBaixando(formato);
    try {
      await baixarRelatorio(rel, formato);
      toast.success(`${rel.titulo} baixado em ${formato === "docx" ? "Word" : formato === "xlsx" ? "Excel" : formato.toUpperCase()}.`);
    } catch (e: any) {
      toast.error(`Não foi possível gerar o arquivo: ${e?.message || e}`);
      throw e;
    } finally { setBaixando(""); }
  };
  const grupos = Array.from(new Set(CATALOGO.map((c) => c.grupo)));
  const botao = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-50";

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Relatórios</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><FileText className="h-5 w-5" /> Central de relatórios</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">Escolha o relatório, a unidade e o período. Confira a prévia e baixe em PDF, Word, Excel ou CSV.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-4">
        <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Lista de relatórios">
          {grupos.map((g) => (
            <div key={g}>
              <span className={rot}>{g}</span>
              <div className="space-y-1">
                {CATALOGO.filter((c) => c.grupo === g).map((c) => (
                  <button key={c.id} type="button" onClick={() => setRelId(c.id)} className={`block w-full rounded-lg border px-3 py-2 text-left ${relId === c.id ? "border-[#3c63da] bg-[#f1f6ff]" : "border-transparent hover:bg-[#f8fafd]"}`}>
                    <b className="block text-xs text-[#152238]">{c.nome}</b>
                    <span className="text-[10px] text-[#69778c]">{c.descricao}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4 lg:col-span-3">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e5eaf1] bg-white p-4 sm:grid-cols-4">
            <label className="sm:col-span-2"><span className={rot}>Unidade</span>
              <select value={unidade} onChange={(e) => setUnidade(e.target.value)} className={campo} aria-label="Unidade do relatório">
                <option value="">{escopo.unidades.length > 1 ? `Todas — ${escopo.rotulo}` : escopo.rotulo}</option>
                {escopo.unidades.map((u) => <option key={u.id} value={u.id}>{u.name}{p.businesses.length > 1 ? ` — ${marca(u.businessId)}` : ""}</option>)}
              </select>
            </label>
            <label><span className={rot}>De</span><input type="date" value={inicio} onChange={(e) => { setFaixa([e.target.value, fim]); setAtalho(""); }} className={campo} aria-label="Data inicial do relatório" /></label>
            <label><span className={rot}>Até</span><input type="date" value={fim} onChange={(e) => { setFaixa([inicio, e.target.value]); setAtalho(""); }} className={campo} aria-label="Data final do relatório" /></label>
            <label className="sm:col-span-2"><span className={rot}>Dia específico</span><input type="date" value={inicio && inicio === fim ? inicio : ""} onChange={(e) => { setFaixa([e.target.value, e.target.value]); setAtalho(""); }} className={campo} aria-label="Dia do relatório" /></label>
            <label className="sm:col-span-2"><span className={rot}>Categoria</span><FiltroCategoria valor={categoria} onChange={setCategoria} categorias={[...categorias, "CMV", "CMO"]} /></label>
            <div className="sm:col-span-4"><span className={rot}>Ano, mês e dia (pode marcar vários)</span><DateMultiFilter selection={anoMesDia} onChange={setAnoMesDia} /></div>
            <label className="sm:col-span-4"><span className={rot}>Marca d'água (PDF, Word e Excel) — deixe vazio para não usar</span>
              <input value={marcaDagua} maxLength={80} onChange={(e) => { setMarcaDagua(e.target.value); salvarMarcaDagua(e.target.value); }} className={campo} aria-label="Marca d'água do relatório" placeholder="Ex.: Confidencial — Grupo Mexicanissimo" /></label>
            <div className="flex flex-wrap gap-1.5 sm:col-span-4">
              {ATALHOS.map((a) => <button key={a.id} type="button" onClick={() => { setFaixa(a.faixa()); setAtalho(a.id); }} className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${atalho === a.id ? "border-[#3c63da] bg-[#3c63da] text-white" : "border-[#dce4f0] text-[#334155]"}`}>{a.nome}</button>)}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Prévia do relatório">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-[#152238] p-4 text-white">
              <div>
                <h3 className="text-lg font-extrabold">{rel.titulo}</h3>
                <p className="text-xs text-[#cdd7eb]">{rel.escopo} · {rel.periodo}{rel.filtros ? ` · ${rel.filtros}` : ""}</p>
              </div>
              <div className="flex flex-wrap gap-2" aria-label="Baixar relatório">
                <button type="button" disabled={!!baixando} onClick={() => void baixar("pdf")} className={`${botao} bg-red-600`}><FileDown className="h-3.5 w-3.5" />{baixando === "pdf" ? "Gerando…" : "PDF"}</button>
                <button type="button" disabled={!!baixando} onClick={() => void baixar("docx")} className={`${botao} bg-[#2b579a]`}><FileType2 className="h-3.5 w-3.5" />{baixando === "docx" ? "Gerando…" : "Word"}</button>
                <button type="button" disabled={!!baixando} onClick={() => void baixar("xlsx")} className={`${botao} bg-[#107c41]`}><FileSpreadsheet className="h-3.5 w-3.5" />{baixando === "xlsx" ? "Gerando…" : "Excel"}</button>
                <button type="button" disabled={!!baixando} onClick={() => void baixar("csv")} className={`${botao} bg-slate-600`}>CSV</button>
                <button type="button" onClick={() => window.print()} className={`${botao} bg-white/15`}><Printer className="h-3.5 w-3.5" />Imprimir</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {rel.resumo.map((c) => (
                <div key={c.rotulo} className="rounded-xl border border-[#e5eaf1] bg-[#f8fafd] p-3">
                  <span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">{c.rotulo}</span>
                  <b className={`block text-base ${c.tom === "vermelho" ? "text-red-700" : c.tom === "verde" ? "text-emerald-700" : c.tom === "azul" ? "text-[#2554c7]" : "text-[#152238]"}`}>{formatar(c.valor, c.tipo)}</b>
                </div>
              ))}
            </div>
            <div className="max-h-[520px] overflow-auto rounded-xl border border-[#e5eaf1]">
              <table className="w-full min-w-[720px] text-xs">
                <thead className="sticky top-0 bg-[#152238] text-[10px] uppercase text-white">
                  <tr>{rel.colunas.map((c) => <th key={c.titulo} className={`px-3 py-2 ${c.tipo === "moeda" || c.tipo === "numero" || c.tipo === "percentual" ? "text-right" : "text-left"}`}>{c.titulo}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-[#f0f4f9]">
                  {!rel.linhas.length && <tr><td colSpan={rel.colunas.length} className="px-3 py-8 text-center text-[#8ea1be]">Nenhum registro para esta unidade e período.</td></tr>}
                  {rel.linhas.slice(0, 200).map((l, i) => (
                    <tr key={i} className={i % 2 ? "bg-[#f8fafd]" : ""}>
                      {rel.colunas.map((c, j) => <td key={j} className={`px-3 py-1.5 ${c.tipo === "moeda" || c.tipo === "numero" || c.tipo === "percentual" ? "text-right font-mono" : ""} ${c.tipo === "moeda" && Number(l[j]) < 0 ? "text-red-700" : ""}`}>{formatar(l[j], c.tipo)}</td>)}
                    </tr>
                  ))}
                  {rel.total && rel.linhas.length > 0 && <tr className="bg-[#e2e8f4] font-bold">{rel.colunas.map((c, j) => <td key={j} className={`px-3 py-2 ${c.tipo === "moeda" || c.tipo === "numero" || c.tipo === "percentual" ? "text-right font-mono" : ""}`}>{formatar(rel.total![j], c.tipo)}</td>)}</tr>}
                </tbody>
              </table>
            </div>
            {rel.linhas.length > 200 && <p className="text-[11px] text-[#69778c]">A prévia mostra 200 de {rel.linhas.length} linhas; os arquivos trazem todas.</p>}
            {rel.observacao && <p className="text-[11px] italic text-[#69778c]">{rel.observacao}</p>}
          </div>
        </div>
      </div>
    </div>
  );
};
