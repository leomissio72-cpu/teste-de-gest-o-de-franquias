import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { CheckCircle2, HandCoins, Pencil, RotateCcw, Trash2, XCircle } from "lucide-react";
import type { Business, CloudState, FranchiseUnit, UserSession } from "../../types";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { CATEGORIAS_RECEBER, situacaoReceber, type ContaReceber } from "../../utils/contasReceber";
import { acaoContaReceberAPI, salvarContaReceberAPI } from "../../api";
import { Anexos, type AnexoRef } from "../comum/Anexos";
import { HistoricoRegistro } from "../comum/HistoricoRegistro";

interface Props {
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  userSession: UserSession | null;
  contas: ContaReceber[];
  onState: (s: CloudState) => void;
}

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d?: string) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const campo = "w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none";
const rot = "mb-1 block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]";
const COR = { "Recebida": "bg-emerald-100 text-emerald-800", "Cancelada": "bg-slate-100 text-slate-600", "Atrasada": "bg-red-100 text-red-800", "Vence hoje": "bg-amber-100 text-amber-800", "A receber": "bg-sky-100 text-sky-800" } as const;

/** Contas a receber: quem deve à loja, quando e quanto; a baixa vira entrada no caixa e nos indicadores. */
export const ContasReceberScreen: React.FC<Props> = ({ franchises, businesses, currentTenantId, currentBusinessId, userSession, contas, onState }) => {
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const nome = (id?: string) => franchises.find((f) => f.id === id)?.name || "Sem unidade";
  const podeEditar = userSession?.profile !== "operador";
  const vazio = { id: "", tenantId: escopo.unidade?.id || (escopo.unidades.length === 1 ? escopo.unidades[0].id : ""), cliente: "", descricao: "", categoria: CATEGORIAS_RECEBER[0], valor: "", vencimento: hojeIso(), forma: "pix" };
  const [f, setF] = useState(vazio);
  const [anexos, setAnexos] = useState<AnexoRef[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [filtro, setFiltro] = useState<"abertas" | "atrasadas" | "recebidas" | "todas">("abertas");
  const [recebendo, setRecebendo] = useState<ContaReceber | null>(null);
  const [dataRec, setDataRec] = useState(hojeIso());
  const [valorRec, setValorRec] = useState("");
  const hoje = hojeIso();
  const doEscopo = contas.filter((c) => noEscopo(c.tenantId, escopo, franchises)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const lista = doEscopo.filter((c) => filtro === "todas" || (filtro === "recebidas" ? c.status === "recebida" : filtro === "atrasadas" ? c.status === "aberta" && c.vencimento < hoje : c.status === "aberta"));
  const soma = (xs: ContaReceber[]) => xs.reduce((t, c) => t + (Number(c.valor) || 0), 0);
  const abertas = doEscopo.filter((c) => c.status === "aberta");
  const atrasadas = abertas.filter((c) => c.vencimento < hoje);
  const prox30 = abertas.filter((c) => c.vencimento >= hoje && c.vencimento <= (() => { const d = new Date(); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); })());
  const recebidasMes = doEscopo.filter((c) => c.status === "recebida" && String(c.recebidoEm || "").slice(0, 7) === hoje.slice(0, 7));

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!f.tenantId) { toast.error("Escolha a unidade."); return; }
    setSalvando(true);
    try {
      const r = await salvarContaReceberAPI({ ...f, id: f.id || undefined, anexos });
      onState(r.state);
      toast.success(f.id ? "Conta a receber atualizada." : "Conta a receber cadastrada.");
      setF({ ...vazio, tenantId: f.tenantId }); setAnexos([]);
    } catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const acao = async (c: ContaReceber, a: "reabrir" | "cancelar" | "excluir") => {
    const msg = { reabrir: `Voltar "${c.cliente}" para em aberto? A entrada gerada pelo recebimento sai junto.`, cancelar: `Cancelar a conta de ${c.cliente} (${brl(c.valor)})?`, excluir: `Excluir a conta de ${c.cliente} (${brl(c.valor)})?` }[a];
    if (!window.confirm(msg)) return;
    try { const r = await acaoContaReceberAPI(c.id, a); onState(r.state); toast.success("Feito."); } catch (e: any) { toast.error(e?.message || "Não foi possível."); }
  };
  const confirmarRecebimento = async () => {
    if (!recebendo) return;
    try {
      const r = await acaoContaReceberAPI(recebendo.id, "receber", { data: dataRec, valor: valorRec || recebendo.valor });
      onState(r.state); toast.success(`Recebimento de ${recebendo.cliente} registrado: entrou no caixa e nos indicadores.`); setRecebendo(null);
    } catch (e: any) { toast.error(e?.message || "Não foi possível registrar."); }
  };
  const editar = (c: ContaReceber) => { setF({ id: c.id, tenantId: c.tenantId, cliente: c.cliente, descricao: c.descricao || "", categoria: c.categoria || CATEGORIAS_RECEBER[0], valor: String(c.valor).replace(".", ","), vencimento: c.vencimento, forma: c.forma || "pix" }); setAnexos((c.anexos as AnexoRef[]) || []); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Financeiro</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><HandCoins className="h-5 w-5" /> Contas a receber</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">{escopo.rotulo} · eventos, convênios, repasses e o que mais a loja tem para receber. Ao dar baixa, vira entrada no caixa, no Fluxo e no DRE.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Em aberto", soma(abertas), `${abertas.length} conta(s)`, "text-[#2554c7]"], ["Atrasadas", soma(atrasadas), `${atrasadas.length} conta(s)`, "text-red-700"], ["Próximos 30 dias", soma(prox30), `${prox30.length} conta(s)`, "text-[#152238]"], ["Recebido no mês", recebidasMes.reduce((t, c) => t + (Number(c.valorRecebido ?? c.valor) || 0), 0), `${recebidasMes.length} conta(s)`, "text-emerald-700"]].map(([t, v, s, cor]) => (
          <div key={String(t)} className="rounded-xl border border-[#e5eaf1] bg-white p-3"><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">{t}</span><b className={`block text-lg ${cor}`}>{brl(Number(v))}</b><span className="text-[10px] text-[#8ea1be]">{s}</span></div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {podeEditar && (
          <form onSubmit={salvar} className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Cadastro de conta a receber">
            <h3 className="text-sm font-bold text-[#152238]">{f.id ? "Editar conta a receber" : "Nova conta a receber"}</h3>
            <label className="block"><span className={rot}>Unidade *</span><select value={f.tenantId} onChange={(e) => setF({ ...f, tenantId: e.target.value })} className={campo} aria-label="Unidade da conta a receber"><option value="">Escolha a unidade…</option>{escopo.unidades.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="block"><span className={rot}>De quem vai receber *</span><input value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} placeholder="Cliente, empresa, convênio" className={campo} aria-label="Cliente da conta a receber" /></label>
            <label className="block"><span className={rot}>Descrição</span><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: buffet do evento de 12/11" className={campo} aria-label="Descrição da conta a receber" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label><span className={rot}>Valor (R$) *</span><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} className={campo} aria-label="Valor a receber" /></label>
              <label><span className={rot}>Recebe em *</span><input type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} className={campo} aria-label="Data prevista do recebimento" /></label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label><span className={rot}>Categoria</span><select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} className={campo} aria-label="Categoria da conta a receber">{CATEGORIAS_RECEBER.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label><span className={rot}>Forma</span><select value={f.forma} onChange={(e) => setF({ ...f, forma: e.target.value })} className={campo} aria-label="Forma do recebimento">{["pix", "boleto", "transferência", "cartão", "dinheiro", "outros"].map((x) => <option key={x}>{x}</option>)}</select></label>
            </div>
            <Anexos anexos={anexos} onChange={setAnexos} tenantId={f.tenantId || undefined} rotulo="Contrato, pedido ou comprovante (opcional)" />
            {f.id && <HistoricoRegistro registroId={f.id} />}
            <div className="flex gap-2">
              <button type="submit" disabled={salvando} className="flex-1 rounded-lg bg-[#3c63da] py-2 text-xs font-bold text-white disabled:opacity-50">{salvando ? "Salvando…" : f.id ? "Salvar alterações" : "Cadastrar conta a receber"}</button>
              {f.id && <button type="button" onClick={() => { setF(vazio); setAnexos([]); }} className="rounded-lg border border-[#e5eaf1] px-3 text-xs font-bold">Cancelar</button>}
            </div>
          </form>
        )}
        <div className={`space-y-2 ${podeEditar ? "lg:col-span-2" : "lg:col-span-3"}`}>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtro das contas a receber">
            {([["abertas", "Em aberto"], ["atrasadas", "Atrasadas"], ["recebidas", "Recebidas"], ["todas", "Todas"]] as const).map(([v, l]) => <button key={v} type="button" onClick={() => setFiltro(v)} className={`rounded-full border px-3 py-1 text-[11px] font-bold ${filtro === v ? "border-[#3c63da] bg-[#3c63da] text-white" : "border-[#dce4f0] text-[#334155]"}`}>{l}</button>)}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#e5eaf1] bg-white">
            <table className="w-full min-w-[720px] text-xs">
              <thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Recebe em</th><th className="px-3 py-2 text-left">De quem</th><th className="px-3 py-2 text-left">Unidade</th><th className="px-3 py-2 text-left">Situação</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2"></th></tr></thead>
              <tbody className="divide-y divide-[#f0f4f9]">
                {!lista.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#8ea1be]">Nenhuma conta a receber aqui.</td></tr>}
                {lista.map((c) => { const s = situacaoReceber(c, hoje); return (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-semibold">{br(c.vencimento)}{c.status === "recebida" && <span className="block text-[10px] font-normal text-emerald-700">recebida em {br(c.recebidoEm)}{c.recebidoPor === "conciliacao" ? " (extrato)" : c.baixaPor ? ` por ${c.baixaPor}` : ""}</span>}</td>
                    <td className="px-3 py-2"><b className="text-[#152238]">{c.cliente}</b>{c.descricao && <span className="block text-[10px] text-[#69778c]">{c.descricao}</span>}{!!c.anexos?.length && <span className="text-[9px] font-bold text-[#334155]">📎 {c.anexos.length}</span>}</td>
                    <td className="px-3 py-2">{nome(c.tenantId)}</td>
                    <td className="px-3 py-2"><span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${COR[s]}`}>{s}</span></td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{brl(c.status === "recebida" ? c.valorRecebido ?? c.valor : c.valor)}</td>
                    <td className="px-3 py-2 text-right">
                      {podeEditar && <div className="flex justify-end gap-1">
                        {c.status === "aberta" && <button type="button" onClick={() => { setRecebendo(c); setDataRec(hoje); setValorRec(String(c.valor).replace(".", ",")); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white"><CheckCircle2 className="h-3 w-3" />Receber</button>}
                        {c.status !== "aberta" && <button type="button" onClick={() => void acao(c, "reabrir")} title="Voltar para em aberto" className="rounded-lg border border-[#dce4f0] p-1"><RotateCcw className="h-3.5 w-3.5" /></button>}
                        <button type="button" onClick={() => editar(c)} title="Editar" aria-label={`Editar ${c.cliente}`} className="rounded-lg border border-[#dce4f0] p-1"><Pencil className="h-3.5 w-3.5" /></button>
                        {c.status === "aberta" && <button type="button" onClick={() => void acao(c, "cancelar")} title="Cancelar" className="rounded-lg border border-[#dce4f0] p-1"><XCircle className="h-3.5 w-3.5" /></button>}
                        {c.status !== "recebida" && <button type="button" onClick={() => void acao(c, "excluir")} title="Excluir" aria-label={`Excluir ${c.cliente}`} className="rounded-lg border border-red-200 p-1 text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>}
                      </div>}
                    </td>
                  </tr>
                ); })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {recebendo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Registrar recebimento">
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-extrabold text-[#152238]">Registrar recebimento</h3>
            <p className="text-xs text-[#526078]"><b>{recebendo.cliente}</b> · previsto {brl(recebendo.valor)} em {br(recebendo.vencimento)}</p>
            <label className="block"><span className={rot}>Data em que recebeu</span><input type="date" value={dataRec} max={hoje} onChange={(e) => setDataRec(e.target.value)} className={campo} aria-label="Data do recebimento" /></label>
            <label className="block"><span className={rot}>Valor recebido</span><input inputMode="decimal" value={valorRec} onChange={(e) => setValorRec(e.target.value)} className={campo} aria-label="Valor recebido" /></label>
            <p className="text-[10px] text-[#69778c]">Vira uma entrada no caixa e nos indicadores. Se o dinheiro vai aparecer no extrato, prefira dar baixa pela Conciliação, para não contar duas vezes.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRecebendo(null)} className="rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-bold">Cancelar</button>
              <button type="button" onClick={() => void confirmarRecebimento()} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Confirmar recebimento</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
