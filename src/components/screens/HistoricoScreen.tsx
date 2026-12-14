import React, { useEffect, useMemo, useState } from "react";
import { History, RefreshCw, Search } from "lucide-react";
import { buscarHistoricoAPI } from "../../api";
import { LinhaHistorico, type ItemHistorico } from "../comum/HistoricoRegistro";

const SECOES: Record<string, string> = { "": "Tudo", manualEntries: "Lançamentos", bills: "Contas a pagar", contasReceber: "Contas a receber" };

/** Histórico de alterações: quem criou, alterou ou excluiu lançamentos e contas, com antes e depois. */
export const HistoricoScreen: React.FC = () => {
  const [lista, setLista] = useState<ItemHistorico[]>([]);
  const [secao, setSecao] = useState("");
  const [acao, setAcao] = useState("");
  const [busca, setBusca] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const carregar = async () => {
    setCarregando(true); setErro("");
    try { setLista(await buscarHistoricoAPI({ secao, limite: 1000 })); } catch (e: any) { setErro(e?.message || "Não foi possível carregar."); }
    finally { setCarregando(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void carregar(); }, [secao]);
  const filtrada = useMemo(() => lista.filter((h) => (!acao || h.acao === acao) && (!busca || [h.rotulo, h.quem, ...(h.campos || []).flatMap((c) => [c.campo, c.antes, c.depois])].some((v) => String(v || "").toLowerCase().includes(busca.toLowerCase())))), [lista, acao, busca]);
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Operacional</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><History className="h-5 w-5" /> Histórico de alterações</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">Quem criou, alterou ou excluiu lançamentos e contas, quando, e o que era antes e depois. Só registra; não muda nada.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#e5eaf1] bg-white p-3">
        <select value={secao} onChange={(e) => setSecao(e.target.value)} aria-label="Tipo de registro" className="rounded-lg border border-[#e5eaf1] px-2 py-2 text-xs font-semibold">{Object.entries(SECOES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={acao} onChange={(e) => setAcao(e.target.value)} aria-label="Ação" className="rounded-lg border border-[#e5eaf1] px-2 py-2 text-xs font-semibold"><option value="">Criou, alterou e excluiu</option><option value="criado">Só criações</option><option value="alterado">Só alterações</option><option value="excluido">Só exclusões</option></select>
        <label className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#94a3b8]" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar descrição, pessoa, valor…" aria-label="Buscar no histórico" className="w-full rounded-lg border border-[#e5eaf1] py-2 pl-8 pr-2 text-xs" /></label>
        <button type="button" onClick={() => void carregar()} className="inline-flex items-center gap-1 rounded-lg border border-[#dce4f0] px-3 py-2 text-xs font-bold"><RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} />Atualizar</button>
      </div>
      {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}
      {!erro && !carregando && !filtrada.length && <p className="rounded-xl border border-dashed border-[#dbe5f6] bg-white p-6 text-center text-xs text-[#8ea1be]">Nenhuma alteração registrada ainda. O histórico começa a contar a partir desta versão.</p>}
      <ul className="space-y-1.5">{filtrada.slice(0, 500).map((h) => <LinhaHistorico key={h.id} h={h} mostrarRotulo />)}</ul>
    </div>
  );
};
