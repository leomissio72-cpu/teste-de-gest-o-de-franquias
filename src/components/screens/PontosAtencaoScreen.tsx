import React from "react";
import type { BillItem, Business, FranchiseUnit, ManualEntry, PontoAtencao } from "../../types";
import { AlertTriangle, Clock, CheckCircle2, XCircle } from "lucide-react";
import { escopoAtual } from "../../utils/escopo";
import { hojeBR } from "../../utils/comandaDoDia";
import { calcularPontosAtencao } from "../../utils/pontosAtencao";
import type { VendaDiaria } from "../../utils/vendas";

interface Props {
  manualEntries: ManualEntry[];
  /** Fechamentos de caixa: alimentam o farol do caixa (o que não entrou no mês). */
  vendas?: VendaDiaria[];
  bills: BillItem[];
  franchises: FranchiseUnit[];
  businesses: Business[];
  customPoints?: PontoAtencao[];
  currentTenantId: string;
  currentBusinessId: string;
  podeVerPontosDaRede: boolean;
}

export const PontosAtencaoScreen: React.FC<Props> = (props) => {
  const { currentTenantId, currentBusinessId, franchises, businesses } = props;
  const escopo = escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((marca) => marca.id === id)?.name);
  const allPoints = calcularPontosAtencao(props.bills, props.manualEntries, escopo, hojeBR(), props.customPoints, props.podeVerPontosDaRede, props.vendas || []);

  const SEV_COLOR: Record<string, string> = {
    critico: "border-red-200 bg-red-50",
    alto: "border-amber-200 bg-[#fffbeb]",
    medio: "border-yellow-200 bg-yellow-50",
    info: "border-blue-200 bg-[#eff6ff]",
  };
  const SEV_ICON: Record<string, React.ReactNode> = {
    critico: <XCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />,
    alto: <AlertTriangle className="h-5 w-5 text-amber-700 flex-shrink-0 mt-0.5" />,
    medio: <Clock className="h-5 w-5 text-yellow-800 flex-shrink-0 mt-0.5" />,
    info: <CheckCircle2 className="h-5 w-5 text-[#2563eb] flex-shrink-0 mt-0.5" />,
  };
  const SEV_LABEL: Record<string, string> = {
    critico: "Crítico", alto: "Alto", medio: "Médio", info: "Info",
  };
  const SEV_TEXT: Record<string, string> = {
    critico: "text-red-600", alto: "text-amber-700", medio: "text-yellow-800", info: "text-[#2563eb]",
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Gestão Operacional</p>
        <h2 className="text-xl font-extrabold text-[#0f2240]">Pontos de Atenção</h2>
        <p className="text-sm text-[#4b5e7a] mt-1">Contas a pagar, movimentação financeira e farol do caixa · {escopo.rotulo}</p>
      </div>

      {allPoints.length === 0 ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-8 text-center">
          <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto mb-3" />
          <p className="text-sm font-bold text-[#065f46]">Nenhum alerta para este filtro</p>
          <p className="text-xs text-[#4b5e7a] mt-1">Confira a marca ou a unidade selecionada no menu.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {(["critico", "alto", "medio", "info"] as const).map((s) => {
              const count = allPoints.filter((p) => p.severidade === s).length;
              return (
                <div key={s} className={`rounded-xl p-3 border ${SEV_COLOR[s]}`}>
                  <p className={`text-2xl font-black tabular-nums ${SEV_TEXT[s]}`}>{count}</p>
                  <p className="text-xs text-[#4b5e7a] mt-0.5">{SEV_LABEL[s]}</p>
                </div>
              );
            })}
          </div>

          <div className="space-y-3">
            {(["critico", "alto", "medio", "info"] as const).flatMap((s) =>
              allPoints.filter((p) => p.severidade === s).map((p) => (
                <div key={p.id} className={`flex items-start gap-3 rounded-xl border p-4 ${SEV_COLOR[s]}`}>
                  {SEV_ICON[s]}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-sm font-bold text-[#0f2240]">{p.titulo}</p>
                      <div className="flex items-center gap-2">
                        {p.valor && <span className={`text-sm font-bold tabular-nums ${SEV_TEXT[s]}`}>{p.valor}</span>}
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${SEV_COLOR[s]} ${SEV_TEXT[s]}`}>
                          {SEV_LABEL[s]}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-[#334155] mt-1">{p.descricao}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      <div className="bg-white/50 rounded-xl border border-[#e8edf5] p-4">
        <p className="text-xs text-[#4b5e7a]">
          <strong className="text-[#334155]">Atualização:</strong> Os alertas são calculados em tempo real com base nos dados cadastrados.
          Acesse Fluxo de Caixa para ver a projeção financeira completa.
        </p>
      </div>
    </div>
  );
};
