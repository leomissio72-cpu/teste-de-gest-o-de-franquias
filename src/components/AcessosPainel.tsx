import React, { useEffect, useMemo, useState } from "react";
import { Activity, Eye, Grid3X3, Search, ShieldCheck, Users, X } from "lucide-react";
import type { AuditLog, Business, FranchiseUnit, UserAccount } from "../types";
import { fetchAuditLogs } from "../api";
import { MODULOS, PERFIS, Nivel, escopoDoUsuario, nivelNaTela, observacoes } from "../utils/acessos";
import { ExportBar, ColunaExport } from "./ExportBar";
import { DateMultiFilter } from "./DateMultiFilter";
import { useGlobalDateFilter, dataNoPeriodo, descreverPeriodo } from "./DateFilterContext";

interface Props {
  users: UserAccount[];
  franchises: FranchiseUnit[];
  businesses: Business[];
  permissions: Record<string, any>;
  /** Administradores veem a atividade de todos; os demais, só a própria. */
  podeVerTudo: boolean;
  /** Loja escolhida no filtro lateral, aplicada como "Enxerga: loja". */
  lojaInicial?: string;
  /** Lojas dentro do filtro lateral (marca ou loja): só aparece quem enxerga alguma delas. */
  lojasDoFiltro?: string[];
}

type Visao = "pessoas" | "telas" | "atividade";

const ACOES: Record<string, string> = {
  LOGIN: "Entrou no sistema",
  NFE_CERTIFICADO: "Enviou certificado digital",
  UNIDADE_FISCAL: "Alterou dados fiscais da loja",
  SYNC_BATCH: "Salvou dados (lote)",
  CLEAR_OPERATIONAL: "Apagou dados operacionais",
};
const nomeAcao = (a: string) => ACOES[a] || (a.startsWith("SYNC_") ? `Salvou ${a.slice(5).toLowerCase()}` : a.replace(/_/g, " ").toLowerCase());
const fmtData = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Nunca");
const diasDesde = (iso?: string) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400000) : null);

const NivelIcone: React.FC<{ nivel: Nivel; obs?: string }> = ({ nivel, obs }) => {
  if (nivel === "altera") return <span title={`Vê e altera${obs ? ` (${obs})` : ""}`} className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-emerald-100 px-1 text-[10px] font-extrabold text-emerald-700">✎{obs ? "*" : ""}</span>;
  if (nivel === "ve") return <span title="Só consulta" className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-sky-100 px-1 text-sky-700"><Eye className="h-3 w-3" /></span>;
  return <span title="Sem acesso" className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[#f1f5fb] text-[10px] text-[#c0cad8]">—</span>;
};

export const AcessosPainel: React.FC<Props> = ({ users, franchises, businesses, permissions, podeVerTudo, lojaInicial, lojasDoFiltro }) => {
  const [visao, setVisao] = useState<Visao>("pessoas");
  const [busca, setBusca] = useState("");
  const [perfil, setPerfil] = useState("todos");
  const [status, setStatus] = useState("todos");
  const [modulo, setModulo] = useState("todos");
  const [loja, setLoja] = useState(lojaInicial && franchises.some((f) => f.id === lojaInicial) ? lojaInicial : "todas");
  const [acaoFiltro, setAcaoFiltro] = useState("todas");
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [datas, setDatas] = useGlobalDateFilter();

  useEffect(() => { fetchAuditLogs(2000).then((r) => setLogs(r.auditLogs || [])); }, []);

  const logsNoPeriodo = useMemo(() => logs.filter((l) => dataNoPeriodo(String(l.timestamp || "").slice(0, 10), datas)), [logs, datas]);
  const acoesPorUsuario = useMemo(() => {
    const m = new Map<string, number>();
    logsNoPeriodo.forEach((l) => m.set(l.user, (m.get(l.user) || 0) + 1));
    return m;
  }, [logsNoPeriodo]);

  const linhas = useMemo(() => users.map((u) => {
    const escopo = escopoDoUsuario(u, franchises, businesses);
    const niveis = Object.fromEntries(MODULOS.map((m) => [m.id, nivelNaTela(u.perfil, m.id, permissions)])) as Record<string, Nivel>;
    const acoes = (acoesPorUsuario.get(u.nome) || 0) + (u.login && u.login !== u.nome ? acoesPorUsuario.get(u.login) || 0 : 0);
    return { u, escopo, niveis, acoes, dias: diasDesde(u.lastLoginAt) };
  }), [users, franchises, businesses, permissions, acoesPorUsuario]);

  const filtradas = linhas.filter(({ u, escopo, niveis }) => {
    if (lojasDoFiltro && !escopo.lojas.some((id) => lojasDoFiltro.includes(id))) return false;
    if (perfil !== "todos" && u.perfil !== perfil) return false;
    if (status === "ativos" && u.status !== "ativo") return false;
    if (status === "bloqueados" && u.status === "ativo") return false;
    if (status === "nunca" && u.lastLoginAt) return false;
    if (status === "inativos30" && (u.lastLoginAt && (diasDesde(u.lastLoginAt) ?? 0) < 30)) return false;
    if (modulo !== "todos" && niveis[modulo] === "nenhum") return false;
    if (loja !== "todas" && !escopo.lojas.includes(loja)) return false;
    if (busca) {
      const q = busca.toLowerCase();
      if (![u.nome, u.login, u.email, escopo.texto].some((v) => String(v || "").toLowerCase().includes(q))) return false;
    }
    return true;
  });

  const kpis = {
    total: linhas.length,
    ativos: linhas.filter((l) => l.u.status === "ativo").length,
    bloqueados: linhas.filter((l) => l.u.status !== "ativo").length,
    nunca: linhas.filter((l) => !l.u.lastLoginAt).length,
    semana: linhas.filter((l) => l.dias !== null && l.dias <= 7).length,
    acoes: logsNoPeriodo.length,
  };
  const porPerfil = Object.keys(PERFIS).map((p) => ({ p, n: linhas.filter((l) => l.u.perfil === p).length })).filter((x) => x.n);

  const nomesFiltrados = new Set(filtradas.flatMap(({ u }) => [u.nome, u.login]));
  const atividade = logsNoPeriodo.filter((l) => (acaoFiltro === "todas" || l.action === acaoFiltro) && (!busca && perfil === "todos" && status === "todos" && loja === "todas" && modulo === "todos" ? true : nomesFiltrados.has(l.user)));
  const tiposAcao = Array.from(new Set(logs.map((l) => l.action))).sort();

  const colunasPessoas: ColunaExport<(typeof linhas)[number]>[] = [
    { titulo: "Nome", valor: (l) => l.u.nome },
    { titulo: "Login", valor: (l) => l.u.login },
    { titulo: "Perfil", valor: (l) => PERFIS[l.u.perfil]?.label || l.u.perfil },
    { titulo: "Lojas que enxerga", valor: (l) => l.escopo.texto },
    { titulo: "Situação", valor: (l) => (l.u.status === "ativo" ? "Ativo" : "Bloqueado") },
    { titulo: "Último acesso", valor: (l) => fmtData(l.u.lastLoginAt) },
    { titulo: "Nº de acessos", valor: (l) => l.u.loginCount || 0 },
    { titulo: "Ações no período", valor: (l) => l.acoes },
    ...MODULOS.map((m) => ({ titulo: m.label, valor: (l: (typeof linhas)[number]) => ({ altera: "Altera", ve: "Só vê", nenhum: "—" }[l.niveis[m.id]]) })),
  ];
  const resumoTelas = MODULOS.map((m) => {
    const altera = filtradas.filter((l) => l.niveis[m.id] === "altera");
    const ve = filtradas.filter((l) => l.niveis[m.id] === "ve");
    return { m, altera, ve };
  });
  const colunasTelas: ColunaExport<(typeof resumoTelas)[number]>[] = [
    { titulo: "Tela", valor: (r) => r.m.label },
    { titulo: "Alteram", valor: (r) => r.altera.length },
    { titulo: "Só veem", valor: (r) => r.ve.length },
    { titulo: "Quem altera", valor: (r) => r.altera.map((l) => l.u.nome).join(", ") },
    { titulo: "Quem só vê", valor: (r) => r.ve.map((l) => l.u.nome).join(", ") },
  ];
  const colunasAtividade: ColunaExport<AuditLog>[] = [
    { titulo: "Quando", valor: (l) => fmtData(l.timestamp) },
    { titulo: "Quem", valor: (l) => l.user },
    { titulo: "O que fez", valor: (l) => nomeAcao(l.action) },
    { titulo: "Detalhe", valor: (l) => (typeof l.newValue === "string" ? l.newValue : l.key) },
  ];

  const card = "rounded-2xl border border-[#e5eaf1] bg-white shadow-xs";
  const sel = "rounded-xl border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-semibold text-[#152238]";
  const limpar = busca || perfil !== "todos" || status !== "todos" || modulo !== "todos" || loja !== "todas";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          { l: "Usuários", v: kpis.total, c: "text-[#152238]" },
          { l: "Ativos", v: kpis.ativos, c: "text-emerald-700" },
          { l: "Bloqueados", v: kpis.bloqueados, c: "text-red-600" },
          { l: "Nunca entraram", v: kpis.nunca, c: "text-amber-700" },
          { l: "Entraram em 7 dias", v: kpis.semana, c: "text-[#3c63da]" },
          { l: "Ações no período", v: kpis.acoes, c: "text-[#152238]" },
        ].map((k) => (
          <div key={k.l} className={`${card} px-4 py-3`}><p className="text-[10px] font-extrabold uppercase tracking-widest text-[#94a3b8]">{k.l}</p><p className={`mt-1 text-xl font-black ${k.c}`}>{k.v}</p></div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {porPerfil.map(({ p, n }) => (
          <button key={p} onClick={() => setPerfil(perfil === p ? "todos" : p)} title={PERFIS[p].descricao} className={`rounded-full px-3 py-1 text-[11px] font-bold ${perfil === p ? "bg-[#3c63da] text-white" : "bg-[#f1f5fb] text-[#4b5e7a]"}`}>{PERFIS[p].label}: {n}</button>
        ))}
      </div>

      <div className={`${card} space-y-3 p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94a3b8]" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, login, e-mail ou loja..." className={`${sel} w-full pl-9`} />
          </div>
          <select value={perfil} onChange={(e) => setPerfil(e.target.value)} className={sel} aria-label="Perfil"><option value="todos">Todos os perfis</option>{Object.entries(PERFIS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel} aria-label="Situação"><option value="todos">Todas as situações</option><option value="ativos">Ativos</option><option value="bloqueados">Bloqueados</option><option value="nunca">Nunca entraram</option><option value="inativos30">Sem entrar há 30+ dias</option></select>
          <select value={modulo} onChange={(e) => setModulo(e.target.value)} className={sel} aria-label="Tela"><option value="todos">Quem acessa: qualquer tela</option>{MODULOS.map((m) => <option key={m.id} value={m.id}>Quem acessa: {m.label}</option>)}</select>
          <select value={loja} onChange={(e) => setLoja(e.target.value)} className={sel} aria-label="Loja"><option value="todas">Todas as lojas</option>{franchises.map((f) => <option key={f.id} value={f.id}>Enxerga: {f.name}</option>)}</select>
          {limpar && <button onClick={() => { setBusca(""); setPerfil("todos"); setStatus("todos"); setModulo("todos"); setLoja("todas"); }} className="flex items-center gap-1 text-xs text-[#94a3b8] hover:text-red-500"><X className="h-3.5 w-3.5" /> Limpar</button>}
        </div>
        <DateMultiFilter selection={datas} onChange={setDatas} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {([["pessoas", "Por pessoa", Users], ["telas", "Por tela", Grid3X3], ["atividade", "Atividade", Activity]] as const).map(([k, l, Icon]) => (
            <button key={k} onClick={() => setVisao(k)} className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold ${visao === k ? "bg-[#3c63da] text-white" : "bg-white text-[#4b5e7a] border border-[#e5eaf1]"}`}><Icon className="h-3.5 w-3.5" /> {l}</button>
          ))}
        </div>
        {visao === "pessoas" && <ExportBar nome="Mapa de acessos por pessoa" subtitulo={`Período das ações: ${descreverPeriodo(datas)}`} colunas={colunasPessoas} linhas={filtradas} />}
        {visao === "telas" && <ExportBar nome="Mapa de acessos por tela" colunas={colunasTelas} linhas={resumoTelas} />}
        {visao === "atividade" && <ExportBar nome="Atividade dos usuários" subtitulo={`Período: ${descreverPeriodo(datas)}`} colunas={colunasAtividade} linhas={atividade} />}
      </div>

      {visao === "pessoas" && (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[1100px] text-xs">
            <thead>
              <tr className="border-b border-[#e5eaf1] bg-[#f8faff] text-[10px] font-extrabold uppercase tracking-wider text-[#8ea1be]">
                <th className="px-3 py-3 text-left">Pessoa</th>
                <th className="px-3 py-3 text-left">Lojas que enxerga</th>
                <th className="px-3 py-3 text-left">Último acesso</th>
                <th className="px-2 py-3 text-center" title="Ações registradas no período escolhido">Ações</th>
                {MODULOS.map((m) => <th key={m.id} className="px-1 py-3 text-center" title={m.label}><span className="block max-w-[64px] truncate normal-case tracking-normal">{m.label}</span></th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f4fb]">
              {filtradas.length === 0 ? (
                <tr><td colSpan={4 + MODULOS.length} className="py-10 text-center text-[#94a3b8]">Nenhum usuário com esses filtros.</td></tr>
              ) : filtradas.map(({ u, escopo, niveis, acoes, dias }) => (
                <tr key={u.id} className="hover:bg-[#f8faff]">
                  <td className="px-3 py-2.5">
                    <b className="block text-[#152238]">{u.nome}</b>
                    <span className="text-[10px] text-[#8ea1be]">{u.login} · {PERFIS[u.perfil]?.label || u.perfil}</span>
                    {u.status !== "ativo" && <span className="ml-1 rounded-full bg-red-50 px-1.5 text-[10px] font-bold text-red-600">bloqueado</span>}
                  </td>
                  <td className="max-w-[200px] truncate px-3 py-2.5 text-[#4b5e7a]" title={escopo.texto}>{escopo.texto}</td>
                  <td className={`px-3 py-2.5 ${!u.lastLoginAt ? "text-amber-700" : (dias ?? 0) >= 30 ? "text-red-600" : "text-[#4b5e7a]"}`}>{fmtData(u.lastLoginAt)}<span className="block text-[10px] text-[#94a3b8]">{u.loginCount || 0} acesso(s)</span></td>
                  <td className="px-2 py-2.5 text-center font-bold text-[#152238]">{acoes}</td>
                  {MODULOS.map((m) => <td key={m.id} className="px-1 py-2.5 text-center"><NivelIcone nivel={niveis[m.id]} obs={observacoes(u.perfil, m.id)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-[#f0f4fb] px-3 py-2 text-[10px] text-[#8ea1be]">✎ vê e altera · <Eye className="inline h-3 w-3" /> só consulta · — sem acesso · ✎* altera com limite (passe o mouse para ver). As regras são as mesmas que liberam o menu e as travas do servidor.</p>
        </div>
      )}

      {visao === "telas" && (
        <div className="grid gap-3 md:grid-cols-2">
          {resumoTelas.map(({ m, altera, ve }) => (
            <div key={m.id} className={`${card} p-4`}>
              <div className="flex items-center justify-between"><h4 className="text-sm font-extrabold text-[#152238]">{m.label}</h4><span className="text-[11px] text-[#69778c]"><b className="text-emerald-700">{altera.length}</b> alteram · <b className="text-sky-700">{ve.length}</b> só veem</span></div>
              <div className="mt-2 flex flex-wrap gap-1">
                {altera.map(({ u }) => <span key={u.id} title={observacoes(u.perfil, m.id) || "vê e altera"} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">{u.nome}</span>)}
                {ve.map(({ u }) => <span key={u.id} className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700"><Eye className="mr-0.5 inline h-2.5 w-2.5" />{u.nome}</span>)}
                {!altera.length && !ve.length && <span className="text-[11px] text-[#94a3b8]">Ninguém no filtro atual.</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {visao === "atividade" && (
        <div className={`${card} overflow-hidden`}>
          <div className="flex flex-wrap items-center gap-2 border-b border-[#f0f4fb] px-4 py-3">
            <ShieldCheck className="h-4 w-4 text-[#3c63da]" />
            <span className="text-xs text-[#69778c]">{podeVerTudo ? "Atividade de todos os usuários" : "Sua atividade"} · {descreverPeriodo(datas)}</span>
            <select value={acaoFiltro} onChange={(e) => setAcaoFiltro(e.target.value)} className={`${sel} ml-auto`} aria-label="Tipo de ação"><option value="todas">Todas as ações</option>{tiposAcao.map((a) => <option key={a} value={a}>{nomeAcao(a)}</option>)}</select>
          </div>
          <div className="max-h-[520px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0"><tr className="bg-[#f8faff] text-[10px] font-extrabold uppercase tracking-wider text-[#8ea1be]"><th className="px-4 py-2.5 text-left">Quando</th><th className="px-4 py-2.5 text-left">Quem</th><th className="px-4 py-2.5 text-left">O que fez</th><th className="px-4 py-2.5 text-left">Detalhe</th></tr></thead>
              <tbody className="divide-y divide-[#f0f4fb]">
                {atividade.length === 0 ? <tr><td colSpan={4} className="py-10 text-center text-[#94a3b8]">Nenhuma ação registrada no período e filtros escolhidos.</td></tr> : atividade.slice(0, 500).map((l) => (
                  <tr key={l.id} className="hover:bg-[#f8faff]">
                    <td className="whitespace-nowrap px-4 py-2 text-[#4b5e7a]">{fmtData(l.timestamp)}</td>
                    <td className="px-4 py-2 font-bold text-[#152238]">{l.user}</td>
                    <td className="px-4 py-2 text-[#152238]">{nomeAcao(l.action)}</td>
                    <td className="max-w-[360px] truncate px-4 py-2 text-[#69778c]" title={typeof l.newValue === "string" ? l.newValue : l.key}>{typeof l.newValue === "string" ? l.newValue : l.key}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {atividade.length > 500 && <p className="border-t border-[#f0f4fb] px-4 py-2 text-[10px] text-[#8ea1be]">Mostrando 500 de {atividade.length}. A exportação leva todas.</p>}
        </div>
      )}
    </div>
  );
};
