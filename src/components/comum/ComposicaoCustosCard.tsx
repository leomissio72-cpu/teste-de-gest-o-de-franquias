import React, { useState } from "react";
import { ChevronDown, Layers } from "lucide-react";
import { ComposicaoCustos, GrupoDre, LinhaComposicao, indicadoresCustoReal } from "../../utils/calculations";
import { RestauranteParams } from "../../types";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${(Number.isFinite(v) ? v : 0).toFixed(1).replace(".", ",")}%`;

const GRUPOS: Array<{ id: GrupoDre; titulo: string; cor: string; barra: string }> = [
  { id: "cmo", titulo: "CMO — mão de obra", cor: "text-orange-700", barra: "bg-orange-400" },
  { id: "cmv", titulo: "CMV — mercadoria e insumos", cor: "text-blue-700", barra: "bg-blue-400" },
  { id: "imposto", titulo: "Impostos", cor: "text-purple-700", barra: "bg-purple-400" },
  { id: "outra", titulo: "Despesas operacionais", cor: "text-red-700", barra: "bg-red-300" },
];

interface Props {
  composicao: ComposicaoCustos;
  dre: { fatBruta: number; receitaLiquida: number; lucroLiquido: number; margemLiquida: number };
  params: RestauranteParams;
  /** Abre o Plano de Contas para reclassificar uma categoria. */
  onAbrirPlano?: () => void;
  /** Mostra os 4 cartões (CMO, CMV, EBITDA, CMO + CMV) acima do detalhamento. */
  comCartoes?: boolean;
}

function Linhas({ linhas, fat, totalGrupo, barra }: { linhas: LinhaComposicao[]; fat: number; totalGrupo: number; barra: string }) {
  const [todas, setTodas] = useState(false);
  if (linhas.length === 0) return <p className="text-[11px] text-[#8ea1be]">Nenhuma despesa neste grupo no período.</p>;
  const mostrar = todas ? linhas : linhas.slice(0, 6);
  return (
    <div className="space-y-1.5">
      {mostrar.map((l) => (
        <div key={l.chave} className="text-[11px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[#334155] font-semibold min-w-0 break-words">
              {l.nome}
              <span className="font-normal text-[#8ea1be]"> · {l.qtd} lanç.</span>
              {l.palavras.length > 0 && <span className="font-normal text-[#8ea1be]"> ({l.palavras.join(", ")})</span>}
            </span>
            <span className="shrink-0 text-right font-mono font-bold text-[#152238]">
              {brl(l.total)}
              <span className="ml-1 font-sans font-normal text-[#8ea1be]">{fat > 0 ? pct((l.total / fat) * 100) : "—"}</span>
            </span>
          </div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#f0f4f8]">
            <div className={`h-full rounded-full ${barra}`} style={{ width: `${totalGrupo > 0 ? Math.min(100, (l.total / totalGrupo) * 100).toFixed(1) : 0}%` }} />
          </div>
        </div>
      ))}
      {linhas.length > 6 && (
        <button type="button" onClick={() => setTodas((v) => !v)} className="text-[11px] font-bold text-[#3c63da] hover:underline">
          {todas ? "Mostrar menos" : `Ver todas as ${linhas.length} categorias`}
        </button>
      )}
    </div>
  );
}

/**
 * CMO e CMV reais do período (somando os lançamentos), comparados com a meta, e de quais categorias vêm.
 * Antes os cartões mostravam faturamento × meta, o que não dizia nada sobre o gasto de verdade.
 */
export const ComposicaoCustosCard: React.FC<Props> = ({ composicao, dre, params, onAbrirPlano, comCartoes = true }) => {
  const r = indicadoresCustoReal(dre, composicao, params);
  const fat = r.faturamento;
  const [aberto, setAberto] = useState(true);
  const semFat = fat <= 0;

  const metaTxt = (real: number, meta: number, acima: boolean) =>
    semFat ? `Meta: ${pct(meta)} do fat.` : `${pct(real)} do fat. · meta ${pct(meta)} ${acima ? "· acima da meta" : "· dentro da meta"}`;

  return (
    <section className="space-y-2" aria-label="CMO e CMV reais">
      {comCartoes && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-orange-600">CMO · CMV · EBITDA</span>
            <span className="text-[10px] text-[#8ea1be]">— valores reais dos lançamentos do período; metas configuráveis em DRE → CMO · CMV · EBITDA</span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className={`rounded-xl border p-4 shadow-xs ${r.cmoAcimaDaMeta ? "border-red-300 bg-red-50" : "border-orange-200 bg-orange-50"}`} aria-label="CMO real">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-700 block">CMO — Mão de Obra</span>
              <strong className="text-xl sm:text-2xl font-extrabold tracking-tight text-orange-800 block mt-1">{brl(r.cmo)}</strong>
              <span className={`text-[11px] block mt-0.5 ${r.cmoAcimaDaMeta ? "text-red-700 font-bold" : "text-orange-600"}`}>{metaTxt(r.cmoPct, r.cmoMeta, r.cmoAcimaDaMeta)}</span>
            </div>
            <div className={`rounded-xl border p-4 shadow-xs ${r.cmvAcimaDaMeta ? "border-red-300 bg-red-50" : "border-blue-200 bg-blue-50"}`} aria-label="CMV real">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 block">CMV — Mercadoria</span>
              <strong className="text-xl sm:text-2xl font-extrabold tracking-tight text-blue-800 block mt-1">{brl(r.cmv)}</strong>
              <span className={`text-[11px] block mt-0.5 ${r.cmvAcimaDaMeta ? "text-red-700 font-bold" : "text-blue-600"}`}>{metaTxt(r.cmvPct, r.cmvMeta, r.cmvAcimaDaMeta)}</span>
            </div>
            <div className={`rounded-xl border p-4 shadow-xs ${r.ebitda >= 0 ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`} aria-label="EBITDA real">
              <span className={`text-[10px] font-extrabold uppercase tracking-wider block ${r.ebitda >= 0 ? "text-green-700" : "text-red-700"}`}>EBITDA</span>
              <strong className={`text-xl sm:text-2xl font-extrabold tracking-tight block mt-1 ${r.ebitda >= 0 ? "text-green-800" : "text-red-800"}`}>{brl(r.ebitda)}</strong>
              <span className={`text-[11px] block mt-0.5 ${r.ebitda >= 0 ? "text-green-600" : "text-red-600"}`}>
                {pct(r.ebitdaPct)} do fat.{r.financeiras > 0 ? ` · sem ${brl(r.financeiras)} de juros/empréstimos` : ""}
              </span>
            </div>
            <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 shadow-xs" aria-label="CMO + CMV real">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-700 block">CMO + CMV (prime cost)</span>
              <strong className="text-xl sm:text-2xl font-extrabold tracking-tight text-purple-800 block mt-1">{brl(r.primeCost)}</strong>
              <span className="text-[11px] text-purple-600 block mt-0.5">
                {pct(r.primeCostPct)} do fat. · meta {pct(r.cmoMeta + r.cmvMeta)}
              </span>
            </div>
          </div>
        </>
      )}

      <div className="rounded-2xl border border-[#e5eaf1] bg-white shadow-xs">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-extrabold text-[#152238]">
            <Layers className="h-4 w-4 text-[#3c63da]" /> CMO e CMV por categoria
          </span>
          <ChevronDown className={`h-4 w-4 text-[#69778c] transition-transform ${aberto ? "rotate-180" : ""}`} />
        </button>
        {aberto && (
          <div className="border-t border-[#e5eaf1] px-4 py-3 space-y-3" aria-label="CMO e CMV por categoria">
            <p className="text-[11px] text-[#69778c]">
              De onde vem cada valor. Transporte de pessoas (vale-transporte, motoboy, entregador, passagem) conta como CMO; frete e
              transporte de mercadoria e insumos contam como CMV. Se alguma categoria estiver no grupo errado, troque no Plano de Contas
              {onAbrirPlano ? "" : " (menu Configurações)"} ou na própria despesa.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {GRUPOS.map((g) => (
                <div key={g.id} className="rounded-xl border border-[#eef2f7] p-3" aria-label={`Composição ${g.titulo}`}>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className={`text-xs font-extrabold ${g.cor}`}>{g.titulo}</span>
                    <span className="text-xs font-mono font-bold text-[#152238]">
                      {brl(composicao.totais[g.id])}
                      {fat > 0 && <span className="ml-1 font-sans font-normal text-[#8ea1be]">{pct((composicao.totais[g.id] / fat) * 100)}</span>}
                    </span>
                  </div>
                  <Linhas linhas={composicao.linhas[g.id]} fat={fat} totalGrupo={composicao.totais[g.id]} barra={g.barra} />
                </div>
              ))}
            </div>
            {composicao.semRegra.qtd > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                <span>
                  {composicao.semRegra.qtd} despesa(s), somando {brl(composicao.semRegra.total)}, ficaram em “despesa operacional” porque a
                  categoria e a descrição não indicam CMO, CMV ou imposto. Confira se alguma é mão de obra ou mercadoria.
                </span>
                {onAbrirPlano && (
                  <button type="button" onClick={onAbrirPlano} className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-bold text-amber-800 hover:bg-amber-100">
                    Abrir Plano de Contas
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
