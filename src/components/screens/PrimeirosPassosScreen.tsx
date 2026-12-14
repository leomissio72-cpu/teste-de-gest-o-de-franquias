import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Circle, Rocket, SkipForward } from "lucide-react";
import type { Business, CloudState, FranchiseUnit, ScreenType, UserSession } from "../../types";
import { escopoAtual } from "../../utils/escopo";
import { passosOnboarding, type Passo } from "../../utils/onboarding";
import { apiPost, statusIA } from "../../api";
import { inscricaoAtual } from "../../utils/push";

const CHAVE = (login: string) => `onboarding_pulados_${login}`;
export const lerPulados = (login: string): string[] => { try { return JSON.parse(localStorage.getItem(CHAVE(login)) || "[]"); } catch { return []; } };
const salvarPulados = (login: string, ids: string[]) => { try { localStorage.setItem(CHAVE(login), JSON.stringify(ids)); } catch { /* sem armazenamento */ } };

/** Lê a situação atual do sistema e calcula os passos (usado pela tela e pelo aviso do Início). */
export function usePassos(state: CloudState | null, userSession: UserSession | null, currentTenantId: string, currentBusinessId: string): { passos: Passo[]; carregado: boolean } {
  const [certificados, setCertificados] = useState<Record<string, unknown>>({});
  const [pushAtivo, setPushAtivo] = useState(false);
  const [iaLigada, setIaLigada] = useState(false);
  const [carregado, setCarregado] = useState(false);
  useEffect(() => {
    let vivo = true;
    void Promise.all([
      apiPost("/api/nfe/sefaz/status", { vault: (state as any)?.nfeCertVault }).then((r: any) => r?.certificados || {}).catch(() => ({})),
      inscricaoAtual().then((s) => Boolean(s)).catch(() => false),
      statusIA().then((s) => s.configurada).catch(() => false),
    ]).then(([c, p, ia]) => { if (vivo) { setCertificados(c); setPushAtivo(p); setIaLigada(ia); setCarregado(true); } });
    return () => { vivo = false; };
  }, [(state as any)?.nfeCertVault]);
  const passos = useMemo(() => {
    if (!state || !userSession) return [];
    const franchises = (state.franchises || []) as FranchiseUnit[];
    const businesses = (state.businesses || []) as Business[];
    const escopo = escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name);
    const metodos = Array.isArray(state.paymentMethods) ? state.paymentMethods : Object.values(state.paymentMethods || {}).flat();
    return passosOnboarding({
      perfil: userSession.profile,
      businesses: businesses as any,
      franchises,
      usuarios: (state.users || []).length,
      planoContas: ((state as any).planoContas || []).length,
      taxasCadastradas: (metodos as any[]).some((m) => Number(m?.fee) > 0),
      certificados,
      unidadesDaVisao: escopo.unidades,
      extratoImportado: (state.manualEntries || []).some((e) => e.sourceFile || e.pay === "Importação"),
      contasAgendadas: (state.bills || []).length,
      fechamentos: ((state as any).vendasDiarias || []).length,
      pushAtivo,
      iaLigada,
    });
  }, [state, userSession, currentTenantId, currentBusinessId, certificados, pushAtivo, iaLigada]);
  return { passos, carregado };
}

interface Props { state: CloudState | null; userSession: UserSession | null; currentTenantId: string; currentBusinessId: string; onNavigate: (s: ScreenType) => void }

/** Primeiros passos: roteiro de configuração com o que já está feito (conferido sozinho) e o que falta. */
export const PrimeirosPassosScreen: React.FC<Props> = ({ state, userSession, currentTenantId, currentBusinessId, onNavigate }) => {
  const login = userSession?.login || "";
  const { passos, carregado } = usePassos(state, userSession, currentTenantId, currentBusinessId);
  const [pulados, setPulados] = useState<string[]>(() => lerPulados(login));
  const concluidos = passos.filter((p) => p.feito || pulados.includes(p.id)).length;
  const pct = passos.length ? Math.round((concluidos / passos.length) * 100) : 0;
  const proximo = passos.find((p) => !p.feito && !pulados.includes(p.id));
  const alternarPulo = (id: string) => { const n = pulados.includes(id) ? pulados.filter((x) => x !== id) : [...pulados, id]; setPulados(n); salvarPulados(login, n); };
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Principal</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Rocket className="h-5 w-5" /> Primeiros passos</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">O roteiro para deixar o sistema pronto. Cada passo é conferido sozinho: quando você termina, ele fica verde.</p>
      </div>
      <div className="rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Progresso da configuração">
        <div className="flex items-center justify-between text-xs font-bold text-[#334155]"><span>{concluidos} de {passos.length} passos concluídos</span><span>{pct}%</span></div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-[#eef2f7]"><div className="h-full rounded-full bg-gradient-to-r from-[#3c63da] to-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
        {proximo ? <p className="mt-2 text-xs text-[#526078]">Próximo passo: <b className="text-[#152238]">{proximo.titulo}</b></p> : passos.length > 0 && <p className="mt-2 text-xs font-bold text-emerald-700">Tudo pronto! 🎉 O sistema está configurado.</p>}
        {!carregado && <p className="mt-1 text-[10px] text-[#8ea1be]">Conferindo certificados e notificações…</p>}
      </div>
      <ol className="space-y-2" aria-label="Passos">
        {passos.map((p, i) => {
          const pulado = !p.feito && pulados.includes(p.id);
          return (
            <li key={p.id} className={`flex flex-wrap items-start gap-3 rounded-2xl border bg-white p-4 ${p.feito ? "border-emerald-200" : p === proximo ? "border-[#3c63da] shadow-sm" : "border-[#e5eaf1]"}`} aria-label={`Passo ${i + 1}: ${p.titulo}`}>
              {p.feito ? <CheckCircle2 className="h-6 w-6 flex-shrink-0 text-emerald-600" /> : pulado ? <SkipForward className="h-6 w-6 flex-shrink-0 text-slate-400" /> : <Circle className="h-6 w-6 flex-shrink-0 text-[#c3cee0]" />}
              <div className="min-w-0 flex-1">
                <b className={`block text-sm ${p.feito ? "text-emerald-800" : "text-[#152238]"}`}>{i + 1}. {p.titulo}</b>
                <p className="text-xs text-[#526078]">{p.descricao}</p>
                {p.detalhe && <p className="mt-0.5 text-[10px] text-[#8ea1be]">{p.detalhe}</p>}
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${p.feito ? "bg-emerald-100 text-emerald-800" : pulado ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-800"}`}>{p.feito ? "Feito" : pulado ? "Pulado" : "Pendente"}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => onNavigate(p.tela as ScreenType)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${p.feito ? "border border-[#dce4f0] text-[#334155]" : "bg-[#3c63da] text-white"}`}>{p.feito ? "Abrir" : "Fazer agora"}</button>
                {!p.feito && <button type="button" onClick={() => alternarPulo(p.id)} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold text-[#526078]">{pulado ? "Desfazer pulo" : "Pular"}</button>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

/** Aviso no Início enquanto a configuração não termina. */
export const AvisoPrimeirosPassos: React.FC<Props> = (p) => {
  const login = p.userSession?.login || "";
  const { passos } = usePassos(p.state, p.userSession, p.currentTenantId, p.currentBusinessId);
  const [fechado, setFechado] = useState(() => { try { return sessionStorage.getItem("aviso_passos_fechado") === "1"; } catch { return false; } });
  const pulados = lerPulados(login);
  const faltam = passos.filter((x) => !x.feito && !pulados.includes(x.id));
  if (fechado || !passos.length || !faltam.length) return null;
  return (
    <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#c7d7fb] bg-[#f1f6ff] px-4 py-3 text-xs md:mx-6" aria-label="Aviso de primeiros passos">
      <span className="flex items-center gap-2 text-[#1e3a8a]"><Rocket className="h-4 w-4" /><b>Primeiros passos:</b> {passos.length - faltam.length} de {passos.length} concluídos · próximo: {faltam[0].titulo}</span>
      <span className="flex gap-2">
        <button type="button" onClick={() => p.onNavigate("primeiros_passos" as ScreenType)} className="rounded-lg bg-[#3c63da] px-3 py-1.5 font-bold text-white">Continuar configuração</button>
        <button type="button" onClick={() => { setFechado(true); try { sessionStorage.setItem("aviso_passos_fechado", "1"); } catch { /* */ } }} className="rounded-lg border border-[#c7d7fb] px-3 py-1.5 font-bold text-[#1e3a8a]">Agora não</button>
      </span>
    </div>
  );
};
