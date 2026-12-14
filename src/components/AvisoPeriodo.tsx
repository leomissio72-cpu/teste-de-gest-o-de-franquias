import React, { useMemo } from "react";
import { CalendarSearch } from "lucide-react";
import type { FranchiseUnit, ManualEntry } from "../types";
import { isEntryInScope } from "../utils/calculations";
import { dataNoPeriodo, descreverPeriodo, useGlobalDateFilter } from "./DateFilterContext";
import { AVAILABLE_DAYS, AVAILABLE_YEARS } from "./DateMultiFilter";

/**
 * O período (padrão: o mês atual) vale para Lançamentos, Analítico e DRE. Quando ele esconde lançamentos
 * desta visão, a tela avisa quantos estão fora e oferece mostrar tudo: nada some sem explicação.
 */
export const AvisoPeriodo: React.FC<{ manualEntries: ManualEntry[]; franchises: FranchiseUnit[]; currentTenantId: string }> = ({ manualEntries, franchises, currentTenantId }) => {
  const [datas, setDatas] = useGlobalDateFilter();
  const { total, noPeriodo, ultimo } = useMemo(() => {
    const daVisao = (manualEntries || []).filter((e) => isEntryInScope(e.tenant, currentTenantId, franchises));
    const dentro = daVisao.filter((e) => dataNoPeriodo(e.date, datas)).length;
    const ultimaData = daVisao.map((e) => String(e.date || "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop();
    return { total: daVisao.length, noPeriodo: dentro, ultimo: ultimaData };
  }, [manualEntries, franchises, currentTenantId, datas]);
  const fora = total - noPeriodo;
  if (!total || fora <= 0) return null;

  const mostrarTudo = () => setDatas({ years: [...AVAILABLE_YEARS], months: Array.from({ length: 12 }, (_, i) => i + 1), days: [...AVAILABLE_DAYS] });
  const irParaUltimo = () => {
    if (!ultimo) return;
    const [a, m] = ultimo.split("-").map(Number);
    setDatas({ years: [a], months: [m], days: [...AVAILABLE_DAYS] });
  };
  const nenhum = noPeriodo === 0;
  const mesUltimo = ultimo ? new Date(`${ultimo}T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : "";

  return (
    <div className={`mb-4 flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${nenhum ? "border-amber-300 bg-amber-50 text-amber-900" : "border-[#dbe5f6] bg-[#f5f8ff] text-[#315bc5]"}`} role="status" id="aviso-periodo">
      <p className="flex items-start gap-2">
        <CalendarSearch className="mt-0.5 h-4 w-4 flex-shrink-0" />
        <span>
          {nenhum
            ? <><b>Nenhum lançamento no período escolhido</b> ({descreverPeriodo(datas)}). Seus <b>{total} lançamento(s)</b> continuam salvos, em outras datas{ultimo ? <> — o mais recente em <b>{ultimo.split("-").reverse().join("/")}</b></> : null}.</>
            : <>Mostrando <b>{noPeriodo} de {total}</b> lançamentos ({descreverPeriodo(datas)}). <b>{fora}</b> estão em outras datas.</>}
        </span>
      </p>
      <div className="flex shrink-0 gap-2">
        {nenhum && ultimo && <button type="button" onClick={irParaUltimo} className="rounded-lg border border-current px-3 py-1.5 font-bold hover:bg-white/60">Ver {mesUltimo}</button>}
        <button type="button" onClick={mostrarTudo} className={`rounded-lg px-3 py-1.5 font-bold text-white ${nenhum ? "bg-amber-600 hover:bg-amber-700" : "bg-[#3c63da] hover:bg-[#2f52c0]"}`}>Mostrar tudo</button>
      </div>
    </div>
  );
};

/**
 * Transparência dos indicadores: quanto das despesas vem de contas a pagar ainda em aberto (com opção de tirar)
 * e quantos lançamentos estão sem unidade (não entram nos gráficos por unidade), com atalho para corrigir.
 */
export const AvisoIndicadores: React.FC<{
  contasAbertas: Array<{ value: number; tenant: string; date: string }>;
  incluirContas: boolean;
  onAlternarContas: (v: boolean) => void;
  semUnidade: number;
  onCorrigir: () => void;
  franchises: FranchiseUnit[];
  currentTenantId: string;
}> = ({ contasAbertas, incluirContas, onAlternarContas, semUnidade, onCorrigir, franchises, currentTenantId }) => {
  const [datas] = useGlobalDateFilter();
  const doEscopo = contasAbertas.filter((c) => isEntryInScope(c.tenant, currentTenantId, franchises) && dataNoPeriodo(c.date, datas));
  const total = doEscopo.reduce((s, c) => s + (Number(c.value) || 0), 0);
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (!doEscopo.length && !semUnidade) return null;
  return (
    <div className="mb-4 space-y-2" id="aviso-indicadores">
      {doEscopo.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#dbe5f6] bg-[#f5f8ff] px-4 py-2.5 text-xs text-[#315bc5] sm:flex-row sm:items-center sm:justify-between" role="status">
          <span>{incluirContas
            ? <>As despesas incluem <b>{doEscopo.length} conta(s) a pagar em aberto</b> ({brl(total)}), pela data de vencimento. Quando forem pagas, continuam contando uma vez só.</>
            : <><b>{doEscopo.length} conta(s) a pagar em aberto</b> ({brl(total)}) não estão entrando nas despesas — só o que já foi pago.</>}</span>
          <button type="button" onClick={() => onAlternarContas(!incluirContas)} className="shrink-0 rounded-lg border border-[#3c63da] px-3 py-1 font-bold text-[#3c63da] hover:bg-white">
            {incluirContas ? "Mostrar só o que já foi pago" : "Incluir contas em aberto"}
          </button>
        </div>
      )}
      {semUnidade > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between" role="status">
          <span><b>{semUnidade} lançamento(s) estão sem unidade</b> (gravados como “Matriz/Rede”). Eles contam no total, mas não nos gráficos por unidade. Defina a unidade de cada um em Lançamentos → Editar.</span>
          <button type="button" onClick={onCorrigir} className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-700">Definir unidade</button>
        </div>
      )}
    </div>
  );
};
