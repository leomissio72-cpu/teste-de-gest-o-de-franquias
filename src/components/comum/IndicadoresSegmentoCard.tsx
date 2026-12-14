import React, { useMemo, useState } from "react";
import { Lightbulb, Shirt, UtensilsCrossed, Store, ShoppingBag, Briefcase, Dumbbell, Scissors, GraduationCap, Stethoscope, Building2, type LucideIcon } from "lucide-react";
import type { Business, FranchiseUnit, ManualEntry } from "../../types";
import type { VendaDiaria } from "../../utils/vendas";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { COMO_LER_POR_TIPO, COMPARAR_POR_TIPO, gruposPorMarca, indicadoresDoSegmento, type Avaliacao, type ResultadoSegmento, type TipoNegocio } from "../../utils/indicadoresSegmento";
import { infoSegmento } from "../../utils/segmentosNegocio";

interface Props {
  lancamentos: ManualEntry[];
  vendas: VendaDiaria[];
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PERIODOS = {
  "3m": { nome: "Últimos 3 meses", faixa: () => { const f = new Date(); return [iso(new Date(f.getFullYear(), f.getMonth() - 3, 1)), iso(new Date(f.getFullYear(), f.getMonth(), 0))]; } },
  mes: { nome: "Este mês", faixa: () => { const f = new Date(); return [iso(new Date(f.getFullYear(), f.getMonth(), 1)), iso(f)]; } },
  passado: { nome: "Mês passado", faixa: () => { const f = new Date(); return [iso(new Date(f.getFullYear(), f.getMonth() - 1, 1)), iso(new Date(f.getFullYear(), f.getMonth(), 0))]; } },
  ano: { nome: "Este ano", faixa: () => { const f = new Date(); return [`${f.getFullYear()}-01-01`, iso(f)]; } },
} as const;

const COR: Record<Avaliacao, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  bom: "border-sky-200 bg-sky-50 text-sky-900",
  atencao: "border-red-200 bg-red-50 text-red-900",
  sem: "border-slate-200 bg-slate-50 text-slate-500",
};
const ROT: Record<Avaliacao, string> = { ok: "Dentro da faixa", bom: "Melhor que a faixa", atencao: "Fora da faixa", sem: "Sem dados" };
const PRIORIDADE = { alta: "bg-red-100 text-red-800", media: "bg-amber-100 text-amber-800", baixa: "bg-slate-100 text-slate-700" } as const;
const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number | null | undefined) => (v == null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);
const TITULO: Record<TipoNegocio, string> = {
  lavanderia: "Lavanderia", restaurante: "Restaurante", varejo: "Varejo", servicos: "Serviços", academia: "Academia",
  beleza: "Beleza e estética", educacao: "Educação", saude: "Saúde", outro: "Negócio",
};
const ICONE: Record<TipoNegocio, LucideIcon> = {
  lavanderia: Shirt, restaurante: UtensilsCrossed, varejo: ShoppingBag, servicos: Briefcase, academia: Dumbbell,
  beleza: Scissors, educacao: GraduationCap, saude: Stethoscope, outro: Building2,
};

function Bloco({ r, nome, unidades, porUnidade }: { r: ResultadoSegmento; nome: string; unidades: number; porUnidade: Array<{ nome: string; r: ResultadoSegmento }> }) {
  const Icone = ICONE[r.tipo];
  const pe = r.pontoEquilibrio;
  const colunas = COMPARAR_POR_TIPO[r.tipo];
  return (
    <div className="space-y-3 rounded-xl border border-[#e5eaf1] p-3" aria-label={`Indicadores de ${TITULO[r.tipo].toLowerCase()} — ${nome}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]">
          <Icone className="h-4 w-4 text-[#3c63da]" /> {TITULO[r.tipo]} — {nome}
          <span className="text-[11px] font-normal text-[#69778c]">{unidades} unidade(s)</span>
        </h4>
        <span className="text-[11px] text-[#69778c]">Faturamento no período: <b className="text-[#152238]">{brl(r.faturamento)}</b> · despesas {brl(r.despesas)}</span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {r.capacidade && (
          <div className="rounded-xl border border-[#c9d6f5] bg-[#f3f6ff] p-2.5 text-[#1e3a8a]" title={`Faturamento ÷ ${r.capacidade.rotulo.toLowerCase()} ÷ ${r.capacidade.por === "dia" ? "dias" : "meses"} do período`} aria-label={`Indicador ${r.capacidade.indicador}`}>
            <span className="block text-[10px] font-extrabold uppercase leading-tight">{r.capacidade.indicador}</span>
            <b className="block text-lg">{brl(r.capacidade.valor)}</b>
            <span className="block text-[10px] opacity-80">{r.capacidade.quantidade.toLocaleString("pt-BR")} · {r.capacidade.rotulo.toLowerCase()}</span>
            {r.capacidade.nota && <span className="block text-[10px] opacity-80">{r.capacidade.nota}</span>}
          </div>
        )}
        {r.indicadores.map((i) => (
          <div key={i.id} className={`rounded-xl border p-2.5 ${COR[i.avaliacao]}`} title={i.ajuda} aria-label={`Indicador ${i.nome}`}>
            <span className="block text-[10px] font-extrabold uppercase leading-tight">{i.nome}</span>
            <b className="block text-lg">{pct(i.pct)}</b>
            <span className="block text-[10px] opacity-80">{brl(i.valor)}{i.faixa ? ` · faixa ${i.faixa.min}% a ${i.faixa.max}%` : ""}</span>
            <span className="block text-[10px] font-bold">{ROT[i.avaliacao]}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-2 md:grid-cols-3">
        <div className={`rounded-xl border p-2.5 text-[11px] ${pe.folgaPct != null && pe.folgaPct < 0 ? "border-red-200 bg-red-50 text-red-900" : "border-[#e5eaf1] bg-[#f8faff] text-[#334155]"}`} aria-label="Ponto de equilíbrio">
          <span className="block text-[10px] font-extrabold uppercase">Ponto de equilíbrio</span>
          {pe.necessario != null ? (
            <>
              <b className="block text-sm">{brl(pe.necessario)} no período</b>
              <span>
                Custos fixos {brl(pe.fixos)} · variáveis {pct(pe.variaveisPct)} do faturamento.{" "}
                {pe.folgaPct != null && (pe.folgaPct >= 0 ? `Você está ${pct(pe.folgaPct)} acima.` : `Faltam ${pct(-pe.folgaPct)} para empatar.`)}
              </span>
            </>
          ) : (
            <span>Sem faturamento suficiente para calcular.</span>
          )}
        </div>
        <div className="rounded-xl border border-[#e5eaf1] bg-[#f8faff] p-2.5 text-[11px] text-[#334155]" aria-label="Dia da semana">
          <span className="block text-[10px] font-extrabold uppercase">Dia da semana (vendas digitadas)</span>
          {r.diaSemana.melhor && r.diaSemana.pior ? (
            <span>
              Mais forte: <b>{r.diaSemana.melhor.nome}</b> ({brl(r.diaSemana.melhor.media)}/dia) · mais fraco: <b>{r.diaSemana.pior.nome}</b> ({brl(r.diaSemana.pior.media)}/dia)
            </span>
          ) : (
            <span>
              {r.diaSemana.dias > 0
                ? `${r.diaSemana.dias} dia(s) com fechamento no período. Com fechamentos em dias da semana diferentes aparecem o dia mais forte e o mais fraco.`
                : "Lance as vendas do dia (Fechamento de Caixa) para ver os dias mais fortes e mais fracos."}
            </span>
          )}
        </div>
        {r.tipo === "restaurante" ? (
          <div className="rounded-xl border border-[#e5eaf1] bg-[#f8faff] p-2.5 text-[11px] text-[#334155]" aria-label="Delivery e farol do caixa">
            <span className="block text-[10px] font-extrabold uppercase">Delivery e caixa</span>
            <span className="block">Delivery: {r.delivery ? `${brl(r.delivery.total)} (${pct(r.delivery.pct)} das vendas)` : "sem vendas digitadas no período"}</span>
            {r.farol && <span className="block">Farol do caixa ({r.farol.mes.split("-").reverse().join("/")}): <b>{r.farol.nome}</b> · {brl(r.farol.total)} não entraram</span>}
          </div>
        ) : (
          <div className="rounded-xl border border-[#e5eaf1] bg-[#f8faff] p-2.5 text-[11px] text-[#334155]">
            <span className="block text-[10px] font-extrabold uppercase">Como ler</span>
            <span>{COMO_LER_POR_TIPO[r.tipo]}</span>
          </div>
        )}
      </div>

      {porUnidade.length > 1 && colunas.length > 0 && (
        <div className="overflow-x-auto" aria-label={`Comparação entre as unidades — ${nome}`}>
          <table className="w-full min-w-[520px] text-left text-[11px]">
            <thead>
              <tr className="border-b border-[#e5eaf1] text-[10px] uppercase text-[#69778c]">
                <th className="py-1 pr-2">Unidade</th>
                <th className="py-1 pr-2 text-right">Faturamento</th>
                {colunas.map((c) => <th key={c} className="py-1 pr-2 text-right">{r.indicadores.find((i) => i.id === c)?.nome || c}</th>)}
              </tr>
            </thead>
            <tbody>
              {porUnidade.map((u) => (
                <tr key={u.nome} className="border-b border-[#f0f4f8]">
                  <td className="py-1 pr-2 font-semibold text-[#152238]">{u.nome}</td>
                  <td className="py-1 pr-2 text-right font-mono">{brl(u.r.faturamento)}</td>
                  {colunas.map((c) => {
                    const i = u.r.indicadores.find((x) => x.id === c);
                    const cor = i?.avaliacao === "atencao" ? "text-red-700 font-bold" : i?.avaliacao === "bom" ? "text-sky-700" : "text-[#334155]";
                    return <td key={c} className={`py-1 pr-2 text-right ${cor}`}>{pct(i?.pct)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-1.5" aria-label={`Ações sugeridas — ${nome}`}>
        <span className="flex items-center gap-1.5 text-xs font-extrabold text-[#152238]"><Lightbulb className="h-3.5 w-3.5 text-amber-500" /> Ações sugeridas</span>
        {r.acoes.map((a, k) => (
          <div key={k} className="rounded-lg border border-[#eef2f7] bg-white p-2 text-[11px] text-[#334155]">
            <span className={`mr-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${PRIORIDADE[a.prioridade]}`}>{a.prioridade === "media" ? "média" : a.prioridade}</span>
            <b className="text-[#152238]">{a.titulo}.</b> {a.texto}
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Indicadores do tipo de negócio (lavanderia ou restaurante) do que está sendo visto, com ações sugeridas.
 * Rede toda: um bloco por marca. Faixas são referências de mercado (pontos de partida).
 */
export const IndicadoresSegmentoCard: React.FC<Props> = ({ lancamentos, vendas, franchises, businesses, currentTenantId, currentBusinessId }) => {
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const [periodo, setPeriodo] = useState<keyof typeof PERIODOS>("3m");
  const [ini, fim] = PERIODOS[periodo].faixa();
  const mesAtual = iso(new Date()).slice(0, 7);
  const grupos = useMemo(() => {
    const unidades = escopo.unidades.filter((u) => noEscopo(u.id, escopo, franchises));
    return gruposPorMarca(businesses, franchises, unidades).map((g) => {
      const ids = g.unidades.map((u) => u.id);
      // Lançamento gravado com o código da marca (sem unidade) também conta na visão da marca.
      const idsComMarca = escopo.unidade ? ids : [...ids, g.marcaId];
      // Medida de tamanho (máquinas, lugares, m², alunos…) informada em Rede e Unidades.
      const medida = (infoSegmento(g.marca?.segmento) || infoSegmento(g.tipo))?.capacidade;
      const cap = (lista: FranchiseUnit[]) => {
        const quantidade = lista.reduce((t, u) => t + (Number(u.capacidade) || 0), 0);
        return medida && quantidade > 0 ? { quantidade, rotulo: medida.rotulo, indicador: medida.indicador, por: medida.por } : undefined;
      };
      const r = indicadoresDoSegmento(g.tipo, lancamentos, vendas, idsComMarca, ini, fim, mesAtual);
      // “Faturamento por …” só com as unidades que têm o número informado (faturamento delas ÷ a medida delas).
      const comMedida = g.unidades.filter((u) => Number(u.capacidade) > 0);
      if (comMedida.length) {
        const rc = comMedida.length === g.unidades.length
          ? indicadoresDoSegmento(g.tipo, lancamentos, vendas, idsComMarca, ini, fim, mesAtual, cap(g.unidades))
          : indicadoresDoSegmento(g.tipo, lancamentos, vendas, comMedida.map((u) => u.id), ini, fim, mesAtual, cap(comMedida));
        if (rc.capacidade) r.capacidade = { ...rc.capacidade, ...(comMedida.length < g.unidades.length ? { nota: `${comMedida.length} de ${g.unidades.length} unidades com o número informado` } : {}) };
      }
      const porUnidade = g.unidades.length > 1
        ? g.unidades.map((u) => ({ nome: u.name, r: indicadoresDoSegmento(g.tipo, lancamentos, vendas, [u.id], ini, fim, mesAtual, cap([u])) }))
            .filter((u) => u.r.faturamento > 0 || u.r.despesas > 0)
        : [];
      return { ...g, r, porUnidade };
    });
  }, [escopo, franchises, businesses, lancamentos, vendas, ini, fim, mesAtual]);

  if (!grupos.length) return null;
  return (
    <div className="mx-4 mb-6 space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4 md:mx-6" aria-label="Indicadores do tipo de negócio">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Store className="h-4 w-4 text-[#3c63da]" />Indicadores do negócio e ações sugeridas — {escopo.rotulo}</h3>
        <select value={periodo} onChange={(e) => setPeriodo(e.target.value as keyof typeof PERIODOS)} aria-label="Período dos indicadores do negócio" className="rounded-lg border border-[#e5eaf1] px-2 py-1 text-xs">
          {Object.entries(PERIODOS).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}
        </select>
      </div>
      <p className="text-[11px] text-[#69778c]">
        {ini.split("-").reverse().join("/")} a {fim.split("-").reverse().join("/")}. Cada indicador em % do faturamento, pelo realizado. As faixas são
        referências de mercado para começar; passe o mouse em um indicador para ver o que ele mede.
      </p>
      {grupos.map((g) => (
        <React.Fragment key={g.marcaId || g.nome}>
          {g.tipo === "outro" && g.marca?.segmento !== "outro" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              A marca {g.nome} não tem categoria de negócio definida: mostrando indicadores gerais. Escolha a categoria (Lavanderia, Restaurante, Varejo, Academia…) em Configurações › Modelos & Marcas para ver os indicadores do seu tipo de negócio.
            </p>
          )}
          <Bloco r={g.r} nome={g.nome} unidades={g.unidades.length} porUnidade={g.porUnidade} />
        </React.Fragment>
      ))}
    </div>
  );
};
