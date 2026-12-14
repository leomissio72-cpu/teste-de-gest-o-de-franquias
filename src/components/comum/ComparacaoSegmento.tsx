import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Gauge, Pencil } from "lucide-react";
import type { Business, CloudState, FranchiseUnit, ManualEntry } from "../../types";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { infoSegmento } from "../../utils/segmentosNegocio";
import { NOME_INDICADOR, REFERENCIA_PADRAO, avaliar, indicadoresDoPeriodo, type Indicador, type Referencia } from "../../utils/benchmark";
import { salvarReferenciaSegmentoAPI } from "../../api";

interface Props {
  lancamentos: ManualEntry[];
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  referencias?: Record<string, Referencia>;
  podeEditar: boolean;
  onState: (s: CloudState) => void;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PERIODOS = {
  "3m": { nome: "Últimos 3 meses", faixa: () => { const f = new Date(); const i = new Date(f.getFullYear(), f.getMonth() - 3, 1); return [iso(i), iso(new Date(f.getFullYear(), f.getMonth(), 0))]; } },
  mes: { nome: "Este mês", faixa: () => { const f = new Date(); return [iso(new Date(f.getFullYear(), f.getMonth(), 1)), iso(f)]; } },
  passado: { nome: "Mês passado", faixa: () => { const f = new Date(); return [iso(new Date(f.getFullYear(), f.getMonth() - 1, 1)), iso(new Date(f.getFullYear(), f.getMonth(), 0))]; } },
  ano: { nome: "Este ano", faixa: () => { const f = new Date(); return [`${f.getFullYear()}-01-01`, iso(f)]; } },
} as const;
const COR = { ok: "bg-emerald-50 text-emerald-800 border-emerald-200", bom: "bg-sky-50 text-sky-800 border-sky-200", atencao: "bg-red-50 text-red-800 border-red-200", sem: "bg-slate-50 text-slate-500 border-slate-200" } as const;
const ROT = { ok: "Dentro da faixa", bom: "Melhor que a faixa", atencao: "Fora da faixa", sem: "Sem faturamento" } as const;

/** Comparação com o segmento: CMV, folha, ocupação, impostos e resultado em % do faturamento × faixa do setor. */
export const ComparacaoSegmento: React.FC<Props> = ({ lancamentos, franchises, businesses, currentTenantId, currentBusinessId, referencias = {}, podeEditar, onState }) => {
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const marcaId = escopo.unidade?.businessId || escopo.marcaId || (businesses.length === 1 ? businesses[0].id : "");
  const segmentoMarca = businesses.find((b) => b.id === marcaId)?.segmento || "restaurante";
  const [segmento, setSegmento] = useState<string>(segmentoMarca);
  const [periodo, setPeriodo] = useState<keyof typeof PERIODOS>("3m");
  const [editando, setEditando] = useState(false);
  const ref: Referencia = { ...REFERENCIA_PADRAO[segmento] || REFERENCIA_PADRAO.restaurante, ...(referencias[segmento] || {}) };
  const [rascunho, setRascunho] = useState<Referencia>(ref);
  const [ini, fim] = PERIODOS[periodo].faixa();
  const r = useMemo(() => indicadoresDoPeriodo(lancamentos.filter((e) => noEscopo(e.tenant, escopo, franchises) && String(e.date) >= ini && String(e.date) <= fim)), [lancamentos, escopo, franchises, ini, fim]);
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const salvar = async () => {
    try { onState(await salvarReferenciaSegmentoAPI(segmento, rascunho)); toast.success("Faixas de referência salvas."); setEditando(false); }
    catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); }
  };
  return (
    <div className="mx-4 mb-6 space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4 md:mx-6" aria-label="Comparação com o segmento">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Gauge className="h-4 w-4 text-[#3c63da]" />Comparação com o segmento — {escopo.rotulo}</h3>
        <div className="flex flex-wrap gap-2">
          <select value={segmento} onChange={(e) => { setSegmento(e.target.value); setEditando(false); }} aria-label="Segmento de comparação" className="rounded-lg border border-[#e5eaf1] px-2 py-1 text-xs">{Object.keys(REFERENCIA_PADRAO).map((s) => <option key={s} value={s}>{infoSegmento(s)?.rotulo || s}</option>)}</select>
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value as any)} aria-label="Período da comparação" className="rounded-lg border border-[#e5eaf1] px-2 py-1 text-xs">{Object.entries(PERIODOS).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}</select>
          {podeEditar && <button type="button" onClick={() => { setRascunho(ref); setEditando(!editando); }} className="inline-flex items-center gap-1 rounded-lg border border-[#dce4f0] px-2 py-1 text-xs font-bold"><Pencil className="h-3 w-3" />Ajustar faixas</button>}
        </div>
      </div>
      <p className="text-[11px] text-[#69778c]">Faturamento no período: <b>{brl(r.faturamento)}</b> ({ini.split("-").reverse().join("/")} a {fim.split("-").reverse().join("/")}). Cada linha em % do faturamento, pelo realizado (lançamentos e extrato conciliado). As faixas são referências de mercado do segmento{referencias[segmento] ? " ajustadas pela matriz" : ""}.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(NOME_INDICADOR) as Indicador[]).map((k) => {
          const a = avaliar(k, r.pct[k], ref[k]);
          return (
            <div key={k} className={`rounded-xl border p-3 ${COR[a]}`}>
              <span className="block text-[10px] font-extrabold uppercase">{NOME_INDICADOR[k]}</span>
              <b className="block text-xl">{r.pct[k] == null ? "—" : `${String(r.pct[k]).replace(".", ",")}%`}</b>
              <span className="text-[11px]">Faixa do setor: {ref[k].min}% a {ref[k].max}% · {ROT[a]}</span>
              <span className="block text-[10px] opacity-75">{brl(r.valores[k])}</span>
              {editando && (
                <div className="mt-1 flex items-center gap-1 text-[11px] text-[#152238]">
                  <input type="number" step="0.5" value={rascunho[k].min} onChange={(e) => setRascunho({ ...rascunho, [k]: { ...rascunho[k], min: Number(e.target.value) } })} aria-label={`Mínimo ${NOME_INDICADOR[k]}`} className="w-16 rounded border px-1" />a
                  <input type="number" step="0.5" value={rascunho[k].max} onChange={(e) => setRascunho({ ...rascunho, [k]: { ...rascunho[k], max: Number(e.target.value) } })} aria-label={`Máximo ${NOME_INDICADOR[k]}`} className="w-16 rounded border px-1" />%
                </div>
              )}
            </div>
          );
        })}
      </div>
      {editando && <div className="flex gap-2"><button type="button" onClick={() => void salvar()} className="rounded-lg bg-[#3c63da] px-3 py-1.5 text-xs font-bold text-white">Salvar faixas de {segmento}</button><button type="button" onClick={() => setRascunho(REFERENCIA_PADRAO[segmento])} className="rounded-lg border px-3 py-1.5 text-xs font-bold">Voltar ao padrão</button></div>}
    </div>
  );
};
