import React, { useEffect, useMemo, useState } from "react";
import { rotuloConta } from "../utils/contas";
import { ArrowRight, BellRing, CheckCircle2, Pencil, RotateCcw } from "lucide-react";
import type { BillItem, FranchiseUnit } from "../types";
import { isEntryInScope } from "../utils/calculations";

export type Farol = "vencida" | "hoje" | "semana" | "mes";

export const FAROL: Record<Farol, { titulo: string; emoji: string; cor: string; fundo: string; borda: string; barra: string }> = {
  vencida: { titulo: "Vencidas", emoji: "🔴", cor: "text-red-700", fundo: "bg-red-50", borda: "border-red-200", barra: "bg-red-500" },
  hoje: { titulo: "Vencem hoje", emoji: "🟠", cor: "text-orange-700", fundo: "bg-orange-50", borda: "border-orange-200", barra: "bg-orange-500" },
  semana: { titulo: "Próximos 7 dias", emoji: "🟡", cor: "text-amber-700", fundo: "bg-amber-50", borda: "border-amber-200", barra: "bg-amber-400" },
  mes: { titulo: "De 8 a 30 dias", emoji: "🟢", cor: "text-emerald-700", fundo: "bg-emerald-50", borda: "border-emerald-200", barra: "bg-emerald-500" },
};
const ORDEM: Farol[] = ["vencida", "hoje", "semana", "mes"];

export interface Alerta { conta: BillItem; loja: string; dias: number; farol: Farol }

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d || "—");
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Contas em aberto do escopo, classificadas pelo farol em relação a hoje (até 30 dias à frente). */
export function calcularAlertas(bills: BillItem[], franchises: FranchiseUnit[], currentTenantId: string): Alerta[] {
  const hoje = Date.parse(`${hojeLocal()}T12:00:00`);
  return bills
    .filter((b) => b.status !== "paid" && isEntryInScope(b.tenantId, currentTenantId, franchises) && /^\d{4}-\d{2}-\d{2}/.test(String(b.vencimento || "")))
    .map((b) => {
      const dias = Math.round((Date.parse(`${String(b.vencimento).slice(0, 10)}T12:00:00`) - hoje) / 86400000);
      const farol: Farol | null = dias < 0 ? "vencida" : dias === 0 ? "hoje" : dias <= 7 ? "semana" : dias <= 30 ? "mes" : null;
      return farol ? { conta: b, loja: franchises.find((f) => f.id === b.tenantId)?.name || "Matriz", dias, farol } : null;
    })
    .filter((a): a is Alerta => Boolean(a))
    .sort((a, b) => ORDEM.indexOf(a.farol) - ORDEM.indexOf(b.farol) || a.dias - b.dias || (Number(b.conta.value) || 0) - (Number(a.conta.value) || 0));
}

/** Nome do fornecedor a partir da descrição da conta (tira parcela, mês, números, "boleto", "fatura"...). */
export function chaveFornecedor(desc: string): string {
  let t = String(desc || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  t = t.replace(/\(\d+\/\d+\)/g, " ")
    .replace(/\b(nf|nfe|nota|notas|fiscal|fatura|boleto|conta|parcela|ref|referente|vencimento|venc|vencida|vencendo|a pagar|pagar)\b/g, " ")
    .replace(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g, " ")
    .replace(/[0-9]+/g, " ").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
  return t.split(" ").filter((w) => w.length > 1 && !["de", "da", "do", "das", "dos", "em", "no", "na", "ltda", "me", "eireli", "sa"].includes(w)).slice(0, 3).join(" ");
}

export interface SegundaConta { fornecedor: string; loja: string; contas: Alerta[] }

/**
 * Alerta de mais de uma conta do mesmo fornecedor (na mesma loja) vencendo: vencidas, hoje ou nos próximos 7 dias.
 * Ex.: Enel vencida em 10/10 e Enel vencendo em 10/11; ou duas Sabesp vencendo na mesma semana.
 */
export function segundasContas(alertas: Alerta[]): SegundaConta[] {
  const grupos = new Map<string, Alerta[]>();
  for (const a of alertas) {
    const k = chaveFornecedor(a.conta.favorecido || a.conta.desc);
    if (!k) continue;
    const chave = `${a.conta.tenantId || ""}|${k}`;
    grupos.set(chave, [...(grupos.get(chave) || []), a]);
  }
  const out: SegundaConta[] = [];
  for (const lista of grupos.values()) {
    if (lista.length < 2) continue;
    const ordenada = [...lista].sort((x, y) => x.dias - y.dias);
    const proximas = ordenada.filter((a) => a.dias <= 7);
    if (proximas.length < 2) continue;
    // Nome limpo do fornecedor ("Enel"), sem mês/parcela; se não sobrar nada, usa a descrição.
    const chave = chaveFornecedor(ordenada[0].conta.favorecido || ordenada[0].conta.desc);
    const nome = ordenada[0].conta.favorecido ? ordenada[0].conta.favorecido.trim() : chave ? chave.replace(/\b\w/g, (c) => c.toUpperCase()) : String(ordenada[0].conta.desc || "").trim();
    out.push({ fornecedor: nome, loja: ordenada[0].loja, contas: proximas });
  }
  return out.sort((a, b) => a.contas[0].dias - b.contas[0].dias);
}

const prazoCurto = (a: Alerta) => (a.dias < 0 ? `vencida em ${br(String(a.conta.vencimento))}` : a.dias === 0 ? "vence hoje" : `vence em ${br(String(a.conta.vencimento))}`);

interface FaixaProps { alertas: Alerta[]; onVerCentral?: () => void }

/** Faixa de alerta crítico: aparece quando há contas vencidas ou vencendo hoje. */
export const FaixaAlertaVencimentos: React.FC<FaixaProps> = ({ alertas, onVerCentral }) => {
  const vencidas = alertas.filter((a) => a.farol === "vencida");
  const hoje = alertas.filter((a) => a.farol === "hoje");
  const em3dias = alertas.filter((a) => a.dias >= 1 && a.dias <= 3);
  const segundas = segundasContas(alertas);
  if (!vencidas.length && !hoje.length && !em3dias.length && !segundas.length) return null;
  const total = [...vencidas, ...hoje].reduce((s, a) => s + (Number(a.conta.value) || 0), 0);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-red-800 bg-gradient-to-r from-red-900 via-rose-950 to-amber-950 p-4 text-white shadow-lg md:flex-row md:items-center md:justify-between" role="alert">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 animate-pulse items-center justify-center rounded-xl border border-red-500/40 bg-red-600/30"><BellRing className="h-5 w-5 text-red-300" /></div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-red-800 bg-red-950/80 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-red-300">🚨 Alerta de vencimentos</span>
            <span className="text-[10px] font-semibold text-amber-300">Base: {br(hojeLocal())}</span>
          </div>
          <p className="mt-1 text-xs text-stone-200">
            {vencidas.length + hoje.length > 0 && <><b className="text-white">{vencidas.length + hoje.length} conta{vencidas.length + hoje.length === 1 ? "" : "s"} urgente{vencidas.length + hoje.length === 1 ? "" : "s"}</b>
            {" "}({vencidas.length} vencida{vencidas.length === 1 ? "" : "s"} e {hoje.length} vencendo hoje), somando <b className="text-amber-300">{brl(total)}</b>.</>}
            {em3dias.length > 0 && <> {vencidas.length + hoje.length > 0 ? "Mais" : "Atenção:"} <b className="text-white">{em3dias.length}</b> vence{em3dias.length === 1 ? "" : "m"} nos próximos 3 dias ({brl(em3dias.reduce((s, a) => s + (Number(a.conta.value) || 0), 0))}).</>}
          </p>
          {segundas.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs" aria-label="Segunda conta do mesmo fornecedor">
              {segundas.slice(0, 4).map((g) => (
                <li key={`${g.loja}-${g.fornecedor}`} className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-amber-100">
                  🔁 <b className="text-white">{g.contas.length === 2 ? "2ª conta" : `${g.contas.length} contas`} de {g.fornecedor}</b> ({g.loja}): {g.contas.map((a) => `${prazoCurto(a)} (${brl(Number(a.conta.value) || 0)})`).join(" · ")}
                </li>
              ))}
              {segundas.length > 4 && <li className="text-amber-200">+ {segundas.length - 4} fornecedor(es) com a mesma situação</li>}
            </ul>
          )}
        </div>
      </div>
      {onVerCentral && (
        <button type="button" onClick={onVerCentral} className="flex shrink-0 items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500">
          Ver central de alertas <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

interface CentralProps {
  alertas: Alerta[];
  onMarcarPaga?: (conta: BillItem) => Promise<void> | void;
  /** Contas já pagas (cartão "Pagas"). */
  pagas?: Array<{ conta: BillItem; loja: string }>;
  /** Volta a conta paga para "em aberto". */
  onReabrir?: (conta: BillItem) => Promise<void> | void;
  /** Abre a edição da conta. */
  onEditar?: (conta: BillItem) => void;
  /** Avisa quais cartões estão ligados (o PDF/Excel do relatório segue essa escolha). */
  onCartoesVisiveis?: (cartoes: Cartao[]) => void;
}

export type Cartao = Farol | "paga";
export const TITULO_CARTAO: Record<Cartao, string> = { vencida: "Vencidas", hoje: "Vencem hoje", semana: "Próximos 7 dias", mes: "De 8 a 30 dias", paga: "Pagas" };
/** Em qual cartão do farol a conta aparece (null = em aberto com mais de 30 dias: não aparece no farol). */
export function cartaoDaConta(vencimento: string, paga: boolean): Cartao | null {
  if (paga) return "paga";
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(vencimento || ""))) return null;
  const dias = Math.round((Date.parse(`${String(vencimento).slice(0, 10)}T12:00:00`) - Date.parse(`${hojeLocal()}T12:00:00`)) / 86400000);
  return dias < 0 ? "vencida" : dias === 0 ? "hoje" : dias <= 7 ? "semana" : dias <= 30 ? "mes" : null;
}
const CARTOES: Cartao[] = ["vencida", "hoje", "semana", "mes", "paga"];
const VISUAL: Record<Cartao, { titulo: string; emoji: string; cor: string; fundo: string; borda: string; barra: string }> = {
  ...FAROL,
  paga: { titulo: "Pagas", emoji: "✅", cor: "text-sky-700", fundo: "bg-sky-50", borda: "border-sky-200", barra: "bg-sky-500" },
};
const CHAVE_CARTOES = "farol_cartoes_visiveis";

/** Central de alertas em farol: vencidas → hoje → 7 dias → 30 dias (e as pagas), cada lista em ordem de vencimento. */
export const CentralAlertasVencimento: React.FC<CentralProps> = ({ alertas, onMarcarPaga, pagas, onReabrir, onEditar, onCartoesVisiveis }) => {
  const [salvando, setSalvando] = useState<string | null>(null);
  // Some da lista assim que é marcada/reaberta; volta só se a gravação falhar.
  const [pagasAgora, setPagasAgora] = useState<Set<string>>(new Set());
  const [reabertasAgora, setReabertasAgora] = useState<Set<string>>(new Set());
  const [limitePagas, setLimitePagas] = useState(30);
  // Quando os dados chegam (a conta já aparece como paga / voltou a ficar em aberto), o "esconder enquanto salva" sai,
  // para a conta poder voltar ao cartão certo se for reaberta ou paga de novo.
  useEffect(() => {
    const idsPagas = new Set((pagas || []).map((p) => p.conta.id));
    setPagasAgora((prev) => { const n = new Set([...prev].filter((id) => !idsPagas.has(id))); return n.size === prev.size ? prev : n; });
    setReabertasAgora((prev) => { const n = new Set([...prev].filter((id) => idsPagas.has(id))); return n.size === prev.size ? prev : n; });
  }, [pagas]);
  const temPagas = Array.isArray(pagas);
  // Quais cartões mostrar (fica lembrado neste navegador). Padrão: os 4 do farol; "Pagas" a pessoa liga quando quiser.
  const [visiveis, setVisiveis] = useState<Set<Cartao>>(() => {
    try { const v = JSON.parse(localStorage.getItem(CHAVE_CARTOES) || "null"); if (Array.isArray(v) && v.length) return new Set(v.filter((c: any) => CARTOES.includes(c))); } catch {}
    return new Set<Cartao>(["vencida", "hoje", "semana", "mes"]);
  });
  const gravarVisiveis = (n: Set<Cartao>) => { setVisiveis(n); try { localStorage.setItem(CHAVE_CARTOES, JSON.stringify([...n])); } catch {} };
  useEffect(() => { onCartoesVisiveis?.(CARTOES.filter((c) => visiveis.has(c) && (c !== "paga" || Array.isArray(pagas)))); }, [visiveis]); // eslint-disable-line react-hooks/exhaustive-deps
  const alternar = (c: Cartao) => { const n = new Set(visiveis); if (n.has(c)) n.delete(c); else n.add(c); gravarVisiveis(n); };

  const listaPagas = useMemo(() => (pagas || [])
    .filter((p) => !reabertasAgora.has(p.conta.id))
    .sort((a, b) => String(b.conta.paidAt || b.conta.vencimento || "").localeCompare(String(a.conta.paidAt || a.conta.vencimento || ""))), [pagas, reabertasAgora]);
  const grupos = useMemo(() => {
    const abertos = ORDEM.map((f) => {
      const itens = alertas.filter((a) => a.farol === f && !pagasAgora.has(a.conta.id));
      return { c: f as Cartao, itens: itens.map((a) => ({ conta: a.conta, loja: a.loja, dias: a.dias })), total: itens.reduce((s, a) => s + (Number(a.conta.value) || 0), 0) };
    });
    const pg = { c: "paga" as Cartao, itens: listaPagas.map((p) => ({ conta: p.conta, loja: p.loja, dias: 0 })), total: listaPagas.reduce((s, p) => s + (Number(p.conta.value) || 0), 0) };
    return temPagas ? [...abertos, pg] : abertos;
  }, [alertas, pagasAgora, listaPagas, temPagas]);
  const mostrados = grupos.filter((g) => visiveis.has(g.c));
  const maior = Math.max(1, ...mostrados.map((g) => g.total));
  const prazo = (dias: number) => (dias < 0 ? `${-dias} dia${dias === -1 ? "" : "s"} de atraso` : dias === 0 ? "vence hoje" : `em ${dias} dia${dias === 1 ? "" : "s"}`);

  const executar = async (id: string, marcar: (fn: (s: Set<string>) => Set<string>) => void, acao: () => Promise<void> | void) => {
    setSalvando(id);
    marcar((prev) => new Set(prev).add(id));
    try { await acao(); } catch { marcar((prev) => { const n = new Set(prev); n.delete(id); return n; }); } finally { setSalvando(null); }
  };

  return (
    <div id="central-alertas-vencimento" className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#e5eaf1] bg-white px-3 py-2" role="group" aria-label="Cartões visíveis">
        <span className="mr-1 text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Mostrar cartões:</span>
        {grupos.map((g) => {
          const on = visiveis.has(g.c);
          return (
            <button key={g.c} type="button" aria-pressed={on} onClick={() => alternar(g.c)}
              className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${on ? `${VISUAL[g.c].borda} ${VISUAL[g.c].fundo} ${VISUAL[g.c].cor}` : "border-[#e5eaf1] bg-white text-[#94a3b8] line-through"}`}>
              {VISUAL[g.c].emoji} {VISUAL[g.c].titulo} ({g.itens.length})
            </button>
          );
        })}
        <button type="button" onClick={() => gravarVisiveis(new Set(grupos.map((g) => g.c)))} className="ml-auto rounded-full border border-[#dbe5f6] px-3 py-1 text-[11px] font-bold text-[#315bc5] hover:bg-[#f1f6ff]">Mostrar todos</button>
      </div>

      {mostrados.length === 0 && <p className="rounded-xl border border-dashed border-[#dbe5f6] bg-white px-4 py-6 text-center text-xs text-[#69778c]">Nenhum cartão escolhido. Clique em um dos cartões acima para mostrar.</p>}

      {mostrados.length > 0 && <div className={`grid grid-cols-2 gap-3 ${mostrados.length >= 5 ? "lg:grid-cols-5" : mostrados.length === 3 ? "lg:grid-cols-3" : mostrados.length === 1 ? "lg:grid-cols-1" : mostrados.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-4"}`}>
        {mostrados.map(({ c, itens, total }) => (
          <div key={c} className={`rounded-2xl border ${VISUAL[c].borda} ${VISUAL[c].fundo} px-4 py-3`}>
            <p className={`text-[10px] font-extrabold uppercase tracking-widest ${VISUAL[c].cor}`}>{VISUAL[c].emoji} {VISUAL[c].titulo}</p>
            <p className={`mt-1 text-lg font-black ${VISUAL[c].cor}`}>{brl(total)}</p>
            <p className="text-[10px] text-[#69778c]">{itens.length} conta{itens.length === 1 ? "" : "s"}</p>
            <div className="mt-2 h-1.5 rounded-full bg-white/70"><div className={`h-full rounded-full ${VISUAL[c].barra}`} style={{ width: `${total ? Math.max(4, (total / maior) * 100) : 0}%` }} /></div>
          </div>
        ))}
      </div>}
      <div className="grid gap-3 lg:grid-cols-2">
        {mostrados.map(({ c, itens }) => {
          const ehPaga = c === "paga";
          const exibidos = ehPaga ? itens.slice(0, limitePagas) : itens;
          return (
            <div key={c} className={`overflow-hidden rounded-2xl border ${VISUAL[c].borda} bg-white`}>
              <div className={`flex items-center justify-between px-4 py-2.5 ${VISUAL[c].fundo}`}>
                <h4 className={`text-xs font-extrabold ${VISUAL[c].cor}`}>{VISUAL[c].emoji} {VISUAL[c].titulo}</h4>
                <span className="text-[10px] text-[#69778c]">{itens.length} conta{itens.length === 1 ? "" : "s"}</span>
              </div>
              {itens.length === 0 ? <p className="px-4 py-4 text-xs text-[#94a3b8]">{ehPaga ? "Nenhuma conta paga aqui." : "Nenhuma conta aqui. 👍"}</p> : (
                <div className="max-h-72 divide-y divide-[#f0f4fb] overflow-y-auto">
                  {exibidos.map((a) => (
                    <div key={a.conta.id} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                      <div className="min-w-0">
                        <b className="block truncate text-[#152238]">{rotuloConta(a.conta)}</b>
                        <span className="text-[10px] text-[#8ea1be]">
                          {ehPaga
                            ? <>paga em {br(String(a.conta.paidAt || ""))}{a.conta.pagoPor === "conciliacao" ? " (extrato)" : ""} · venc. {br(String(a.conta.vencimento))}</>
                            : <>{br(String(a.conta.vencimento))} · {prazo(a.dias)}</>}
                          {" "}· {a.loja}{a.conta.cat ? ` · ${a.conta.cat}` : ""}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <b className="text-[#152238]">{brl(Number(a.conta.value) || 0)}</b>
                        {onEditar && (
                          <button type="button" onClick={() => onEditar(a.conta)} title="Editar a conta" aria-label={`Editar ${a.conta.desc}`} className="flex items-center gap-1 rounded-lg border border-[#dbe5f6] px-2 py-1 text-[10px] font-bold text-[#315bc5] hover:bg-[#f1f6ff]">
                            <Pencil className="h-3 w-3" /> Editar
                          </button>
                        )}
                        {!ehPaga && onMarcarPaga && (
                          <button type="button" disabled={salvando === a.conta.id} onClick={() => executar(a.conta.id, setPagasAgora, () => onMarcarPaga(a.conta))} title="Marcar como paga" className="flex items-center gap-1 rounded-lg border border-emerald-300 px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
                            <CheckCircle2 className="h-3 w-3" /> Paga
                          </button>
                        )}
                        {ehPaga && onReabrir && (
                          <button type="button" disabled={salvando === a.conta.id} onClick={() => executar(a.conta.id, setReabertasAgora, () => onReabrir(a.conta))} title="Voltar para em aberto" aria-label={`Desfazer pagamento de ${a.conta.desc}`} className="flex items-center gap-1 rounded-lg border border-amber-300 px-2 py-1 text-[10px] font-bold text-amber-700 hover:bg-amber-50 disabled:opacity-50">
                            <RotateCcw className="h-3 w-3" /> Desfazer pagamento
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {ehPaga && itens.length > exibidos.length && (
                    <button type="button" onClick={() => setLimitePagas((n) => n + 30)} className="w-full px-4 py-2 text-center text-[11px] font-bold text-[#315bc5] hover:bg-[#f8faff]">Mostrar mais {Math.min(30, itens.length - exibidos.length)} de {itens.length - exibidos.length} restantes</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
