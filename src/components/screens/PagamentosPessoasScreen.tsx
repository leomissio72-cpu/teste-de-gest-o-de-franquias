import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { BadgeCheck, BarChart3, CalendarPlus, CheckCircle2, Clock, Eye, FileImage, Info, Paperclip, Receipt, Send, UserPlus, Users, Wallet, X, XCircle } from "lucide-react";
import type { Business, CloudState, FranchiseUnit, UserSession } from "../../types";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { CATEGORIAS_REEMBOLSO, ROTULO_STATUS, formatarDuracao, metricasSolicitacoes, podeAprovar, podePagar, type Freelancer, type Solicitacao } from "../../utils/solicitacoes";
import { AssistenteIA } from "../AssistenteIA";
import { abrirAnexoAPI, acaoSolicitacaoAPI, criarSolicitacaoAPI, enviarAnexoAPI, salvarFreelancerAPI } from "../../api";

interface Base {
  /** A pessoa tem a permissão de aprovador no perfil dela. */
  aprovador?: boolean;
  /** A pessoa tem a permissão de pagador no perfil dela. */
  pagador?: boolean;
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  userSession: UserSession | null;
  freelancers: Freelancer[];
  solicitacoes: Solicitacao[];
  bills?: Array<{ id: string; status: string; paidAt?: string }>;
  onState: (s: CloudState) => void;
}

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d?: string) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const campo = "w-full rounded-lg border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none";
const rot = "mb-1 block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]";

function useEscopo(p: Base) {
  const escopo = useMemo(() => escopoAtual(p.currentTenantId, p.currentBusinessId, p.franchises, (id) => p.businesses.find((b) => b.id === id)?.name), [p.currentTenantId, p.currentBusinessId, p.franchises, p.businesses]);
  const nomeUnidade = (id?: string) => p.franchises.find((f) => f.id === id)?.name || "Sem unidade";
  return { escopo, nomeUnidade };
}

/** Status mostrado: se a conta gerada já foi paga em Contas a Pagar, a solicitação conta como paga. */
function statusEfetivo(s: Solicitacao, bills?: Base["bills"]): Solicitacao["status"] {
  if (s.status === "aprovado" && s.contaId && bills?.some((b) => b.id === s.contaId && b.status === "paid")) return "pago";
  return s.status;
}

const COR_STATUS: Record<Solicitacao["status"], string> = {
  aguardando_aprovacao: "bg-amber-100 text-amber-800 border-amber-300",
  aprovado: "bg-sky-100 text-sky-800 border-sky-300",
  recusado: "bg-red-100 text-red-800 border-red-300",
  pago: "bg-emerald-100 text-emerald-800 border-emerald-300",
  cancelado: "bg-slate-100 text-slate-600 border-slate-300",
};

/** Cartão de uma solicitação, com os botões que o perfil da pessoa permite. */
export const SolicitacaoCard: React.FC<{ s: Solicitacao; p: Base; nomeUnidade: (id?: string) => string }> = ({ s, p, nomeUnidade }) => {
  const perfil = p.userSession?.profile || "";
  const status = statusEfetivo(s, p.bills);
  const [ocupado, setOcupado] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [dataPg, setDataPg] = useState(hoje());
  const [formaPg, setFormaPg] = useState("pix");
  const [comprovante, setComprovante] = useState<File | null>(null);
  const executar = async (acao: "aprovar" | "recusar" | "pagar" | "cancelar") => {
    let extra: Record<string, any> = {};
    if (acao === "recusar") { const motivo = window.prompt("Motivo da recusa (aparece para quem pediu):") || ""; if (!motivo.trim()) return; extra.motivo = motivo; }
    if (acao === "cancelar" && !window.confirm("Cancelar esta solicitação?")) return;
    if (acao === "aprovar" && !window.confirm(`Aprovar ${brl(s.valor)} — ${s.descricao}? Vira uma conta a pagar.`)) return;
    setOcupado(true);
    try {
      if (acao === "pagar") {
        extra = { dataPagamento: dataPg, forma: formaPg };
        if (comprovante) extra.comprovanteId = (await enviarAnexoAPI(comprovante, s.tenantId)).id;
      }
      const r = await acaoSolicitacaoAPI(s.id, acao, extra);
      p.onState(r.state);
      toast.success({ aprovar: "Aprovado: foi para Contas a Pagar.", recusar: "Recusado.", pagar: "Pagamento registrado: entrou nos indicadores.", cancelar: "Cancelado." }[acao]);
      setPagando(false);
    } catch (e: any) { toast.error(e?.message || "Não foi possível concluir."); }
    finally { setOcupado(false); }
  };
  return (
    <div className="rounded-xl border border-[#e5eaf1] bg-white p-3 text-xs" data-solicitacao={s.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${s.tipo === "freelancer" ? "border-purple-300 bg-purple-50 text-purple-800" : "border-blue-300 bg-blue-50 text-blue-800"}`}>{s.tipo === "freelancer" ? "Freelancer" : "Reembolso"}</span>
            <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${COR_STATUS[status]}`}>{ROTULO_STATUS[status]}</span>
            <span className="text-[10px] text-[#8ea1be]">{nomeUnidade(s.tenantId)}</span>
          </div>
          <b className="mt-1 block text-[#152238]">{s.descricao}</b>
          <span className="text-[10px] text-[#69778c]">Pedido por {s.solicitante} em {br(s.criadoEm)}{s.dataPrevista ? ` · pagamento previsto ${br(s.dataPrevista)}` : ""}{s.pix ? ` · Pix: ${s.pix}` : ""}</span>
          {s.justificativa && <p className="mt-1 text-[11px] text-[#334155]">“{s.justificativa}”</p>}
          {s.motivoRecusa && <p className="mt-1 text-[11px] font-semibold text-red-700">Motivo da recusa: {s.motivoRecusa}</p>}
          {!!s.anexos?.length && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {s.anexos.map((a) => (
                <button key={a.id} type="button" onClick={() => abrirAnexoAPI(a.id).catch((e) => toast.error(e.message))} className="inline-flex items-center gap-1 rounded-md border border-[#dbe5f6] px-1.5 py-0.5 text-[10px] font-bold text-[#315bc5] hover:bg-[#f1f6ff]"><Eye className="h-3 w-3" />{a.nome}</button>
              ))}
            </div>
          )}
          {s.comprovantePagamento && <button type="button" onClick={() => abrirAnexoAPI(s.comprovantePagamento!.id).catch((e) => toast.error(e.message))} className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700"><Receipt className="h-3 w-3" />Comprovante do pagamento</button>}
        </div>
        <b className="shrink-0 text-base text-[#152238]">{brl(s.valor)}</b>
      </div>
      <details className="mt-1.5">
        <summary className="cursor-pointer text-[10px] font-bold text-[#69778c]">Histórico ({s.historico?.length || 0})</summary>
        <ul className="mt-1 space-y-0.5 text-[10px] text-[#526078]">{(s.historico || []).map((h, i) => <li key={i}>{new Date(h.quando).toLocaleString("pt-BR")} — <b>{h.quem}</b>: {h.acao}{h.obs ? ` (${h.obs})` : ""}</li>)}</ul>
      </details>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {status === "aguardando_aprovacao" && podeAprovar(perfil, p.aprovador) && <>
          <button type="button" disabled={ocupado} onClick={() => executar("aprovar")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><BadgeCheck className="h-3.5 w-3.5" />Aprovar</button>
          <button type="button" disabled={ocupado} onClick={() => executar("recusar")} className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-2.5 py-1 font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"><XCircle className="h-3.5 w-3.5" />Recusar</button>
        </>}
        {status === "aguardando_aprovacao" && (s.solicitanteId === (p.userSession as any)?.id || p.userSession?.name === s.solicitante) && <button type="button" disabled={ocupado} onClick={() => executar("cancelar")} className="rounded-lg border border-[#e5eaf1] px-2.5 py-1 font-bold text-[#526078] hover:bg-[#f8faff]">Cancelar pedido</button>}
        {status === "aprovado" && podePagar(perfil, p.pagador) && !pagando && <button type="button" onClick={() => setPagando(true)} className="inline-flex items-center gap-1 rounded-lg bg-[#3c63da] px-2.5 py-1 font-bold text-white hover:bg-[#2f52c0]"><Wallet className="h-3.5 w-3.5" />Registrar pagamento</button>}
        {status === "aprovado" && !podePagar(perfil, p.pagador) && <span className="text-[10px] font-semibold text-sky-700">Aguardando o analista fiscal pagar.</span>}
        {status === "aguardando_aprovacao" && !podeAprovar(perfil, p.aprovador) && <span className="text-[10px] font-semibold text-amber-700">Aguardando a aprovação do dono.</span>}
      </div>
      {pagando && (
        <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-[#dbe5f6] bg-[#f5f8ff] p-2 sm:grid-cols-4">
          <label><span className={rot}>Data do pagamento</span><input type="date" value={dataPg} onChange={(e) => setDataPg(e.target.value)} className={campo} aria-label="Data do pagamento" /></label>
          <label><span className={rot}>Forma</span><select value={formaPg} onChange={(e) => setFormaPg(e.target.value)} className={campo} aria-label="Forma do pagamento"><option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option></select></label>
          <label><span className={rot}>Comprovante (opcional)</span><input type="file" accept="image/*,application/pdf" onChange={(e) => setComprovante(e.target.files?.[0] || null)} className="text-[10px]" aria-label="Comprovante do pagamento" /></label>
          <div className="flex items-end gap-1.5"><button type="button" disabled={ocupado} onClick={() => executar("pagar")} className="rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white disabled:opacity-50">{ocupado ? "Salvando…" : "Confirmar pagamento"}</button><button type="button" onClick={() => setPagando(false)} className="rounded-lg border px-2 py-2"><X className="h-3.5 w-3.5" /></button></div>
        </div>
      )}
    </div>
  );
};

/** Lista de anexos escolhidos (fotos e PDFs), enviados um a um. */
const Anexos: React.FC<{ arquivos: File[]; setArquivos: (f: File[]) => void }> = ({ arquivos, setArquivos }) => (
  <div>
    <span className={rot}>Comprovantes, prints e notas <span className="text-red-500">*</span></span>
    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#c8d6f0] bg-[#f8faff] px-3 py-3 text-[11px] font-bold text-[#315bc5] hover:bg-[#f1f6ff]">
      <Paperclip className="h-4 w-4" /> Anexar foto, print ou PDF
      <input type="file" multiple accept="image/*,application/pdf" className="hidden" aria-label="Anexar comprovantes" onChange={(e) => { setArquivos([...arquivos, ...Array.from(e.target.files || [])].slice(0, 10)); e.target.value = ""; }} />
    </label>
    {arquivos.length > 0 && <ul className="mt-1.5 space-y-1">{arquivos.map((f, i) => <li key={i} className="flex items-center justify-between rounded-md bg-[#f8faff] px-2 py-1 text-[11px]"><span className="flex items-center gap-1 truncate"><FileImage className="h-3.5 w-3.5 text-[#69778c]" />{f.name}</span><button type="button" onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`}><X className="h-3.5 w-3.5 text-red-600" /></button></li>)}</ul>}
  </div>
);

// ── Freelancers ──────────────────────────────────────────────────────────
export const FreelancersScreen: React.FC<Base> = (p) => {
  const { escopo, nomeUnidade } = useEscopo(p);
  const lista = p.freelancers.filter((f) => noEscopo(f.tenantId, escopo, p.franchises));
  const unidadePadrao = escopo.unidade?.id || (escopo.unidades.length === 1 ? escopo.unidades[0].id : "");
  const [form, setForm] = useState({ id: "", nome: "", cpf: "", telefone: "", pix: "", funcao: "", valorDiaria: "", tenantId: unidadePadrao });
  const [salvando, setSalvando] = useState(false);
  const [freeId, setFreeId] = useState("");
  const [dias, setDias] = useState<string[]>([]);
  const [novoDia, setNovoDia] = useState(hoje());
  const [valorDiaria, setValorDiaria] = useState("");
  const [dataPrevista, setDataPrevista] = useState("");
  const [enviando, setEnviando] = useState(false);
  const escolhido = lista.find((f) => f.id === freeId);
  const vd = Number(String(valorDiaria || escolhido?.valorDiaria || "").replace(",", ".")) || 0;

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSalvando(true);
    try {
      const r = await salvarFreelancerAPI({ ...form, id: form.id || undefined, valorDiaria: form.valorDiaria });
      p.onState(r.state);
      toast.success(form.id ? "Freelancer atualizado." : "Freelancer cadastrado.");
      setForm({ id: "", nome: "", cpf: "", telefone: "", pix: "", funcao: "", valorDiaria: "", tenantId: unidadePadrao });
    } catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const enviarDiarias = async () => {
    if (!escolhido) { toast.error("Escolha o freelancer."); return; }
    setEnviando(true);
    try {
      const r = await criarSolicitacaoAPI({ tipo: "freelancer", tenantId: escolhido.tenantId, freelancerId: escolhido.id, diarias: dias, valorDiaria: vd, dataPrevista: dataPrevista || undefined });
      p.onState(r.state);
      toast.success("Diárias enviadas para a aprovação do dono.");
      setDias([]); setValorDiaria(""); setDataPrevista("");
    } catch (e: any) { toast.error(e?.message || "Não foi possível enviar."); }
    finally { setEnviando(false); }
  };
  const resumo = (f: Freelancer) => {
    const doFree = p.solicitacoes.filter((s) => s.freelancerId === f.id && !["recusado", "cancelado"].includes(s.status));
    const diasTrab = doFree.reduce((t, s) => t + (s.diarias?.length || 0), 0);
    const pago = doFree.filter((s) => statusEfetivo(s, p.bills) === "pago").reduce((t, s) => t + s.valor, 0);
    const pendente = doFree.filter((s) => statusEfetivo(s, p.bills) !== "pago").reduce((t, s) => t + s.valor, 0);
    return { diasTrab, pago, pendente };
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Pessoas e pagamentos</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Users className="h-5 w-5" /> Freelancers</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">{escopo.rotulo} · cadastre, lance os dias trabalhados e envie para o dono aprovar. Depois de aprovado, o analista fiscal paga.</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <form onSubmit={salvar} className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Cadastro de freelancer">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><UserPlus className="h-4 w-4 text-[#3c63da]" />{form.id ? "Editar freelancer" : "Novo freelancer"}</h3>
          <label className="block"><span className={rot}>Unidade *</span><select value={form.tenantId} onChange={(e) => setForm({ ...form, tenantId: e.target.value })} className={campo} aria-label="Unidade do freelancer"><option value="">Escolha a unidade…</option>{escopo.unidades.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label className="block"><span className={rot}>Nome completo *</span><input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className={campo} aria-label="Nome do freelancer" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={rot}>CPF</span><input value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} className={campo} aria-label="CPF do freelancer" /></label>
            <label><span className={rot}>Telefone</span><input value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} className={campo} aria-label="Telefone do freelancer" /></label>
          </div>
          <label className="block"><span className={rot}>Chave Pix</span><input value={form.pix} onChange={(e) => setForm({ ...form, pix: e.target.value })} className={campo} aria-label="Pix do freelancer" placeholder="e-mail, CPF, celular ou chave aleatória" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={rot}>Função</span><input value={form.funcao} onChange={(e) => setForm({ ...form, funcao: e.target.value })} className={campo} aria-label="Função do freelancer" placeholder="Garçom, cozinha…" /></label>
            <label><span className={rot}>Valor da diária (R$)</span><input inputMode="decimal" value={form.valorDiaria} onChange={(e) => setForm({ ...form, valorDiaria: e.target.value })} className={campo} aria-label="Valor da diária" /></label>
          </div>
          <div className="flex gap-2"><button type="submit" disabled={salvando} className="flex-1 rounded-lg bg-[#3c63da] py-2 text-xs font-bold text-white disabled:opacity-50">{salvando ? "Salvando…" : form.id ? "Salvar alterações" : "Cadastrar freelancer"}</button>{form.id && <button type="button" onClick={() => setForm({ id: "", nome: "", cpf: "", telefone: "", pix: "", funcao: "", valorDiaria: "", tenantId: unidadePadrao })} className="rounded-lg border px-3 text-xs">Cancelar</button>}</div>
        </form>

        <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4 lg:col-span-2" aria-label="Lançar diárias">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><CalendarPlus className="h-4 w-4 text-[#3c63da]" />Lançar dias trabalhados</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label><span className={rot}>Freelancer</span><select value={freeId} onChange={(e) => { setFreeId(e.target.value); setValorDiaria(""); }} className={campo} aria-label="Freelancer das diárias"><option value="">Escolha…</option>{lista.filter((f) => f.ativo !== false).map((f) => <option key={f.id} value={f.id}>{f.nome} — {nomeUnidade(f.tenantId)}</option>)}</select></label>
            <label><span className={rot}>Valor da diária (R$)</span><input inputMode="decimal" value={valorDiaria} placeholder={escolhido?.valorDiaria ? String(escolhido.valorDiaria) : "0,00"} onChange={(e) => setValorDiaria(e.target.value)} className={campo} aria-label="Valor da diária nesta solicitação" /></label>
            <label><span className={rot}>Pagamento previsto</span><input type="date" value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} className={campo} aria-label="Data prevista do pagamento" /></label>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label><span className={rot}>Dia trabalhado</span><input type="date" value={novoDia} onChange={(e) => setNovoDia(e.target.value)} className={campo} aria-label="Dia trabalhado" /></label>
            <button type="button" onClick={() => { if (novoDia && !dias.includes(novoDia)) setDias([...dias, novoDia].sort()); }} className="rounded-lg border border-[#3c63da] px-3 py-2 text-xs font-bold text-[#3c63da]">+ Adicionar dia</button>
          </div>
          <div className="flex flex-wrap gap-1.5">{dias.map((d) => <span key={d} className="inline-flex items-center gap-1 rounded-full bg-[#edf2ff] px-2 py-1 text-[11px] font-bold text-[#315bc5]">{br(d)}<button type="button" onClick={() => setDias(dias.filter((x) => x !== d))} aria-label={`Tirar ${br(d)}`}><X className="h-3 w-3" /></button></span>)}{!dias.length && <span className="text-[11px] text-[#8ea1be]">Nenhum dia adicionado.</span>}</div>
          {escolhido && <p className="text-xs text-[#334155]"><b>{dias.length}</b> diária(s) × {brl(vd)} = <b className="text-base">{brl(dias.length * vd)}</b>{escolhido.pix ? <> · Pix: <b>{escolhido.pix}</b></> : <span className="text-amber-700"> · sem Pix cadastrado</span>}</p>}
          <button type="button" disabled={enviando || !escolhido || !dias.length || vd <= 0} onClick={enviarDiarias} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Send className="h-3.5 w-3.5" />{enviando ? "Enviando…" : "Enviar para aprovação do dono"}</button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-[#e5eaf1] bg-white">
        <table className="w-full min-w-[720px] text-xs">
          <thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Freelancer</th><th className="px-3 py-2 text-left">Unidade</th><th className="px-3 py-2 text-left">Pix</th><th className="px-3 py-2 text-right">Diária</th><th className="px-3 py-2 text-right">Dias</th><th className="px-3 py-2 text-right">Pago</th><th className="px-3 py-2 text-right">A pagar</th><th className="px-3 py-2"></th></tr></thead>
          <tbody className="divide-y divide-[#f0f4f9]">
            {!lista.length && <tr><td colSpan={8} className="px-3 py-5 text-center text-[#8ea1be]">Nenhum freelancer cadastrado nesta visão.</td></tr>}
            {lista.map((f) => { const r = resumo(f); return (
              <tr key={f.id}>
                <td className="px-3 py-2"><b className="text-[#152238]">{f.nome}</b><span className="block text-[10px] text-[#8ea1be]">{[f.funcao, f.cpf, f.telefone].filter(Boolean).join(" · ")}</span></td>
                <td className="px-3 py-2">{nomeUnidade(f.tenantId)}</td>
                <td className="px-3 py-2 font-mono text-[10px]">{f.pix || "—"}</td>
                <td className="px-3 py-2 text-right">{brl(f.valorDiaria || 0)}</td>
                <td className="px-3 py-2 text-right">{r.diasTrab}</td>
                <td className="px-3 py-2 text-right text-emerald-700">{brl(r.pago)}</td>
                <td className="px-3 py-2 text-right text-amber-700">{brl(r.pendente)}</td>
                <td className="px-3 py-2 text-right"><button type="button" onClick={() => setForm({ id: f.id, nome: f.nome, cpf: f.cpf || "", telefone: f.telefone || "", pix: f.pix || "", funcao: f.funcao || "", valorDiaria: String(f.valorDiaria || ""), tenantId: f.tenantId })} className="font-bold text-[#3c63da]">Editar</button></td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-[#152238]">Pedidos de pagamento de freelancers</h3>
        {p.solicitacoes.filter((s) => s.tipo === "freelancer" && noEscopo(s.tenantId, escopo, p.franchises)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 30).map((s) => <SolicitacaoCard key={s.id} s={s} p={p} nomeUnidade={nomeUnidade} />)}
      </div>
    </div>
  );
};

// ── Reembolsos ───────────────────────────────────────────────────────────
export const ReembolsosScreen: React.FC<Base> = (p) => {
  const { escopo, nomeUnidade } = useEscopo(p);
  const unidadePadrao = escopo.unidade?.id || (escopo.unidades.length === 1 ? escopo.unidades[0].id : "");
  const [f, setF] = useState({ tenantId: unidadePadrao, categoria: CATEGORIAS_REEMBOLSO[0], valor: "", descricao: "", justificativa: "", pix: "", dataPrevista: "" });
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!f.tenantId) { toast.error("Escolha a unidade."); return; }
    if (!arquivos.length) { toast.error("Anexe o comprovante (foto, print ou PDF)."); return; }
    setEnviando(true);
    try {
      const anexos = [];
      for (const a of arquivos) anexos.push(await enviarAnexoAPI(a, f.tenantId));
      const r = await criarSolicitacaoAPI({ tipo: "reembolso", ...f, anexos: anexos.map((a) => a.id), dataPrevista: f.dataPrevista || undefined });
      p.onState(r.state);
      toast.success("Reembolso enviado para a aprovação do dono.");
      setF({ ...f, valor: "", descricao: "", justificativa: "", dataPrevista: "" }); setArquivos([]);
    } catch (e: any) { toast.error(e?.message || "Não foi possível enviar."); }
    finally { setEnviando(false); }
  };
  const meus = p.solicitacoes.filter((s) => s.tipo === "reembolso" && noEscopo(s.tenantId, escopo, p.franchises)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Pessoas e pagamentos</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Receipt className="h-5 w-5" /> Reembolsos</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">Uber, combustível, compras e outras despesas pagas do próprio bolso: anexe o comprovante e a justificativa. O dono aprova e o analista fiscal paga.</p>
      </div>
      <form onSubmit={enviar} className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e5eaf1] bg-white p-4 sm:grid-cols-2" aria-label="Pedido de reembolso">
        <label><span className={rot}>Unidade *</span><select value={f.tenantId} onChange={(e) => setF({ ...f, tenantId: e.target.value })} className={campo} aria-label="Unidade do reembolso"><option value="">Escolha a unidade…</option>{escopo.unidades.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <label><span className={rot}>Tipo de despesa</span><select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} className={campo} aria-label="Tipo de despesa do reembolso">{CATEGORIAS_REEMBOLSO.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label><span className={rot}>Valor (R$) *</span><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} className={campo} aria-label="Valor do reembolso" /></label>
        <label><span className={rot}>Descrição</span><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} className={campo} placeholder="Ex.: Uber ida ao fornecedor" aria-label="Descrição do reembolso" /></label>
        <label className="sm:col-span-2"><span className={rot}>Justificativa *</span><textarea value={f.justificativa} onChange={(e) => setF({ ...f, justificativa: e.target.value })} rows={2} className={campo} placeholder="Por que foi necessário?" aria-label="Justificativa do reembolso" /></label>
        <label><span className={rot}>Pix para receber</span><input value={f.pix} onChange={(e) => setF({ ...f, pix: e.target.value })} className={campo} aria-label="Pix para o reembolso" /></label>
        <label><span className={rot}>Pagamento previsto</span><input type="date" value={f.dataPrevista} onChange={(e) => setF({ ...f, dataPrevista: e.target.value })} className={campo} aria-label="Data prevista do reembolso" /></label>
        <div className="sm:col-span-2"><Anexos arquivos={arquivos} setArquivos={setArquivos} /></div>
        <div className="sm:col-span-2"><button type="submit" disabled={enviando} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Send className="h-3.5 w-3.5" />{enviando ? "Enviando…" : "Enviar para aprovação do dono"}</button></div>
      </form>
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-[#152238]">Reembolsos pedidos ({meus.length})</h3>
        {!meus.length && <p className="text-xs text-[#8ea1be]">Nenhum reembolso nesta visão.</p>}
        {meus.slice(0, 50).map((s) => <SolicitacaoCard key={s.id} s={s} p={p} nomeUnidade={nomeUnidade} />)}
      </div>
    </div>
  );
};

// ── Aprovações e pagamentos ──────────────────────────────────────────────
const NIVEL: Record<string, string> = { dono: "Administrador Geral", admin: "Administrador de Marca", equipe: "Equipe matriz" };

export const AprovacoesScreen: React.FC<Base & { users?: Array<{ id?: string; nome: string; perfil: string; unidade?: string; status?: string; aprovador?: boolean; pagador?: boolean }>; onAbrirAcessos?: () => void }> = (p) => {
  const { escopo, nomeUnidade } = useEscopo(p);
  const doEscopo = p.solicitacoes.filter((s) => noEscopo(s.tenantId, escopo, p.franchises)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const grupos: Array<{ titulo: string; icone: React.ReactNode; itens: Solicitacao[]; dica: string }> = [
    { titulo: "Aguardando aprovação do dono", icone: <Clock className="h-4 w-4 text-amber-600" />, itens: doEscopo.filter((s) => statusEfetivo(s, p.bills) === "aguardando_aprovacao"), dica: "O Administrador Geral (ou o Administrador de Marca, na marca dele) aprova ou recusa." },
    { titulo: "Aprovados · aguardando pagamento", icone: <Wallet className="h-4 w-4 text-sky-600" />, itens: doEscopo.filter((s) => statusEfetivo(s, p.bills) === "aprovado"), dica: "O analista fiscal (Equipe matriz) ou o Administrador Geral registra o pagamento. Já estão em Contas a Pagar." },
    { titulo: "Pagos", icone: <CheckCircle2 className="h-4 w-4 text-emerald-600" />, itens: doEscopo.filter((s) => statusEfetivo(s, p.bills) === "pago"), dica: "Entraram nos indicadores (freelancer como CMO)." },
    { titulo: "Recusados e cancelados", icone: <XCircle className="h-4 w-4 text-red-600" />, itens: doEscopo.filter((s) => ["recusado", "cancelado"].includes(s.status)), dica: "" },
  ];
  const [aberto, setAberto] = useState<number>(0);
  const [periodo, setPeriodo] = useState<"mes" | "90" | "tudo">("mes");
  const desde = useMemo(() => {
    const d = new Date();
    if (periodo === "tudo") return undefined;
    if (periodo === "mes") return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
    d.setDate(d.getDate() - 90);
    return d.toISOString().slice(0, 10);
  }, [periodo]);
  const m = useMemo(() => metricasSolicitacoes(doEscopo, new Date(), desde, (s) => statusEfetivo(s, p.bills)), [doEscopo, desde, p.bills]);
  const ativos = (p.users || []).filter((u) => u.status !== "inativo");
  const aprovadores = ativos.filter((u) => podeAprovar(u.perfil, u.aprovador));
  const pagadores = ativos.filter((u) => podePagar(u.perfil, u.pagador));
  const semAnalista = !ativos.some((u) => u.perfil === "equipe");
  const [mostrarComo, setMostrarComo] = useState(doEscopo.length === 0);
  const marca = (id?: string) => (id === "dono" ? "toda a rede" : p.businesses.find((b) => b.id === id)?.name || nomeUnidade(id));
  const card = "rounded-xl border border-[#e5eaf1] bg-white p-3";
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Pessoas e pagamentos</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><BadgeCheck className="h-5 w-5" /> Aprovações e pagamentos</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">{escopo.rotulo} · freelancers e reembolsos: pedido → aprovação do dono → pagamento pelo analista fiscal.</p>
      </div>

      <div className="rounded-2xl border border-[#dbe5f6] bg-[#f8fbff] p-4" aria-label="Como funciona o fluxo">
        <button type="button" onClick={() => setMostrarComo(!mostrarComo)} className="flex w-full items-center justify-between text-left text-sm font-bold text-[#152238]">
          <span className="flex items-center gap-2"><Info className="h-4 w-4 text-[#3c63da]" />Como funciona o fluxo e quem aprova</span>
          <span className="text-xs text-[#3c63da]">{mostrarComo ? "Esconder" : "Ver"}</span>
        </button>
        {mostrarComo && (
          <div className="mt-3 space-y-3 text-xs text-[#334155]">
            <ol className="grid gap-2 sm:grid-cols-4">
              <li className={card}><b className="block text-[#152238]">1. Pedido</b>Qualquer pessoa com acesso à unidade lança as diárias do freelancer (menu Freelancers) ou o reembolso com comprovante (menu Reembolsos).</li>
              <li className={card}><b className="block text-[#152238]">2. Aprovação do dono</b>Quem tem nível <b>Administrador Geral</b> (toda a rede) ou <b>Administrador de Marca</b> (só a marca dele) aprova ou recusa aqui.</li>
              <li className={card}><b className="block text-[#152238]">3. Conta a pagar</b>Ao aprovar, o pedido vira uma conta em Contas a Pagar, com a data prevista. Aparece no farol e no Fluxo de Caixa.</li>
              <li className={card}><b className="block text-[#152238]">4. Pagamento</b>O analista fiscal (nível <b>Equipe matriz</b>) ou o Administrador Geral registra o pagamento com o comprovante. A saída entra nos indicadores (freelancer como CMO).</li>
            </ol>
            <div className="rounded-xl border border-[#e5eaf1] bg-white p-3">
              <b className="block text-[#152238]">Como cadastrar quem aprova ou paga</b>
              Menu <b>Configurações &amp; Gestão → Acessos e Logins → Novo acesso</b>: preencha nome, e-mail, login e senha; em <b>Nível de autorização</b> escolha <b>Administrador de Marca</b> para quem aprova (e em Loja/franquia, a franquia inteira) ou <b>Equipe matriz</b> para o analista fiscal que paga. A pessoa entra com esse login e vê os pedidos nesta tela.
              {p.onAbrirAcessos && <button type="button" onClick={p.onAbrirAcessos} className="ml-2 inline-flex items-center gap-1 rounded-lg border border-[#3c63da] px-2 py-1 text-[11px] font-bold text-[#3c63da]"><UserPlus className="h-3 w-3" />Abrir Acessos e Logins</button>}
            </div>
            {p.users && (
              <div className="grid gap-2 sm:grid-cols-2" aria-label="Quem aprova e quem paga">
                <div className={card}><b className="block text-[#152238]">Quem pode aprovar ({aprovadores.length})</b>{aprovadores.length ? aprovadores.map((u) => <span key={u.id || u.nome} className="block">• {u.nome} — {NIVEL[u.perfil]}{u.perfil === "admin" ? ` (${marca(u.unidade)})` : ""}</span>) : <span className="text-amber-700">Ninguém cadastrado.</span>}</div>
                <div className={card}><b className="block text-[#152238]">Quem pode pagar ({pagadores.length})</b>{pagadores.map((u) => <span key={u.id || u.nome} className="block">• {u.nome} — {NIVEL[u.perfil]}</span>)}{semAnalista && <span className="mt-1 block text-amber-700">Ainda não há analista fiscal (Equipe matriz): hoje só o Administrador Geral consegue registrar pagamentos.</span>}</div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2" aria-label="Métricas do fluxo">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><BarChart3 className="h-4 w-4 text-[#3c63da]" />Métricas do fluxo</h3>
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value as any)} className="rounded-lg border border-[#e5eaf1] px-2 py-1 text-xs" aria-label="Período das métricas"><option value="mes">Este mês</option><option value="90">Últimos 90 dias</option><option value="tudo">Tudo</option></select>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className={card}><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Aguardando o dono</span><b className="block text-lg text-amber-700">{m.aguardando.qtd}</b><span className="text-[10px] text-[#69778c]">{brl(m.aguardando.valor)}{m.aguardando.qtd ? ` · mais antigo há ${m.aguardando.maisAntigaDias} dia(s)` : ""}</span></div>
          <div className={card}><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Parados há 2+ dias</span><b className={`block text-lg ${m.aguardando.paradasMais2Dias ? "text-red-700" : "text-emerald-700"}`}>{m.aguardando.paradasMais2Dias}</b><span className="text-[10px] text-[#69778c]">sem decisão do dono</span></div>
          <div className={card}><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Aprovados a pagar</span><b className="block text-lg text-sky-700">{m.aprovadas.qtd}</b><span className="text-[10px] text-[#69778c]">{brl(m.aprovadas.valor)}{m.aprovadas.atrasadas ? <b className="text-red-700"> · {m.aprovadas.atrasadas} atrasado(s)</b> : ""}</span></div>
          <div className={card}><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Pagos no período</span><b className="block text-lg text-emerald-700">{m.pagasPeriodo.qtd}</b><span className="text-[10px] text-[#69778c]">{brl(m.pagasPeriodo.valor)}</span></div>
          <div className={card}><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Tempo médio</span><b className="block text-sm text-[#152238]">Aprovar: {formatarDuracao(m.horasAteAprovar)}</b><b className="block text-sm text-[#152238]">Pagar: {formatarDuracao(m.horasAtePagar)}</b></div>
          <div className={card}><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Recusas</span><b className="block text-lg text-[#152238]">{m.taxaRecusa == null ? "—" : `${String(m.taxaRecusa).replace(".", ",")}%`}</b><span className="text-[10px] text-[#69778c]">{m.recusadas} recusado(s) · {m.canceladas} cancelado(s)</span></div>
        </div>
        {(m.porUnidade.length > 0 || m.porSolicitante.length > 0) && (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border border-[#e5eaf1] bg-white">
              <table className="w-full text-xs" aria-label="Métricas por unidade"><thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Unidade</th><th className="px-3 py-2 text-right">Aguardando</th><th className="px-3 py-2 text-right">A pagar</th><th className="px-3 py-2 text-right">Pagos</th><th className="px-3 py-2 text-right">Valor pendente</th></tr></thead>
                <tbody className="divide-y divide-[#f0f4f9]">{m.porUnidade.map((u) => <tr key={u.tenantId}><td className="px-3 py-1.5 font-semibold">{nomeUnidade(u.tenantId)}</td><td className="px-3 py-1.5 text-right">{u.aguardando}</td><td className="px-3 py-1.5 text-right">{u.aprovadas}</td><td className="px-3 py-1.5 text-right">{u.pagas}</td><td className="px-3 py-1.5 text-right font-mono font-bold">{brl(u.valorPendente)}</td></tr>)}</tbody></table>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[#e5eaf1] bg-white">
              <table className="w-full text-xs" aria-label="Métricas por solicitante"><thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Quem pediu</th><th className="px-3 py-2 text-right">Pedidos</th><th className="px-3 py-2 text-right">Recusados</th><th className="px-3 py-2 text-right">Valor</th></tr></thead>
                <tbody className="divide-y divide-[#f0f4f9]">{m.porSolicitante.map((x) => <tr key={x.nome}><td className="px-3 py-1.5 font-semibold">{x.nome}</td><td className="px-3 py-1.5 text-right">{x.pedidos}</td><td className="px-3 py-1.5 text-right">{x.recusados}</td><td className="px-3 py-1.5 text-right font-mono font-bold">{brl(x.valor)}</td></tr>)}</tbody></table>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {grupos.map((g, i) => (
          <button key={g.titulo} type="button" onClick={() => setAberto(i)} className={`rounded-xl border p-3 text-left ${aberto === i ? "border-[#3c63da] bg-[#f1f6ff]" : "border-[#e5eaf1] bg-white"}`}>
            <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-[#4b5e7a]">{g.icone}{g.titulo}</span>
            <b className="mt-1 block text-lg text-[#152238]">{brl(g.itens.reduce((t, s) => t + s.valor, 0))}</b>
            <span className="text-[10px] text-[#8ea1be]">{g.itens.length} pedido(s)</span>
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-2 lg:col-span-2">
          <p className="text-[11px] text-[#69778c]">{grupos[aberto].dica}</p>
          {!grupos[aberto].itens.length && <p className="rounded-xl border border-dashed border-[#dbe5f6] bg-white p-6 text-center text-xs text-[#8ea1be]">Nada aqui.</p>}
          {grupos[aberto].itens.slice(0, 100).map((s) => <SolicitacaoCard key={s.id} s={s} p={p} nomeUnidade={nomeUnidade} />)}
        </div>
        <AssistenteIA
          tela="aprovacoes"
          titulo="Assistente de aprovações"
          sugestoes={["O que devo aprovar ou pagar primeiro?", "Tem algum pedido estranho ou sem comprovante?", "Quem pode aprovar e pagar?", "Como cadastro quem aprova?"]}
        />
      </div>
    </div>
  );
};
