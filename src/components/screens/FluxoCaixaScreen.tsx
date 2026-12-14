import React, { useMemo, useState } from "react";
import { rotuloConta } from "../../utils/contas";
import { ManualEntry, BillItem, FranchiseUnit, Business } from "../../types";
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, CalendarDays, Info, Wallet } from "lucide-react";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { isIntercompanyEntry } from "../../utils/intercompany";
import { estimarEntradas, estimarRecorrentes } from "../../utils/previsao";
import type { ContaReceber } from "../../utils/contasReceber";

interface Props {
  manualEntries: ManualEntry[];
  bills: BillItem[];
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  /** Passa lançamentos gravados sem loja para uma loja (só quando a pessoa confirma). */
  onMoverLancamentos?: (ids: string[], unidadeId: string) => Promise<void>;
  /** Contas a receber em aberto entram como entradas previstas. */
  contasReceber?: ContaReceber[];
}

const HORIZONTES = [5, 15, 25, 30, 60, 90] as const;
type Horizonte = (typeof HORIZONTES)[number];

const fmt = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const br = (iso: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");

interface Movimento { id: string; data: string; tipo: "entrada" | "saida"; descricao: string; categoria: string; unidade: string; valor: number; origem: string; vencida?: boolean }

/**
 * Fluxo de caixa: o que já entrou/saiu (realizado) e o que vai entrar/sair nos próximos 5, 15, 25 ou 30 dias.
 * - Realizado: lançamentos (manuais, extrato/conciliação, notas pagas) até hoje.
 * - Previsto: contas a pagar em aberto com vencimento no período + lançamentos com data futura.
 * Obedece a unidade/franquia escolhida no menu.
 */
export const FluxoCaixaScreen: React.FC<Props> = ({ manualEntries, bills, franchises, businesses, currentTenantId, currentBusinessId, onMoverLancamentos, contasReceber = [] }) => {
  const [horizonte, setHorizonte] = useState<Horizonte>(15);
  // Estimativas (recorrências e média de entradas por dia da semana): só na tela, nada é gravado.
  const [comEstimativas, setComEstimativas] = useState(false);
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const nomeUnidade = (id?: string) => franchises.find((f) => f.id === id)?.name || "Sem unidade";

  const hoje = isoLocal(new Date());
  const fim = (() => { const d = new Date(); d.setDate(d.getDate() + horizonte); return isoLocal(d); })();

  const lancamentos = useMemo(
    () => (manualEntries || []).filter((e) => !isIntercompanyEntry(e) && noEscopo(e.tenant, escopo, franchises)),
    [manualEntries, escopo, franchises],
  );
  // Lançamentos gravados sem loja (como "Matriz/Rede", vazio ou código antigo): não pertencem a nenhuma
  // unidade e por isso não entram na visão de uma franquia/unidade. A tela mostra e deixa escolher a loja.
  const semLoja = useMemo(() => {
    if (escopo.redeToda) return [] as ManualEntry[];
    return (manualEntries || []).filter((e) => {
      if (isIntercompanyEntry(e)) return false;
      const t = String(e.tenant || "");
      if (franchises.some((f) => f.id === t)) return false;
      if (escopo.marcaId && t === escopo.marcaId) return false; // já aparece nesta marca
      if (businesses.some((b) => b.id === t)) return false; // é de outra marca
      return true;
    }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [manualEntries, escopo, franchises, businesses]);
  const [verSemLoja, setVerSemLoja] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [lojaDestino, setLojaDestino] = useState("");
  const [movendo, setMovendo] = useState(false);
  const rotuloTenant = (t?: string) => (!t ? "sem unidade" : t === "dono" ? "Matriz / Rede" : t === "all" || t === "equipe" ? "Rede" : `código “${t}”`);
  const moverMarcados = async () => {
    if (!onMoverLancamentos || !lojaDestino || marcados.size === 0) return;
    const loja = franchises.find((f) => f.id === lojaDestino)?.name || lojaDestino;
    if (!window.confirm(`Passar ${marcados.size} lançamento(s) para a loja ${loja}? Só a loja do lançamento muda; valor, data e descrição continuam iguais.`)) return;
    setMovendo(true);
    try { await onMoverLancamentos([...marcados], lojaDestino); setMarcados(new Set()); }
    finally { setMovendo(false); }
  };

  const contas = useMemo(() => (bills || []).filter((b) => noEscopo(b.tenantId, escopo, franchises)), [bills, escopo, franchises]);

  // Realizado até hoje (entradas − saídas)
  const realizado = useMemo(() => {
    let entradas = 0;
    let saidas = 0;
    for (const e of lancamentos) {
      if (String(e.date || "").slice(0, 10) > hoje) continue;
      if (e.type === "entrada") entradas += Number(e.value) || 0; else saidas += Number(e.value) || 0;
    }
    return { entradas, saidas, saldo: entradas - saidas };
  }, [lancamentos, hoje]);

  // Contas vencidas e ainda em aberto (precisam de atenção, entram como saída imediata)
  const vencidas = useMemo(() => contas.filter((b) => b.status !== "paid" && String(b.vencimento || "").slice(0, 10) < hoje), [contas, hoje]);
  const totalVencidas = vencidas.reduce((s, b) => s + (Number(b.value) || 0), 0);

  // Movimentos previstos no período (de hoje até hoje + horizonte)
  const previstos = useMemo<Movimento[]>(() => {
    const lista: Movimento[] = [];
    for (const b of contas) {
      const v = String(b.vencimento || "").slice(0, 10);
      if (b.status === "paid" || v < hoje || v > fim) continue;
      lista.push({ id: `b-${b.id}`, data: v, tipo: "saida", descricao: rotuloConta(b) || "Conta a pagar", categoria: b.cat || "", unidade: nomeUnidade(b.tenantId), valor: Number(b.value) || 0, origem: "Conta a pagar" });
    }
    for (const c of contasReceber) {
      const v = String(c.vencimento || "").slice(0, 10);
      if (c.status !== "aberta" || v < hoje || v > fim || !noEscopo(c.tenantId, escopo, franchises)) continue;
      lista.push({ id: `r-${c.id}`, data: v, tipo: "entrada", descricao: `${c.cliente}${c.descricao ? ` — ${c.descricao}` : ""}`, categoria: c.categoria || "Conta a receber", unidade: nomeUnidade(c.tenantId), valor: Number(c.valor) || 0, origem: "Conta a receber" });
    }
    if (comEstimativas) {
      for (const x of [...estimarRecorrentes(contas, lancamentos, hoje, fim), ...estimarEntradas(lancamentos, hoje, fim)]) {
        lista.push({ id: x.id, data: x.data, tipo: x.tipo, descricao: x.descricao, categoria: x.categoria, unidade: x.tenant ? nomeUnidade(x.tenant) : escopo.rotulo, valor: x.valor, origem: x.origem });
      }
    }
    for (const e of lancamentos) {
      const d = String(e.date || "").slice(0, 10);
      if (d <= hoje || d > fim) continue;
      lista.push({ id: `e-${e.id}`, data: d, tipo: e.type === "entrada" ? "entrada" : "saida", descricao: e.desc || (e.type === "entrada" ? "Entrada" : "Saída"), categoria: e.catName || "", unidade: nomeUnidade(e.tenant), valor: Number(e.value) || 0, origem: e.type === "entrada" ? "Recebimento previsto" : "Lançamento" });
    }
    return lista.sort((a, b) => a.data.localeCompare(b.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contas, lancamentos, hoje, fim, contasReceber, comEstimativas]);

  const entradasPrevistas = previstos.filter((m) => m.tipo === "entrada").reduce((s, m) => s + m.valor, 0);
  const saidasPrevistas = previstos.filter((m) => m.tipo === "saida").reduce((s, m) => s + m.valor, 0);
  const saldoFinal = realizado.saldo - totalVencidas + entradasPrevistas - saidasPrevistas;

  // Extrato previsto: uma linha por conta/recebimento, com o saldo acumulado mudando a cada linha.
  // Começa no saldo realizado, desconta as contas vencidas em aberto e segue pelos vencimentos do período.
  const linhas = useMemo(() => {
    const movs: Movimento[] = [
      ...vencidas
        .slice()
        .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
        .map((b) => ({ id: `v-${b.id}`, data: String(b.vencimento || "").slice(0, 10), tipo: "saida" as const, descricao: rotuloConta(b) || "Conta a pagar", categoria: b.cat || "", unidade: nomeUnidade(b.tenantId), valor: Number(b.value) || 0, origem: "Conta vencida em aberto", vencida: true })),
      ...previstos,
    ];
    let saldo = realizado.saldo;
    return movs.map((m) => { saldo += m.tipo === "entrada" ? m.valor : -m.valor; return { ...m, saldo }; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vencidas, previstos, realizado.saldo]);

  const primeiroNegativo = realizado.saldo < 0 ? null : linhas.find((l) => l.saldo < 0);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-widest text-[#2563eb]">Financeiro</p>
          <h2 className="text-xl font-extrabold text-[#0f2240]">Fluxo de Caixa</h2>
          <p className="mt-1 text-sm text-[#4b5e7a]">{escopo.rotulo} · realizado até hoje e previsão dos próximos dias</p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-[#e5eaf1] bg-white p-1" role="group" aria-label="Horizonte do fluxo de caixa">
          {HORIZONTES.map((h) => (
            <button key={h} type="button" onClick={() => setHorizonte(h)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${horizonte === h ? "bg-[#2563eb] text-white" : "text-[#334155] hover:bg-[#f1f5f9]"}`}>
              Próximos {h} dias
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 rounded-xl border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-semibold text-[#334155]" title="Despesas que se repetem todo mês e a média das entradas de cada dia da semana (ajustada pelo mês do ano). Só aparecem aqui; nada é gravado.">
          <input type="checkbox" checked={comEstimativas} onChange={(e) => setComEstimativas(e.target.checked)} aria-label="Incluir estimativas" />
          Incluir estimativas (recorrências e vendas)
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#e8edf5] bg-white p-4">
          <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#4b5e7a]"><Wallet className="h-3.5 w-3.5" /> Saldo realizado</p>
          <p className={`text-xl font-black tabular-nums ${realizado.saldo >= 0 ? "text-emerald-600" : "text-red-600"}`}>{fmt(realizado.saldo)}</p>
          <p className="text-[10px] text-[#8ea1be]">Entrou {fmt(realizado.entradas)} · Saiu {fmt(realizado.saidas)} · {lancamentos.filter((e) => String(e.date || "").slice(0, 10) <= hoje).length} lançamento(s)</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-red-700">Vencidas em aberto</p>
          <p className="text-xl font-black tabular-nums text-red-700">{fmt(totalVencidas)}</p>
          <p className="text-[10px] text-red-600">{vencidas.length} conta(s) para pagar já</p>
        </div>
        <div className="rounded-xl border border-[#e8edf5] bg-white p-4">
          <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#4b5e7a]"><ArrowUpCircle className="h-3.5 w-3.5 text-emerald-600" /> Entradas previstas</p>
          <p className="text-xl font-black tabular-nums text-emerald-600">{fmt(entradasPrevistas)}</p>
          <p className="text-[10px] text-[#8ea1be]">próximos {horizonte} dias</p>
        </div>
        <div className="rounded-xl border border-[#e8edf5] bg-white p-4">
          <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#4b5e7a]"><ArrowDownCircle className="h-3.5 w-3.5 text-red-600" /> Saídas previstas</p>
          <p className="text-xl font-black tabular-nums text-red-600">{fmt(saidasPrevistas)}</p>
          <p className="text-[10px] text-[#8ea1be]">{previstos.filter((m) => m.tipo === "saida").length} vencimento(s)</p>
        </div>
        <div className={`rounded-xl border p-4 ${saldoFinal >= 0 ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#4b5e7a]">Saldo previsto em {br(fim)}</p>
          <p className={`text-xl font-black tabular-nums ${saldoFinal >= 0 ? "text-emerald-700" : "text-red-700"}`}>{fmt(saldoFinal)}</p>
          <p className="text-[10px] text-[#8ea1be]">realizado − vencidas + entradas − saídas</p>
        </div>
      </div>

      {semLoja.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
              <span>
                <b>{semLoja.length} lançamento(s) estão gravados sem loja</b> (entradas {fmt(semLoja.filter((e) => e.type === "entrada").reduce((t, e) => t + (Number(e.value) || 0), 0))} · saídas {fmt(semLoja.filter((e) => e.type !== "entrada").reduce((t, e) => t + (Number(e.value) || 0), 0))}).
                {" "}Por isso não entram no fluxo de <b>{escopo.rotulo}</b> nem nos gráficos das unidades. Escolha a loja certa de cada um.
              </span>
            </p>
            <button type="button" onClick={() => setVerSemLoja((v) => !v)} className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700">{verSemLoja ? "Esconder" : "Ver e escolher a loja"}</button>
          </div>
          {verSemLoja && (
            <div className="mt-3 overflow-hidden rounded-lg border border-amber-200 bg-white text-[#0f2240]">
              {onMoverLancamentos && escopo.unidades.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-b border-amber-100 bg-amber-50/60 px-3 py-2">
                  <span className="font-semibold">{marcados.size} marcado(s) →</span>
                  <select aria-label="Loja de destino" value={lojaDestino} onChange={(e) => setLojaDestino(e.target.value)} className="rounded-lg border border-[#e5eaf1] bg-white px-2 py-1">
                    <option value="">Escolha a loja…</option>
                    {escopo.unidades.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                  <button type="button" disabled={!lojaDestino || marcados.size === 0 || movendo} onClick={moverMarcados} className="rounded-lg bg-[#2563eb] px-3 py-1 font-bold text-white disabled:opacity-50">{movendo ? "Salvando…" : "Passar para a loja"}</button>
                </div>
              )}
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#f8fafd] text-[10px] uppercase tracking-wide text-[#4b5e7a]">
                    <tr>
                      <th className="px-3 py-2 text-left"><input type="checkbox" aria-label="Marcar todos" checked={marcados.size === semLoja.length} onChange={(e) => setMarcados(e.target.checked ? new Set(semLoja.map((x) => x.id)) : new Set())} /></th>
                      <th className="px-3 py-2 text-left">Data</th><th className="px-3 py-2 text-left">Descrição</th><th className="px-3 py-2 text-left">Categoria</th><th className="px-3 py-2 text-left">Gravado como</th><th className="px-3 py-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0f4f9]">
                    {semLoja.slice(0, 500).map((e) => (
                      <tr key={e.id}>
                        <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Marcar ${e.desc}`} checked={marcados.has(e.id)} onChange={(ev) => setMarcados((m) => { const n = new Set(m); if (ev.target.checked) n.add(e.id); else n.delete(e.id); return n; })} /></td>
                        <td className="whitespace-nowrap px-3 py-1.5">{br(String(e.date || ""))}</td>
                        <td className="max-w-[260px] truncate px-3 py-1.5 font-semibold" title={e.desc}>{e.desc}</td>
                        <td className="px-3 py-1.5 text-[#4b5e7a]">{e.catName}</td>
                        <td className="px-3 py-1.5 text-[#8ea1be]">{rotuloTenant(e.tenant)}</td>
                        <td className={`px-3 py-1.5 text-right font-mono ${e.type === "entrada" ? "text-emerald-700" : "text-red-700"}`}>{e.type === "entrada" ? "" : "−"}{fmt(Number(e.value) || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {!escopo.redeToda && lancamentos.length === 0 && semLoja.length === 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-[#dbe5f6] bg-[#f8faff] p-4 text-xs text-[#315bc5]">
          <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <p>Nenhum lançamento encontrado nas lojas de <b>{escopo.rotulo}</b> ({escopo.unidades.map((u) => u.name).join(", ") || "nenhuma loja cadastrada"}). Confira em Pagamentos e Despesas em qual loja os lançamentos foram gravados.</p>
        </div>
      )}

      {(realizado.saldo < 0 || primeiroNegativo) && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-600" />
          <p className="text-xs text-red-700">
            {realizado.saldo < 0
              ? <><b>O saldo realizado já está negativo</b> ({fmt(realizado.saldo)}).</>
              : primeiroNegativo!.vencida
                ? <><b>Pagando as contas vencidas em aberto, o caixa fica negativo</b> ({fmt(primeiroNegativo!.saldo)} depois de “{primeiroNegativo!.descricao}”).</>
                : <><b>O caixa fica negativo em {br(primeiroNegativo!.data)}</b> ({fmt(primeiroNegativo!.saldo)} depois de “{primeiroNegativo!.descricao}”).</>}
            {" "}Revise os pagamentos ou antecipe recebimentos.
          </p>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#e8edf5] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8edf5] px-4 py-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#2563eb]" />
            <h3 className="text-sm font-bold text-[#0f2240]">Extrato previsto — até {br(fim)}</h3>
          </div>
          <p className="text-[10px] text-[#8ea1be]">Uma linha por conta ou recebimento, na ordem do vencimento</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead className="bg-[#f8fafd] text-[10px] uppercase tracking-wide text-[#4b5e7a]">
              <tr>
                <th className="px-4 py-2 text-left">Vencimento</th>
                <th className="px-4 py-2 text-left">Descrição</th>
                <th className="px-4 py-2 text-left">Categoria · Unidade</th>
                <th className="px-4 py-2 text-right">Entrada</th>
                <th className="px-4 py-2 text-right">Saída</th>
                <th className="px-4 py-2 text-right">Saldo acumulado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f4f9]">
              <tr className="bg-[#f8fafd]">
                <td className="whitespace-nowrap px-4 py-2 font-semibold">{br(hoje)} <span className="text-[10px] font-normal text-[#8ea1be]">hoje</span></td>
                <td className="px-4 py-2 font-semibold text-[#0f2240]" colSpan={4}>Saldo realizado até hoje <span className="font-normal text-[#8ea1be]">(entrou {fmt(realizado.entradas)} · saiu {fmt(realizado.saidas)})</span></td>
                <td className={`px-4 py-2 text-right font-mono font-bold ${realizado.saldo >= 0 ? "text-[#0f2240]" : "text-red-700"}`}>{fmt(realizado.saldo)}</td>
              </tr>
              {linhas.map((l) => (
                <tr key={l.id} className={l.vencida ? "bg-red-50/50" : ""}>
                  <td className="whitespace-nowrap px-4 py-2 font-semibold">
                    {br(l.data)} <span className="text-[10px] font-normal text-[#8ea1be]">{diaSemana(l.data)}</span>
                    {l.vencida && <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-700">vencida</span>}
                  </td>
                  <td className="max-w-[280px] px-4 py-2">
                    <div className="truncate font-semibold text-[#0f2240]" title={l.descricao}>{l.descricao}</div>
                    <div className={`text-[10px] ${/estim/i.test(l.origem) ? "font-bold text-violet-600" : "text-[#8ea1be]"}`}>{l.origem}</div>
                  </td>
                  <td className="px-4 py-2 text-[#4b5e7a]">{[l.categoria, l.unidade].filter(Boolean).join(" · ")}</td>
                  <td className="px-4 py-2 text-right font-mono text-emerald-700">{l.tipo === "entrada" ? fmt(l.valor) : ""}</td>
                  <td className="px-4 py-2 text-right font-mono text-red-700">{l.tipo === "saida" ? fmt(l.valor) : ""}</td>
                  <td className={`px-4 py-2 text-right font-mono font-bold ${l.saldo >= 0 ? "text-[#0f2240]" : "text-red-700"}`}>{fmt(l.saldo)}</td>
                </tr>
              ))}
              {previstos.length === 0 && (
                <tr>
                  <td className="px-4 py-3 text-center text-[#8ea1be]" colSpan={6}>Nenhuma conta a pagar nem recebimento previsto nos próximos {horizonte} dias.</td>
                </tr>
              )}
            </tbody>
            <tfoot className="border-t-2 border-[#e5eaf1] bg-[#f8fafd]">
              <tr>
                <td className="px-4 py-2 font-bold" colSpan={3}>Saldo previsto em {br(fim)}</td>
                <td className="px-4 py-2 text-right font-mono font-bold text-emerald-700">{fmt(entradasPrevistas)}</td>
                <td className="px-4 py-2 text-right font-mono font-bold text-red-700">{fmt(totalVencidas + saidasPrevistas)}</td>
                <td className={`px-4 py-2 text-right font-mono font-black ${saldoFinal >= 0 ? "text-emerald-700" : "text-red-700"}`}>{fmt(saldoFinal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
