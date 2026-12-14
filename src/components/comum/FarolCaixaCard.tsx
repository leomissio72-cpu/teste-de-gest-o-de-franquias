import React from "react";
import { Siren } from "lucide-react";
import { FAROL_INFO, nomeMotivoFarol, type NivelFarol, farolDoMes } from "../../utils/vendas";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const NIVEIS: NivelFarol[] = ["verde", "amarelo", "vermelho", "critico"];
const LUZ: Record<NivelFarol, { acesa: string; apagada: string; caixa: string; texto: string }> = {
  verde: { acesa: "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,.8)]", apagada: "bg-emerald-100", caixa: "border-emerald-200 bg-emerald-50", texto: "text-emerald-800" },
  amarelo: { acesa: "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,.9)]", apagada: "bg-amber-100", caixa: "border-amber-200 bg-amber-50", texto: "text-amber-900" },
  vermelho: { acesa: "bg-red-500 shadow-[0_0_12px_rgba(239,68,68,.8)]", apagada: "bg-red-100", caixa: "border-red-200 bg-red-50", texto: "text-red-800" },
  critico: { acesa: "bg-purple-700 shadow-[0_0_12px_rgba(126,34,206,.8)]", apagada: "bg-purple-100", caixa: "border-purple-300 bg-purple-50", texto: "text-purple-900" },
};

/** Posição do valor na régua (0–100 %): faixas verde 0–100, amarelo 100–200, vermelho 200–500, crítico 500+. */
function posicao(total: number, f: { amarelo: number; vermelho: number; critico: number }): number {
  if (total < f.amarelo) return (total / f.amarelo) * 20;
  if (total < f.vermelho) return 20 + ((total - f.amarelo) / (f.vermelho - f.amarelo)) * 20;
  if (total < f.critico) return 40 + ((total - f.vermelho) / (f.critico - f.vermelho)) * 35;
  return 75 + Math.min(1, (total - f.critico) / f.critico) * 25;
}

/** Farol do mês: quanto deixou de entrar no caixa (justificado + falta sem justificativa), em escala qualitativa. */
export const FarolCaixaCard: React.FC<{ farol: ReturnType<typeof farolDoMes>; titulo: string; nomeUnidade?: (id: string) => string; observacao?: string }> = ({ farol, titulo, nomeUnidade, observacao }) => {
  const luz = LUZ[farol.nivel];
  const info = FAROL_INFO[farol.nivel];
  const motivos = Object.entries(farol.porMotivo).sort((a, b) => b[1] - a[1]);
  const [ano, mes] = farol.mes.split("-");
  return (
    <div className={`space-y-3 rounded-2xl border p-4 ${luz.caixa}`} aria-label="Farol do caixa">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Siren className="h-4 w-4" />Farol do caixa — {titulo} · {mes}/{ano}</h3>
          <p className="text-[11px] text-[#4b5e7a]">O que deixou de entrar no caixa no mês: valores justificados (cortesia, cancelamento, erro de troco…) + falta na gaveta sem justificativa.</p>
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-[#152238] px-2 py-1.5" role="img" aria-label={`Farol ${info.nome}`}>
          {NIVEIS.map((n) => <span key={n} className={`h-4 w-4 rounded-full ${n === farol.nivel ? LUZ[n].acesa : "bg-white/15"}`} title={FAROL_INFO[n].nome} />)}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className={`text-[10px] font-extrabold uppercase tracking-wide ${luz.texto}`}>{info.nome}</span>
          <b className={`block text-2xl ${luz.texto}`} aria-label="Total que não entrou no mês">{brl(farol.total)}</b>
          <span className="text-[11px] text-[#4b5e7a]">{info.descricao}</span>
        </div>
        <div className="text-right text-[11px] text-[#4b5e7a]">
          {farol.semJustificativa > 0 && <p className="font-bold text-red-700">Sem justificativa: {brl(farol.semJustificativa)}</p>}
          <p>Justificado: {brl(farol.justificado)}</p>
          {farol.faltaParaProximo != null && farol.faltaParaProximo > 0 && <p>Faltam {brl(farol.faltaParaProximo)} para o próximo nível</p>}
        </div>
      </div>
      <div aria-label="Escala do farol">
        <div className="relative h-2.5 w-full overflow-hidden rounded-full">
          <div className="absolute inset-y-0 left-0 w-[20%] bg-emerald-400" />
          <div className="absolute inset-y-0 left-[20%] w-[20%] bg-amber-300" />
          <div className="absolute inset-y-0 left-[40%] w-[35%] bg-red-400" />
          <div className="absolute inset-y-0 left-[75%] w-[25%] bg-purple-600" />
        </div>
        <div className="relative h-3">
          <span className="absolute -top-1 h-3 w-0.5 -translate-x-1/2 bg-[#152238]" style={{ left: `${Math.max(0.5, Math.min(99.5, posicao(farol.total, farol.faixas)))}%` }} />
        </div>
        <div className="flex justify-between text-[10px] text-[#69778c]">
          <span>R$ 0 · Normal</span><span>{brl(farol.faixas.amarelo)} · Atenção</span><span>{brl(farol.faixas.vermelho)} · Alerta</span><span>{brl(farol.faixas.critico)} · Crítico</span>
        </div>
      </div>
      {motivos.length > 0 && (
        <ul className="grid gap-1 text-[11px] sm:grid-cols-2" aria-label="Motivos do mês">
          {motivos.map(([k, v]) => <li key={k} className="flex justify-between rounded-lg bg-white/70 px-2 py-1"><span>{nomeMotivoFarol(k)}</span><b>{brl(v)}</b></li>)}
        </ul>
      )}
      {farol.dias.length > 0 && (
        <details className="text-[11px] text-[#4b5e7a]">
          <summary className="cursor-pointer font-bold">Dias com valor que não entrou ({farol.dias.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {farol.dias.slice(0, 31).map((d, i) => <li key={i}>{d.data.split("-").reverse().join("/")}{d.turno ? ` · ${d.turno}` : ""}{nomeUnidade ? ` · ${nomeUnidade(d.tenantId)}` : ""}: <b>{brl(d.total)}</b>{d.semJustificativa > 0 ? <span className="text-red-700"> ({brl(d.semJustificativa)} sem justificativa)</span> : null}</li>)}
          </ul>
        </details>
      )}
      {observacao && <p className="text-[10px] text-[#69778c]">{observacao}</p>}
    </div>
  );
};
