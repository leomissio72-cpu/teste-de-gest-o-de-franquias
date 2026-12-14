import React, { useEffect, useMemo, useState } from "react";
import { Eraser } from "lucide-react";
import toast from "react-hot-toast";
import type { CloudState } from "../types";
import { clearUnitsData } from "../api";
import { ITENS_LIMPEZA, ItemLimpeza, contarSelecao, selecionarParaApagar } from "../utils/limpezaUnidade";

interface Props {
  state: CloudState | null;
  onLimpo: (state: CloudState) => void;
  /** Unidades do filtro do menu lateral: já vêm marcadas. */
  unidadesFiltro?: string[];
  /** Como o menu descreve o que está sendo visto (ex.: "unidade Morumbi" ou "franquia LAVO"). */
  rotuloFiltro?: string;
}

const NOMES_SECAO: Record<string, string> = { manualEntries: "lançamentos", bills: "contas a pagar", notasFiscais: "notas fiscais", employees: "funcionários" };

/** Apagar dados de unidades específicas, sem resetar a rede inteira. */
export const LimparUnidades: React.FC<Props> = ({ state, onLimpo, unidadesFiltro = [], rotuloFiltro = "" }) => {
  const unidades = state?.franchises || [];
  const [escolhidas, setEscolhidas] = useState<Set<string>>(new Set(unidadesFiltro));
  // Mudou o filtro do menu: a seleção acompanha.
  useEffect(() => { setEscolhidas(new Set(unidadesFiltro)); }, [unidadesFiltro.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [itens, setItens] = useState<Set<ItemLimpeza>>(new Set(["lancamentos"]));
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [apagando, setApagando] = useState(false);

  const pedido = { unitIds: [...escolhidas], itens: [...itens], inicio: inicio || undefined, fim: fim || undefined };
  const sel = useMemo(() => selecionarParaApagar((state || {}) as any, pedido), [state, escolhidas, itens, inicio, fim]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = contarSelecao(sel);
  const comPeriodo = Boolean(inicio || fim);
  const nomes = unidades.filter((u) => escolhidas.has(u.id)).map((u) => u.name);
  const resumo = [
    ...Object.entries(sel.listas).map(([s, l]) => `${l.length} ${NOMES_SECAO[s] || s}`),
    ...(Object.keys(sel.mapas).length ? ["parâmetros"] : []),
  ].join(", ");

  const alternar = <T,>(set: Set<T>, v: T, fn: (s: Set<T>) => void) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); fn(n); };

  // Atalho: tudo da unidade/franquia que está sendo vista no menu.
  const pedidoVisto = { unitIds: unidadesFiltro, itens: ITENS_LIMPEZA.map((d) => d.id) as ItemLimpeza[], inicio: undefined as string | undefined, fim: undefined as string | undefined };
  const selVisto = useMemo(() => selecionarParaApagar((state || {}) as any, pedidoVisto), [state, unidadesFiltro.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalVisto = contarSelecao(selVisto);
  const nomesVistos = unidades.filter((u) => unidadesFiltro.includes(u.id)).map((u) => u.name);
  const resumoVisto = [
    ...Object.entries(selVisto.listas).map(([s, l]) => `${l.length} ${NOMES_SECAO[s] || s}`),
    ...(Object.keys(selVisto.mapas).length ? ["parâmetros"] : []),
  ].join(", ");

  const apagar = async (p = pedido, qtd = total, quais = nomes, oque = resumo) => {
    if (!qtd) return;
    const temPeriodo = Boolean(p.inicio || p.fim);
    const frase = window.prompt(`Vai apagar ${qtd} registro(s) de ${quais.join(", ")}: ${oque}${temPeriodo ? ` (de ${p.inicio || "início"} até ${p.fim || "hoje"})` : ""}.\nSó ${quais.length === 1 ? "esta unidade é afetada" : "estas unidades são afetadas"}; as outras ficam como estão e uma cópia do que sair é guardada e baixada.\n\nDigite APAGAR para confirmar:`);
    if (frase?.trim().toUpperCase() !== "APAGAR") { toast.error("Cancelado. Nada foi apagado."); return; }
    setApagando(true);
    try {
      const r = await clearUnitsData(p);
      // Cópia do que saiu, para conferir ou recuperar depois.
      const blob = new Blob([JSON.stringify(r.copia, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `apagado-${quais.join("-").replace(/[^\w-]+/g, "_").slice(0, 60)}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      onLimpo(r.state);
      toast.success(`${r.apagados} registro(s) apagado(s) de ${quais.join(", ")}. As outras unidades não foram mexidas. A cópia foi baixada.`);
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível apagar.");
    } finally {
      setApagando(false);
    }
  };

  return (
    <div id="limpar-unidades" className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
      <div>
        <h4 className="flex items-center gap-2 text-sm font-extrabold text-amber-900"><Eraser className="h-4 w-4" /> Apagar dados de unidades específicas</h4>
        <p className="mt-1 text-xs text-amber-900/80">Escolha as unidades e o que apagar. As outras unidades, os usuários e o cadastro das lojas continuam como estão. Antes de apagar, o sistema baixa uma cópia do que vai sair.</p>
      </div>

      {unidadesFiltro.length ? (
        <div id="apagar-o-que-estou-vendo" className="flex flex-col gap-3 rounded-xl border-2 border-red-300 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-[#152238]">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-red-700">Você está vendo: {rotuloFiltro || nomesVistos.join(", ")}</p>
            <p className="mt-0.5">{totalVisto ? <>Apagar <b>todos os dados</b> de <b>{nomesVistos.join(", ")}</b>: {resumoVisto}. As outras unidades não são mexidas.</> : <>Não há dados para apagar em {nomesVistos.join(", ")}.</>}</p>
          </div>
          <button type="button" onClick={() => void apagar(pedidoVisto, totalVisto, nomesVistos, resumoVisto)} disabled={!totalVisto || apagando} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-500 disabled:opacity-50">
            <Eraser className="h-3.5 w-3.5" /> {apagando ? "Apagando…" : `Apagar dados de ${nomesVistos.length === 1 ? nomesVistos[0] : `${nomesVistos.length} unidades`}`}
          </button>
        </div>
      ) : (
        <p className="rounded-xl border border-amber-200 bg-white px-4 py-2 text-xs text-amber-900">Dica: escolha a franquia ou a unidade no menu da esquerda e aparece aqui o botão para apagar só os dados dela. Ou marque abaixo.</p>
      )}

      <p className="text-[11px] font-bold text-[#69778c]">Ou escolha em detalhe (só alguns tipos de dado ou um período):</p>

      <div>
        <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">1. Unidades {unidadesFiltro.length ? <span className="normal-case tracking-normal text-amber-800">· já marcada(s) pelo filtro do menu</span> : null}</p>
        <div className="flex flex-wrap gap-2">
          {unidades.map((u) => (
            <label key={u.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${escolhidas.has(u.id) ? "border-amber-500 bg-white text-amber-900" : "border-[#e5eaf1] bg-white text-[#526078]"}`}>
              <input type="checkbox" checked={escolhidas.has(u.id)} onChange={() => alternar(escolhidas, u.id, setEscolhidas)} aria-label={`Unidade ${u.name}`} />
              {u.name}
            </label>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">2. O que apagar</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {ITENS_LIMPEZA.map((d) => (
            <label key={d.id} className="flex cursor-pointer items-center gap-2 text-xs text-[#152238]">
              <input type="checkbox" checked={itens.has(d.id)} onChange={() => alternar(itens, d.id, setItens)} aria-label={d.nome} />
              {d.nome}
            </label>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">3. Período (opcional)</p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span>De</span>
          <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className="rounded-lg border border-[#dce4f0] bg-white px-2 py-1.5" aria-label="Apagar a partir de" />
          <span>até</span>
          <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="rounded-lg border border-[#dce4f0] bg-white px-2 py-1.5" aria-label="Apagar até" />
          {comPeriodo && <button type="button" onClick={() => { setInicio(""); setFim(""); }} className="text-[11px] font-bold text-[#3c63da] hover:underline">Limpar período</button>}
          <span className="text-[11px] text-[#69778c]">Vazio = todo o período. O período vale para lançamentos, contas e notas{itens.has("parametros") && comPeriodo ? "; parâmetros e funcionários não têm data e só saem sem período" : ""}.</span>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[#152238]">
          {!escolhidas.size ? "Escolha pelo menos uma unidade." : !itens.size ? "Escolha o que apagar." : total ? <>Vai apagar <b>{total}</b> registro(s) de <b>{nomes.join(", ")}</b>: {resumo}.</> : "Nada a apagar com essa escolha."}
        </p>
        <button type="button" onClick={() => void apagar()} disabled={!total || apagando} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-500 disabled:opacity-50">
          <Eraser className="h-3.5 w-3.5" /> {apagando ? "Apagando…" : "Apagar dados escolhidos"}
        </button>
      </div>
    </div>
  );
};
