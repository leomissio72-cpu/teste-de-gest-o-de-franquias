import React, { useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles } from "lucide-react";
import { perguntarAssistenteIA, statusIA } from "../api";
import { semMarkdown } from "../utils/semMarkdown";
import { useConversaGuardada } from "../utils/conversaGuardada";

type Msg = { papel: "usuario" | "assistente"; texto: string };

interface Props {
  tela: "fechamento" | "aprovacoes" | "erros" | "contas";
  titulo?: string;
  /** Perguntas prontas mostradas como atalhos. */
  sugestoes: string[];
  tenantId?: string;
  /** Dados da tela no momento da pergunta (o servidor completa com o histórico). */
  contexto?: () => unknown;
}

let statusCache: Promise<{ configurada: boolean; provedores: string[] }> | null = null;

/** Conversa com o assistente de IA da tela. Sem chave na Vercel, explica como ligar. */
export const AssistenteIA: React.FC<Props> = ({ tela, titulo = "IA Teste de Gestão de Franquias — pergunte ao assistente", sugestoes, tenantId, contexto }) => {
  // A conversa e o texto digitado ficam guardados por tela (trocar de tela ou recarregar não apaga).
  const { conversa, setConversa, texto, setTexto, limpar } = useConversaGuardada<Msg>(`tela_${tela}`);
  const [carregando, setCarregando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [ligada, setLigada] = useState<boolean | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    statusCache ||= statusIA().catch(() => ({ configurada: false, provedores: [] }));
    statusCache.then((s) => setLigada(s.configurada));
  }, []);
  useEffect(() => { fim.current?.scrollIntoView({ block: "nearest" }); }, [conversa, carregando]);

  const perguntar = async (pergunta: string) => {
    const q = pergunta.trim();
    if (!q || carregando) return;
    const nova = [...conversa, { papel: "usuario" as const, texto: q }];
    setConversa(nova); setTexto(""); setAviso(""); setCarregando(true);
    try {
      const r = await perguntarAssistenteIA({ tela, tenantId, contexto: contexto?.(), conversa: nova.slice(-10) });
      setConversa([...nova, { papel: "assistente", texto: semMarkdown(r.resposta) }]);
      if (r.avisoIA) setAviso(r.avisoIA);
    } catch (e: any) {
      setAviso(e?.message || "O assistente não respondeu agora.");
      setConversa(conversa);
      setTexto(q);
    } finally { setCarregando(false); }
  };

  return (
    <div className="space-y-2 rounded-2xl border border-[#cfd8e8] bg-white p-4" aria-label="Assistente de IA">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Bot className="h-4 w-4 text-[#3c63da]" />{titulo}</h3>
        {conversa.length > 0 && <button type="button" onClick={() => { if (window.confirm("Começar uma nova conversa? A conversa atual será apagada.")) limpar(); }} className="rounded-full bg-[#edf2ff] px-2 py-0.5 text-[10px] font-bold text-[#3c63da] hover:bg-[#dbe5f6]">Nova conversa</button>}
      </div>
      {ligada === false && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">Respondendo com os dados do sistema. Para perguntas livres, o Administrador Geral liga a IA completa em <b>Configurações &amp; Gestão → Inteligência Artificial</b>.</p>
      )}
      {conversa.length > 0 && (
        <div className="max-h-72 space-y-2 overflow-y-auto pr-1" aria-label="Conversa com o assistente">
          {conversa.map((m, i) => (
            <div key={i} className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-xs ${m.papel === "usuario" ? "ml-6 bg-[#eef2ff] text-[#1e3a8a]" : "mr-6 bg-[#f5f8ff] text-[#152238]"}`}>
              {m.papel === "assistente" && <Sparkles className="mr-1 inline h-3 w-3 text-[#3c63da]" />}{m.texto}
            </div>
          ))}
          {carregando && <p className="mr-6 rounded-lg bg-[#f5f8ff] px-3 py-2 text-xs text-[#3c63da]">Pensando…</p>}
          <div ref={fim} />
        </div>
      )}
      {aviso && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900" role="alert">{aviso}</p>}
      <div className="flex flex-wrap gap-1.5">
        {sugestoes.map((s) => (
          <button key={s} type="button" disabled={carregando} onClick={() => void perguntar(s)} className="rounded-full border border-[#cfd8e8] px-2 py-1 text-[10px] font-bold text-[#3c63da] hover:bg-[#edf2ff] disabled:opacity-50">{s}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void perguntar(texto); }} className="flex gap-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva sua pergunta…" maxLength={1500} className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs focus:border-[#3c63da] focus:outline-none" aria-label="Pergunta ao assistente" />
        <button type="submit" disabled={carregando || !texto.trim()} className="inline-flex items-center gap-1 rounded-lg bg-[#3c63da] px-3 py-2 text-xs font-bold text-white disabled:opacity-50" aria-label="Enviar pergunta"><Send className="h-3.5 w-3.5" /></button>
      </form>
    </div>
  );
};
