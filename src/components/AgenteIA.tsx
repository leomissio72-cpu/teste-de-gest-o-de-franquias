import React, { useEffect, useRef, useState } from "react";
import { semMarkdown } from "../utils/semMarkdown";
import { RotateCcw, Send, X } from "lucide-react";
import { useConversaGuardada } from "../utils/conversaGuardada";
import type { ScreenType } from "../types";
import { perguntarAgenteAPI } from "../api";

type Msg = { papel: "usuario" | "assistente"; texto: string; acoes?: Array<{ rotulo: string; tela: string }>; aviso?: string };
const SUGESTOES = ["Quanto vendi este mês?", "Quais contas vencem esta semana?", "Qual foi o lucro do mês passado?", "Como está o CMV?", "Qual unidade vendeu mais?", "Tem pedido para aprovar?", "Como faço o fechamento de caixa?"];

/** Evento que abre o assistente (disparado pelo botão do topo). */
export const EVENTO_ABRIR_AGENTE = "abrir-agente-ia";
export const abrirAgenteIA = () => window.dispatchEvent(new Event(EVENTO_ABRIR_AGENTE));

interface Props { currentTenantId: string; currentBusinessId: string; tela: string; nome?: string; onNavigate: (s: ScreenType) => void }

/** Agente de IA em todas as telas: a pessoa pergunta e ele responde com os dados do sistema. */
export const AgenteIA: React.FC<Props> = ({ currentTenantId, currentBusinessId, tela, nome, onNavigate }) => {
  // Conversa, texto digitado e painel aberto ficam guardados (fechar, trocar de tela ou recarregar não apaga).
  const { conversa, setConversa, texto, setTexto, aberto, setAberto, limpar } = useConversaGuardada<Msg>("agente");
  const [carregando, setCarregando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "nearest" }); }, [conversa, carregando, aberto]);
  const perguntar = async (q: string) => {
    const pergunta = q.trim();
    if (!pergunta || carregando) return;
    const nova: Msg[] = [...conversa, { papel: "usuario", texto: pergunta }];
    setConversa(nova); setTexto(""); setCarregando(true);
    try {
      const r = await perguntarAgenteAPI({ conversa: nova.slice(-10).map(({ papel, texto: t }) => ({ papel, texto: t })), tenantId: currentTenantId, businessId: currentBusinessId, tela });
      setConversa([...nova, { papel: "assistente", texto: semMarkdown(r.resposta), acoes: r.acoes, aviso: (r as any).avisoIA }]);
    } catch (e: any) {
      // Não perde a pergunta: ela volta para a caixa de texto para tentar de novo.
      setConversa([...nova, { papel: "assistente", texto: e?.message || "Não consegui responder agora. Tente de novo." }]);
      setTexto((t) => t || pergunta);
    } finally { setCarregando(false); }
  };
  // O botão "Pergunte à IA Teste de Gestão de Franquias" fica no topo (Header, antes de "Nuvem"); ele avisa por este evento.
  useEffect(() => {
    const abrir = () => setAberto(true);
    window.addEventListener(EVENTO_ABRIR_AGENTE, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_AGENTE, abrir);
  }, [setAberto]);
  if (!aberto) return null;
  return (
    <div className="fixed top-[4.5rem] right-4 z-[100] flex h-[min(600px,calc(100vh-5.5rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[#cfd8e8] bg-white shadow-2xl" role="dialog" aria-label="Assistente de IA">
      <div className="flex items-center justify-between bg-gradient-to-r from-[#2f52c0] to-[#3c63da] px-4 py-3 text-white">
        <span className="flex items-center gap-2 text-sm font-extrabold">IA Teste de Gestão de Franquias</span>
        <span className="flex items-center gap-2">
          {conversa.length > 0 && <button type="button" onClick={() => { if (window.confirm("Começar uma nova conversa? A conversa atual será apagada.")) limpar(); }} aria-label="Nova conversa" title="Nova conversa" className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold hover:bg-white/30"><RotateCcw className="h-3 w-3" />Nova conversa</button>}
          <button type="button" onClick={() => setAberto(false)} aria-label="Fechar o assistente" className="rounded p-1 hover:bg-white/20"><X className="h-4 w-4" /></button>
        </span>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3" aria-label="Conversa com o agente">
        {!conversa.length && (
          <div className="space-y-2">
            <p className="rounded-xl bg-[#f5f8ff] p-3 text-xs text-[#152238]">Olá{nome ? `, ${nome.split(" ")[0]}` : ""}! Pergunte sobre vendas, despesas, lucro, CMV, contas, caixa, aprovações ou como usar o sistema. Eu respondo com os dados das unidades que você enxerga.</p>
            <div className="flex flex-wrap gap-1.5">{SUGESTOES.map((s) => <button key={s} type="button" onClick={() => void perguntar(s)} className="rounded-full border border-[#cfd8e8] px-2.5 py-1 text-[11px] font-bold text-[#3c63da] hover:bg-[#edf2ff]">{s}</button>)}</div>
          </div>
        )}
        {conversa.map((m, i) => (
          <div key={i} className={m.papel === "usuario" ? "ml-8" : "mr-6"}>
            <div className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-xs ${m.papel === "usuario" ? "bg-[#eef2ff] text-[#1e3a8a]" : "bg-[#f5f8ff] text-[#152238]"}`}>
              {m.texto}
            </div>
            {m.aviso && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-[10px] text-amber-900">ⓘ {m.aviso}</p>}
            {!!m.acoes?.length && <div className="mt-1 flex flex-wrap gap-1">{m.acoes.map((a) => <button key={a.tela + a.rotulo} type="button" onClick={() => { onNavigate(a.tela as ScreenType); setAberto(false); }} className="rounded-lg bg-[#3c63da] px-2 py-1 text-[10px] font-bold text-white">{a.rotulo} →</button>)}</div>}
          </div>
        ))}
        {carregando && <p className="mr-6 rounded-xl bg-[#f5f8ff] px-3 py-2 text-xs text-[#3c63da]">Pensando…</p>}
        <div ref={fim} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void perguntar(texto); }} className="flex gap-2 border-t border-[#eef2f7] p-3">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva sua pergunta…" maxLength={1500} aria-label="Pergunta ao agente" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs focus:border-[#3c63da] focus:outline-none" />
        <button type="submit" disabled={carregando || !texto.trim()} aria-label="Enviar pergunta ao agente" className="rounded-lg bg-[#3c63da] px-3 py-2 text-white disabled:opacity-50"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
};
