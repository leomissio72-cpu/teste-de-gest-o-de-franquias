import React, { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { estatisticasVendas, type VendaDiaria } from "../../utils/vendas";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => d.split("-").reverse().join("/");
const pct = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${String(v).replace(".", ",")}%`);
const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m: string) => `${NOMES_MES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;

function ultimosMeses(base: string, n: number): string[] {
  const d = new Date(`${base}-15T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => { const x = new Date(d); x.setUTCMonth(d.getUTCMonth() - i); return x.toISOString().slice(0, 7); });
}

const Barra: React.FC<{ rotulo: string; valor: number; max: number; texto: string; destaque?: boolean }> = ({ rotulo, valor, max, texto, destaque }) => (
  <li className="grid grid-cols-[88px_1fr_auto] items-center gap-2 text-[11px]">
    <span className="truncate text-[#4b5e7a]">{rotulo}</span>
    <span className="h-2 overflow-hidden rounded-full bg-[#eef2f8]"><span className={`block h-full rounded-full ${destaque ? "bg-[#3c63da]" : "bg-[#9db3ec]"}`} style={{ width: `${max > 0 ? Math.max(2, (valor / max) * 100) : 0}%` }} /></span>
    <b className="text-right text-[#152238]">{texto}</b>
  </li>
);

/** Estatísticas das vendas digitadas no mês: média, mediana, melhor e pior dia, dia da semana, formas de pagamento, delivery e caixa. */
export const EstatisticasVendasCard: React.FC<{ vendas: VendaDiaria[]; tenantIds?: string[]; titulo: string; mesInicial: string }> = ({ vendas, tenantIds, titulo, mesInicial }) => {
  const [mes, setMes] = useState(mesInicial);
  const opcoes = useMemo(() => { const hoje = new Date().toISOString().slice(0, 7); const base = mesInicial > hoje ? mesInicial : hoje; return ultimosMeses(base, 13); }, [mesInicial]);
  const e = useMemo(() => estatisticasVendas(vendas, mes, tenantIds), [vendas, mes, tenantIds?.join(",")]);
  const maxSemana = Math.max(0, ...e.porDiaSemana.map((d) => d.media));
  const melhorSemana = e.porDiaSemana.reduce((a, b) => (b.media > a.media ? b : a), e.porDiaSemana[0]);
  return (
    <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Estatísticas das vendas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><BarChart3 className="h-4 w-4 text-[#3c63da]" />Estatísticas das vendas — {titulo}</h3>
        <select value={mes} onChange={(ev) => setMes(ev.target.value)} aria-label="Mês das estatísticas" className="rounded-lg border border-[#e5eaf1] px-2 py-1 text-xs">
          {opcoes.map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
        </select>
      </div>
      {!e.dias ? <p className="text-xs text-[#8ea1be]">Nenhuma venda lançada em {nomeMes(mes)}.</p> : <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Total do mês</span><b className="text-base text-[#152238]">{brl(e.total)}</b><span className={`block text-[10px] font-bold ${e.mesAnterior.variacaoPct == null ? "text-[#8ea1be]" : e.mesAnterior.variacaoPct >= 0 ? "text-emerald-700" : "text-red-700"}`}>{e.mesAnterior.variacaoPct == null ? "sem mês anterior para comparar" : `${pct(e.mesAnterior.variacaoPct)} × ${nomeMes(e.mesAnterior.mes).split(" ")[0]} (até dia ${e.mesAnterior.ateDia})`}</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Média por dia</span><b className="text-base text-[#152238]">{brl(e.media)}</b><span className="block text-[10px] text-[#69778c]">mediana {brl(e.mediana)}</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Melhor dia</span><b className="text-base text-emerald-700">{e.melhor ? brl(e.melhor.total) : "—"}</b><span className="block text-[10px] text-[#69778c]">{e.melhor ? br(e.melhor.data) : ""}</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Pior dia</span><b className="text-base text-red-700">{e.pior ? brl(e.pior.total) : "—"}</b><span className="block text-[10px] text-[#69778c]">{e.pior ? br(e.pior.data) : ""}</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Dias com venda</span><b className="text-base text-[#152238]">{e.dias}</b><span className="block text-[10px] text-[#69778c]">{e.diasSemVenda ? `${e.diasSemVenda} sem venda` : "nenhum dia sem venda"}</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Variação entre os dias</span><b className="text-base text-[#152238]">{e.variacaoPct == null ? "—" : `${String(e.variacaoPct).replace(".", ",")}%`}</b><span className="block text-[10px] text-[#69778c]">{e.variacaoPct == null ? "precisa de 2 dias" : e.variacaoPct > 40 ? "dias muito diferentes entre si" : e.variacaoPct > 20 ? "variação moderada" : "vendas estáveis"}</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Delivery</span><b className="text-base text-[#152238]">{brl(e.delivery.total)}</b><span className="block text-[10px] text-[#69778c]">{String(e.delivery.pct).replace(".", ",")}% das vendas</span></div>
          <div className="rounded-xl bg-[#f8fafd] p-2.5"><span className="block text-[10px] font-bold uppercase text-[#69778c]">Dia da semana mais forte</span><b className="text-base text-[#152238]">{melhorSemana?.media ? melhorSemana.nome : "—"}</b><span className="block text-[10px] text-[#69778c]">{melhorSemana?.media ? `média ${brl(melhorSemana.media)}` : ""}</span></div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]">Média por dia da semana</span>
            <ul className="space-y-1">{e.porDiaSemana.filter((d) => d.dias > 0).map((d) => <Barra key={d.dia} rotulo={`${d.nome} (${d.dias})`} valor={d.media} max={maxSemana} texto={brl(d.media)} destaque={d.dia === melhorSemana?.dia} />)}</ul>
          </div>
          <div>
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wide text-[#69778c]">Formas de pagamento (% das vendas)</span>
            <ul className="space-y-1">{e.porForma.map((f) => <Barra key={f.id} rotulo={f.nome} valor={f.total} max={e.porForma[0]?.total || 0} texto={`${String(f.pct).replace(".", ",")}% · ${brl(f.total)}`} />)}</ul>
            {e.delivery.porPlataforma.length > 0 && <p className="mt-1 text-[10px] text-[#69778c]">Delivery: {e.delivery.porPlataforma.map((p) => `${p.nome} ${brl(p.total)}`).join(" · ")}</p>}
          </div>
        </div>
        {e.caixa.fechamentos > 0 && (
          <div className="grid gap-2 rounded-xl bg-[#f8fafd] p-3 text-[11px] text-[#4b5e7a] sm:grid-cols-2" aria-label="Estatísticas do caixa">
            <p><b className="text-[#152238]">Caixa:</b> {e.caixa.fechamentos} fechamento(s) · {e.caixa.quebras} quebra(s) ({brl(e.caixa.totalQuebras)}) · {e.caixa.sobras} sobra(s) ({brl(e.caixa.totalSobras)}) · não entrou {brl(e.caixa.naoEntrou)}</p>
            <p><b className="text-[#152238]">Retiradas:</b> {e.caixa.totalRetiradas ? `${brl(e.caixa.totalRetiradas)} — ${e.caixa.retiradas.map((r: any) => `${r.motivo} ${brl(r.total)}`).join(" · ")}` : "nenhuma"}</p>
            <p className="sm:col-span-2"><b className="text-[#152238]">Pagos pelo caixa:</b> {e.caixa.totalPagamentos ? `${brl(e.caixa.totalPagamentos)} — ${e.caixa.pagamentos.map((p: any) => `${p.categoria} ${brl(p.total)}`).join(" · ")}` : "nenhum"}</p>
          </div>
        )}
        <p className="text-[10px] text-[#8ea1be]">Com base nas vendas digitadas no fechamento (almoço e jantar do mesmo dia somados). O faturamento do DRE continua vindo do extrato conciliado.</p>
      </>}
    </div>
  );
};
