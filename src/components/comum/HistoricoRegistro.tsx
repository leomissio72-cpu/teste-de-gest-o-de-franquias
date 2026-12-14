import React, { useEffect, useState } from "react";
import { History } from "lucide-react";
import { buscarHistoricoAPI } from "../../api";

export interface ItemHistorico { id: string; quando: string; quem: string; secao: string; registroId: string; acao: "criado" | "alterado" | "excluido"; rotulo: string; campos?: Array<{ campo: string; antes: string; depois: string }> }

const quando = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`; };
const ACAO = { criado: "Criou", alterado: "Alterou", excluido: "Excluiu" } as const;
const valor = (campo: string, v: string) => (/^\d{4}-\d{2}-\d{2}T/.test(v) ? quando(v) : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : v || "—");

export const LinhaHistorico: React.FC<{ h: ItemHistorico; mostrarRotulo?: boolean }> = ({ h, mostrarRotulo }) => (
  <li className="rounded-lg border border-[#eef2f7] bg-white px-3 py-2 text-[11px]">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span><b className={h.acao === "excluido" ? "text-red-700" : h.acao === "criado" ? "text-emerald-700" : "text-[#152238]"}>{ACAO[h.acao]}</b>{mostrarRotulo ? <> · <b>{h.rotulo}</b></> : null} · {h.quem}</span>
      <span className="text-[10px] text-[#8ea1be]">{quando(h.quando)}</span>
    </div>
    {h.campos && h.acao === "alterado" && (
      <ul className="mt-1 space-y-0.5 text-[10px] text-[#526078]">
        {h.campos.map((c, i) => <li key={i}><b>{c.campo}:</b> <span className="text-red-700 line-through">{valor(c.campo, c.antes)}</span> → <span className="text-emerald-700">{valor(c.campo, c.depois)}</span></li>)}
      </ul>
    )}
  </li>
);

/** "Histórico desta conta/lançamento": quem criou, alterou (campo a campo) e quando. */
export const HistoricoRegistro: React.FC<{ registroId: string }> = ({ registroId }) => {
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<ItemHistorico[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!aberto || lista) return;
    buscarHistoricoAPI({ registro: registroId, limite: 100 }).then(setLista).catch((e) => setErro(e?.message || "Não foi possível carregar."));
  }, [aberto, lista, registroId]);
  return (
    <div className="rounded-lg border border-[#e5eaf1] bg-[#f8fafd] p-2" aria-label="Histórico do registro">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center justify-between text-[11px] font-bold text-[#334155]">
        <span className="flex items-center gap-1"><History className="h-3.5 w-3.5" />Histórico de alterações</span><span className="text-[#3c63da]">{aberto ? "Esconder" : "Ver"}</span>
      </button>
      {aberto && (
        <div className="mt-2 max-h-48 overflow-y-auto">
          {erro && <p className="text-[11px] text-red-700">{erro}</p>}
          {!erro && !lista && <p className="text-[11px] text-[#8ea1be]">Carregando…</p>}
          {lista && !lista.length && <p className="text-[11px] text-[#8ea1be]">Nenhuma alteração registrada ainda (o histórico começa a contar a partir de agora).</p>}
          {lista && lista.length > 0 && <ul className="space-y-1">{lista.map((h) => <LinhaHistorico key={h.id} h={h} />)}</ul>}
        </div>
      )}
    </div>
  );
};
