import React, { useState } from "react";
import { RestauranteParams, RestauranteMetrics, DreCalculation } from "../../types";
import { UtensilsCrossed, TrendingUp, Save, Info } from "lucide-react";
import toast from "react-hot-toast";
import { ComposicaoCustos, calcRestauranteMetrics } from "../../utils/calculations";
import { ComposicaoCustosCard } from "../comum/ComposicaoCustosCard";

interface RestauranteMetricasScreenProps {
  dreCalc?: DreCalculation | null;
  /** CMO/CMV reais do período. Sem ela, mostra a estimativa pela meta (como antes). */
  composicao?: ComposicaoCustos;
  params: RestauranteParams;
  tenantId: string;
  scopeTitle?: string;
  periodSummary?: string;
  onSaveParams: (tenantId: string, params: RestauranteParams) => Promise<void>;
}

function fmt(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function fmtPct(v: number) {
  return v.toFixed(1).replace(".", ",") + "%";
}

function calcMetrics(dreCalc: DreCalculation, params: RestauranteParams, composicao?: ComposicaoCustos): RestauranteMetrics {
  // Com a composição, CMO/CMV/EBITDA são os valores lançados; sem ela, a estimativa pela meta.
  return calcRestauranteMetrics(dreCalc, params, composicao);
}

function KpiCard({
  label,
  value,
  sub,
  color,
  alert,
}: {
  label: string;
  value: string;
  sub?: string;
  color: string;
  alert?: boolean;
}) {
  return (
    <div className={`rounded-2xl border px-4 py-3.5 ${alert ? "border-red-200 bg-red-50" : "border-[#e5eaf1] bg-white"}`}>
      <p className="text-xs font-semibold text-[#526078]">{label}</p>
      <p className={`mt-0.5 text-xl font-extrabold ${color}`}>{value}</p>
      {sub && <p className="text-xs text-[#8ea1be]">{sub}</p>}
    </div>
  );
}

export const RestauranteMetricasScreen: React.FC<RestauranteMetricasScreenProps> = ({
  dreCalc,
  composicao,
  params,
  tenantId,
  scopeTitle,
  periodSummary,
  onSaveParams,
}) => {
  const [local, setLocal] = useState<RestauranteParams>({ ...params });
  const [saving, setSaving] = useState(false);

  // Mostra métricas sempre que tiver dreCalc (mesmo fat=0, mostra percentuais)
  const hasFat = dreCalc && dreCalc.fatBruta > 0;
  const metrics = dreCalc ? calcMetrics(dreCalc, local, composicao) : null;
  const real = Boolean(composicao);
  const subMeta = (pctReal: number, meta: number) =>
    real ? `${fmtPct(pctReal)} do fat. · meta ${fmtPct(meta)}` : `Meta: ${fmtPct(meta)}`;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveParams(tenantId, local);
      toast.success("Parâmetros salvos.");
    } finally {
      setSaving(false);
    }
  };

  const barWidth = (v: number, max: number) => `${Math.min(100, Math.max(0, (v / max) * 100)).toFixed(1)}%`;

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Header */}
      <div className="rounded-2xl border border-[#e5eaf1] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
            <UtensilsCrossed className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[#152238]">CMO · CMV · EBITDA</h2>
            <p className="text-xs text-[#8ea1be]">
              {scopeTitle ? `${scopeTitle}` : "Todos os negócios"}
              {periodSummary ? ` · ${periodSummary}` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* Parâmetros */}
      <div className="rounded-2xl border border-[#e5eaf1] bg-white p-4 shadow-xs">
        <p className="mb-3 text-sm font-bold text-[#152238]">Metas (%&nbsp;do faturamento bruto)</p>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: "CMO — Custo Mão de Obra (%)", key: "cmoMeta" },
            { label: "CMV — Custo Mercadoria (%)", key: "cmvMeta" },
          ].map(({ label, key }) => (
            <div key={key} className="col-span-1">
              <label className="mb-1 block text-xs font-semibold text-[#526078]">{label}</label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={(local as any)[key]}
                onChange={(e) => setLocal((l) => ({ ...l, [key]: parseFloat(e.target.value) || 0 }))}
                className="w-full rounded-xl border border-[#e5eaf1] bg-[#f8faff] px-3 py-2 text-sm outline-none focus:border-[#3c63da] focus:ring-2 focus:ring-[#3c63da]/20"
              />
            </div>
          ))}
          <div className="col-span-2 flex items-end">
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2d50c4] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Salvando…" : "Salvar metas"}
            </button>
          </div>
        </div>
      </div>

      {!hasFat && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          <Info className="h-4 w-4 shrink-0" />
          Nenhum faturamento encontrado para o filtro selecionado. Lance entradas no período ou ajuste os filtros de unidade/data.
        </div>
      )}

      {metrics && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard
              label="Faturamento Bruto"
              value={fmt(metrics.faturamento)}
              color="text-[#152238]"
            />
            <KpiCard
              label="CMO — Mão de Obra"
              value={fmt(metrics.cmo)}
              sub={subMeta(metrics.cmoPct, local.cmoMeta)}
              color="text-orange-600"
              alert={real ? metrics.faturamento > 0 && metrics.cmoPct > local.cmoMeta : metrics.cmo > metrics.faturamento * 0.45}
            />
            <KpiCard
              label="CMV — Mercadoria"
              value={fmt(metrics.cmv)}
              sub={subMeta(metrics.cmvPct, local.cmvMeta)}
              color="text-blue-600"
              alert={real ? metrics.faturamento > 0 && metrics.cmvPct > local.cmvMeta : metrics.cmv > metrics.faturamento * 0.40}
            />
            <KpiCard
              label="EBITDA"
              value={fmt(metrics.ebitda)}
              sub={fmtPct(metrics.ebitdaPct) + " do fat."}
              color={metrics.ebitda >= 0 ? "text-green-600" : "text-red-600"}
              alert={metrics.ebitda < 0}
            />
          </div>

          {/* Gráfico de barras horizontal simplificado */}
          <div className="rounded-2xl border border-[#e5eaf1] bg-white p-4 shadow-xs">
            <p className="mb-4 text-sm font-bold text-[#152238]">
              Composição do Faturamento{real ? " (valores reais do período)" : " (estimativa pela meta)"}
            </p>
            {[
              {
                label: "CMO (Mão de Obra)",
                value: metrics.cmo,
                pct: metrics.cmoPct,
                bar: "bg-orange-400",
              },
              {
                label: "CMV (Mercadoria)",
                value: metrics.cmv,
                pct: metrics.cmvPct,
                bar: "bg-blue-400",
              },
              {
                label: "EBITDA",
                value: metrics.ebitda,
                pct: metrics.ebitdaPct,
                bar: metrics.ebitda >= 0 ? "bg-green-400" : "bg-red-400",
              },
              {
                label: "Lucro Líquido",
                value: metrics.lucroLiquido,
                pct: metrics.margemLiquida,
                bar: metrics.lucroLiquido >= 0 ? "bg-emerald-500" : "bg-red-500",
              },
            ].map(({ label, value, pct, bar }) => (
              <div key={label} className="mb-3">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#526078]">{label}</span>
                  <span className="font-bold text-[#152238]">
                    {fmt(value)}{" "}
                    <span className="text-[#8ea1be]">({fmtPct(Math.abs(pct))})</span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f0f4f8]">
                  <div
                    className={`h-full rounded-full ${bar} transition-all`}
                    style={{ width: barWidth(Math.abs(value), metrics.faturamento) }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Resumo EBITDA */}
          <div className={`rounded-2xl border px-4 py-3 text-sm ${metrics.ebitda >= 0 ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
            <div className="flex items-center gap-2">
              <TrendingUp className={`h-5 w-5 ${metrics.ebitda >= 0 ? "text-green-600" : "text-red-600"}`} />
              <p className={`font-extrabold ${metrics.ebitda >= 0 ? "text-green-700" : "text-red-700"}`}>
                EBITDA: {fmt(metrics.ebitda)} ({fmtPct(metrics.ebitdaPct)} do faturamento)
              </p>
            </div>
            <p className="mt-1 text-xs text-[#526078]">
              Lucro Líquido: {fmt(metrics.lucroLiquido)} · Margem: {fmtPct(metrics.margemLiquida)}
            </p>
          </div>

          {/* De quais categorias vêm o CMO e o CMV */}
          {composicao && dreCalc && (
            <ComposicaoCustosCard composicao={composicao} dre={dreCalc} params={local} comCartoes={false} />
          )}
        </>
      )}
    </div>
  );
};
