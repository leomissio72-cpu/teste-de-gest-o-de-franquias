/** Períodos do filtro de Contas a Pagar (lista, PDF, Excel e impressão usam o mesmo). Datas em AAAA-MM-DD. */
export type PeriodoContas = "all" | "hoje" | "ontem" | "amanha" | "semana" | "dia" | "mes_atual" | "proximo_mes" | "proximos_7" | "proximos_30" | "proximos_60" | "custom";

export const OPCOES_PERIODO: Array<{ valor: PeriodoContas; rotulo: string }> = [
  { valor: "all", rotulo: "Todos os períodos" },
  { valor: "hoje", rotulo: "Hoje" },
  { valor: "ontem", rotulo: "Ontem" },
  { valor: "amanha", rotulo: "Amanhã" },
  { valor: "semana", rotulo: "Esta semana" },
  { valor: "dia", rotulo: "Dia específico…" },
  { valor: "proximos_7", rotulo: "Próximos 7 dias" },
  { valor: "mes_atual", rotulo: "Mês atual" },
  { valor: "proximo_mes", rotulo: "Próximo mês" },
  { valor: "proximos_30", rotulo: "Próximos 30 dias" },
  { valor: "proximos_60", rotulo: "Próximos 60 dias" },
  { valor: "custom", rotulo: "De … até …" },
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const somar = (d: Date, dias: number) => { const n = new Date(d); n.setDate(n.getDate() + dias); return n; };

export function intervaloPeriodo(periodo: string, hoje: Date, extra: { dia?: string; de?: string; ate?: string } = {}): { inicio?: string; fim?: string } {
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  switch (periodo) {
    case "hoje": return { inicio: iso(h), fim: iso(h) };
    case "ontem": { const d = iso(somar(h, -1)); return { inicio: d, fim: d }; }
    case "amanha": { const d = iso(somar(h, 1)); return { inicio: d, fim: d }; }
    case "semana": { const seg = somar(h, -((h.getDay() + 6) % 7)); return { inicio: iso(seg), fim: iso(somar(seg, 6)) }; }
    case "dia": return extra.dia ? { inicio: extra.dia, fim: extra.dia } : {};
    case "proximos_7": return { inicio: iso(h), fim: iso(somar(h, 7)) };
    case "proximos_30": return { inicio: iso(h), fim: iso(somar(h, 30)) };
    case "proximos_60": return { inicio: iso(h), fim: iso(somar(h, 60)) };
    case "mes_atual": return { inicio: iso(new Date(h.getFullYear(), h.getMonth(), 1)), fim: iso(new Date(h.getFullYear(), h.getMonth() + 1, 0)) };
    case "proximo_mes": return { inicio: iso(new Date(h.getFullYear(), h.getMonth() + 1, 1)), fim: iso(new Date(h.getFullYear(), h.getMonth() + 2, 0)) };
    case "custom": return { inicio: extra.de || undefined, fim: extra.ate || undefined };
    default: return {};
  }
}

export function dentroDoPeriodo(dataIso: string, intervalo: { inicio?: string; fim?: string }): boolean {
  const d = String(dataIso || "").slice(0, 10);
  if (intervalo.inicio && d < intervalo.inicio) return false;
  if (intervalo.fim && d > intervalo.fim) return false;
  return true;
}

const br = (d?: string) => (d ? d.split("-").reverse().join("/") : "…");
export function rotuloPeriodo(periodo: string, hoje: Date, extra: { dia?: string; de?: string; ate?: string } = {}): string {
  if (periodo === "all") return "Todos os períodos";
  const { inicio, fim } = intervaloPeriodo(periodo, hoje, extra);
  const nome = OPCOES_PERIODO.find((o) => o.valor === periodo)?.rotulo.replace("…", "").trim() || periodo;
  if (!inicio && !fim) return nome;
  const faixa = inicio === fim ? br(inicio) : `${br(inicio)} a ${br(fim)}`;
  return periodo === "dia" || periodo === "custom" ? faixa : `${nome} (${faixa})`;
}
