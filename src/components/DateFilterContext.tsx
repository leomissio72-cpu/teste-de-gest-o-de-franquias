import React, { createContext, useContext, useEffect, useState } from "react";
import { AVAILABLE_DAYS, AVAILABLE_MONTHS, AVAILABLE_YEARS, CURRENT_MONTH, CURRENT_YEAR, DateFilterSelection } from "./DateMultiFilter";

/** Seleção com todos os anos, meses e dias (nada filtrado). */
export const selecaoTudo = (): DateFilterSelection => ({ years: [...AVAILABLE_YEARS], months: AVAILABLE_MONTHS.map((m) => m.value), days: [...AVAILABLE_DAYS] });

const STORAGE_KEY = "filtro_datas_global_v1";

const padrao = (): DateFilterSelection => ({ years: [CURRENT_YEAR], months: [CURRENT_MONTH], days: [...AVAILABLE_DAYS] });

function lerSalvo(): DateFilterSelection {
  try {
    // O período escolhido fica lembrado neste navegador (antes voltava para o mês atual a cada entrada).
    const raw = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s?.years) && s.years.length && Array.isArray(s?.months) && s.months.length && Array.isArray(s?.days) && s.days.length) return s;
    }
  } catch {}
  return padrao();
}

type Ctx = [DateFilterSelection, (s: DateFilterSelection) => void];
const DateFilterContext = createContext<Ctx | null>(null);

/** Um único período (anos, meses e dias) compartilhado por todas as telas. */
export const DateFilterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [selection, setSelection] = useState<DateFilterSelection>(lerSalvo);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(selection)); } catch {}
  }, [selection]);
  return <DateFilterContext.Provider value={[selection, setSelection]}>{children}</DateFilterContext.Provider>;
};

export function useGlobalDateFilter(): Ctx {
  const ctx = useContext(DateFilterContext);
  const local = useState<DateFilterSelection>(padrao);
  return ctx || local;
}

/** A data (AAAA-MM-DD) está dentro do período escolhido? */
export function dataNoPeriodo(data: string | undefined, s: DateFilterSelection): boolean {
  const m = String(data || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return false;
  if (s.inicio || s.fim) return (!s.inicio || m[0] >= s.inicio) && (!s.fim || m[0] <= s.fim);
  // Todos os anos marcados vale para qualquer ano (inclusive contas de anos seguintes, como recorrências).
  return (s.years.length >= AVAILABLE_YEARS.length || s.years.includes(Number(m[1]))) && s.months.includes(Number(m[2])) && s.days.includes(Number(m[3]));
}

const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/** Texto curto do período, para relatórios e impressões. */
export function descreverPeriodo(s: DateFilterSelection): string {
  if (s.inicio || s.fim) {
    const br = (d?: string) => (d ? d.split("-").reverse().join("/") : "…");
    return `de ${br(s.inicio)} até ${br(s.fim)}`;
  }
  const anos = s.years.length >= 5 ? "todos os anos" : [...s.years].sort().join(", ");
  const meses = s.months.length === 12 ? "todos os meses" : [...s.months].sort((a, b) => a - b).map((m) => MESES_CURTOS[m - 1]).join(", ");
  const dias = s.days.length === 31 ? "todos os dias" : `dias ${[...s.days].sort((a, b) => a - b).join(", ")}`;
  return `${anos} · ${meses} · ${dias}`;
}
