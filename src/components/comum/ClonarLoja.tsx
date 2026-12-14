import React, { useState } from "react";
import toast from "react-hot-toast";
import { Copy } from "lucide-react";
import type { CloudState, FranchiseUnit } from "../../types";
import { clonarLojaAPI } from "../../api";

const ITENS = [
  { id: "dreParams", nome: "Parâmetros do DRE (metas, royalties, impostos)" },
  { id: "restauranteParams", nome: "Parâmetros do restaurante (CMV e CMO alvo, ticket…)" },
  { id: "vtConfigs", nome: "Vale transporte" },
  { id: "contasFixas", nome: "Contas fixas em aberto dos próximos 12 meses (aluguel, energia…)" },
];

/** Clonar loja modelo: copia as configurações de uma unidade para outra (nova). Não apaga nada. */
export const ClonarLoja: React.FC<{ unidades: FranchiseUnit[]; onState: (s: CloudState) => void }> = ({ unidades, onState }) => {
  const [aberto, setAberto] = useState(false);
  const [origem, setOrigem] = useState("");
  const [destino, setDestino] = useState("");
  const [itens, setItens] = useState<string[]>(["dreParams", "restauranteParams", "vtConfigs"]);
  const [substituir, setSubstituir] = useState(false);
  const [indo, setIndo] = useState(false);
  const nome = (id: string) => unidades.find((u) => u.id === id)?.name || id;
  const clonar = async () => {
    if (!origem || !destino) { toast.error("Escolha a loja modelo e a loja que vai receber."); return; }
    if (!window.confirm(`Copiar de ${nome(origem)} para ${nome(destino)}:\n\n${itens.map((i) => "• " + ITENS.find((x) => x.id === i)?.nome).join("\n")}\n\n${substituir ? "O que a loja de destino já tiver será SUBSTITUÍDO." : "O que a loja de destino já tiver fica como está."}`)) return;
    setIndo(true);
    try {
      const r = await clonarLojaAPI(origem, destino, itens, substituir);
      onState(r.state);
      toast.success(`Copiado para ${nome(destino)}: ${r.feito.join(", ")}.${r.pulado.length ? ` Não copiado: ${r.pulado.join("; ")}.` : ""}`, { duration: 7000 });
    } catch (e: any) { toast.error(e?.message || "Não foi possível clonar."); }
    finally { setIndo(false); }
  };
  return (
    <div className="mx-4 mb-6 rounded-2xl border border-[#dbe5f6] bg-white p-4 md:mx-6" aria-label="Clonar loja modelo">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center justify-between text-left text-sm font-bold text-[#152238]">
        <span className="flex items-center gap-2"><Copy className="h-4 w-4 text-[#3c63da]" />Clonar loja modelo (copiar configurações para uma loja nova)</span>
        <span className="text-xs text-[#3c63da]">{aberto ? "Esconder" : "Abrir"}</span>
      </button>
      {aberto && (
        <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <label><span className="mb-1 block text-[10px] font-extrabold uppercase text-[#69778c]">Loja modelo (de onde copiar)</span><select value={origem} onChange={(e) => setOrigem(e.target.value)} aria-label="Loja modelo" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2"><option value="">Escolha…</option>{unidades.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label><span className="mb-1 block text-[10px] font-extrabold uppercase text-[#69778c]">Loja que vai receber</span><select value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Loja de destino" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2"><option value="">Escolha…</option>{unidades.filter((u) => u.id !== origem).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <div className="space-y-1 sm:col-span-2">
            {ITENS.map((i) => <label key={i.id} className="flex items-center gap-2"><input type="checkbox" checked={itens.includes(i.id)} onChange={(e) => setItens(e.target.checked ? [...itens, i.id] : itens.filter((x) => x !== i.id))} />{i.nome}</label>)}
            <label className="flex items-center gap-2 text-amber-800"><input type="checkbox" checked={substituir} onChange={(e) => setSubstituir(e.target.checked)} />Substituir o que a loja de destino já tiver (sem marcar, nada dela muda)</label>
          </div>
          <p className="text-[11px] text-[#69778c] sm:col-span-2">O Plano de Contas e as categorias já valem para todas as lojas. Lançamentos, vendas e contas pagas nunca são copiados.</p>
          <div className="sm:col-span-2"><button type="button" disabled={indo || !itens.length} onClick={() => void clonar()} className="rounded-lg bg-[#3c63da] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{indo ? "Copiando…" : "Copiar configurações"}</button></div>
        </div>
      )}
    </div>
  );
};
