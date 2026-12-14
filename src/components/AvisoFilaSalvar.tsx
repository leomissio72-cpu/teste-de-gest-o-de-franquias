import React from "react";
import toast from "react-hot-toast";
import { CloudOff, RefreshCw } from "lucide-react";
import { enviarFila, pendentesParaSalvar } from "../api";
import type { CloudState } from "../types";

/** Aviso fixo enquanto houver alteração guardada neste aparelho esperando o servidor. Some sozinho quando salva. */
export const AvisoFilaSalvar: React.FC<{ onSalvo: (s: CloudState) => void }> = ({ onSalvo }) => {
  const [pendentes, setPendentes] = React.useState(() => pendentesParaSalvar());
  const [enviando, setEnviando] = React.useState(false);
  React.useEffect(() => {
    const mudou = (e: Event) => setPendentes((e as CustomEvent).detail?.pendentes ?? pendentesParaSalvar());
    const salvo = (e: Event) => { const st = (e as CustomEvent).detail; if (st) onSalvo(st); toast.success("Alterações guardadas no aparelho foram salvas no servidor."); };
    const recusada = (e: Event) => { const d = (e as CustomEvent).detail || {}; toast.error(`Uma alteração não pôde ser salva (${d.secao}): ${d.motivo}`, { duration: 12000 }); };
    window.addEventListener("fila-salvar", mudou); window.addEventListener("fila-salva", salvo); window.addEventListener("fila-recusada", recusada);
    return () => { window.removeEventListener("fila-salvar", mudou); window.removeEventListener("fila-salva", salvo); window.removeEventListener("fila-recusada", recusada); };
  }, [onSalvo]);
  if (!pendentes) return null;
  const tentar = async () => { setEnviando(true); try { await enviarFila(); } finally { setEnviando(false); setPendentes(pendentesParaSalvar()); } };
  return (
    <div role="status" className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-32px)] max-w-xl -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 shadow-lg">
      <CloudOff className="h-4 w-4 shrink-0" />
      <span className="flex-1"><b>{pendentes} alteração(ões) aguardando para salvar.</b> Estão guardadas neste aparelho e serão salvas sozinhas quando o servidor responder. Não limpe os dados do navegador.</span>
      <button type="button" onClick={() => void tentar()} disabled={enviando} className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 font-bold disabled:opacity-50">
        <RefreshCw className={`h-3.5 w-3.5 ${enviando ? "animate-spin" : ""}`} /> Tentar agora
      </button>
    </div>
  );
};
