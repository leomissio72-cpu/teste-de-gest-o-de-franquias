import React, { useMemo, useState } from "react";
import type { Business, FranchiseUnit, ScreenType, UserSession } from "../types";
import type { VendaDiaria } from "../utils/vendas";
import type { BillItem } from "../types";
import { escopoAtual, noEscopo } from "../utils/escopo";
import { diaDaSemana, hojeBR, montarComanda, somarDias } from "../utils/comandaDoDia";

interface Props {
  franchises: FranchiseUnit[];
  businesses: Business[];
  currentTenantId: string;
  currentBusinessId: string;
  vendas: VendaDiaria[];
  bills: BillItem[];
  solicitacoes: Array<{ tenantId: string; status: string }>;
  userSession: UserSession | null;
  onNavigate: (s: ScreenType) => void;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const br = (d: string) => d.split("-").reverse().join("/");
const primeiroNome = (n?: string) => String(n || "").trim().split(/\s+/)[0] || "";
const saudacao = () => { const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" })); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };

/** Cupom de 7 dias: barras finas, a do dia escolhido em destaque. */
const Semana: React.FC<{ valores: number[]; dias: string[] }> = ({ valores, dias }) => {
  const max = Math.max(1, ...valores);
  return (
    <div className="flex items-end justify-between gap-1" role="img" aria-label={`Vendas dos últimos 7 dias: ${valores.map((v, i) => `${br(dias[i]).slice(0, 5)} ${num(v)}`).join(", ")}`}>
      {valores.map((v, i) => (
        <div key={dias[i]} className="flex flex-1 flex-col items-center gap-1">
          <div className="flex h-9 w-full items-end"><div className={i === 6 ? "w-full bg-[#1b1b18]" : "w-full bg-[#b9b9b0]"} style={{ height: `${Math.max(v ? 8 : 2, (v / max) * 100)}%` }} /></div>
          <span className={`text-[9px] ${i === 6 ? "font-bold text-[#1b1b18]" : "text-[#77776e]"}`}>{diaDaSemana(dias[i]).slice(0, 1).toUpperCase()}</span>
        </div>
      ))}
    </div>
  );
};

/** Início: o cupom do dia (uma linha por loja: vendido ou pendente) e o que precisa de atenção. */
export const ComandaDoDia: React.FC<Props> = ({ franchises, businesses, currentTenantId, currentBusinessId, vendas, bills, solicitacoes, userSession, onNavigate }) => {
  const hoje = hojeBR();
  const horaAgora = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  // Depois das 18h o movimento do dia já fechou; de manhã o que interessa é o de ontem.
  const [qual, setQual] = useState<"ontem" | "hoje">(horaAgora >= 18 ? "hoje" : "ontem");
  const dia = qual === "hoje" ? hoje : somarDias(hoje, -1);
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const unidades = escopo.unidades.filter((u) => (u as any).status !== "inativo");
  const unidadesCaixa = unidades.filter(u => businesses.find(b => b.id === u.businessId)?.segmento !== "self-service");
  const temCaixa = unidadesCaixa.length > 0;
  const comanda = useMemo(() => montarComanda(unidadesCaixa.map((u) => ({ id: u.id, name: u.name })), vendas, dia), [unidadesCaixa, vendas, dia]);
  const nome = primeiroNome(userSession?.name);
  const perfil = String(userSession?.profile || "");
  const veAprovacao = ["dono", "equipe", "admin"].includes(perfil);

  const contas = useMemo(() => {
    const abertas = bills.filter((b) => b.status !== "paid" && noEscopo(b.tenantId, escopo, franchises) && /^\d{4}-\d{2}-\d{2}/.test(String(b.vencimento || "")));
    const lim = somarDias(hoje, 7);
    const venc = abertas.filter((b) => String(b.vencimento).slice(0, 10) < hoje);
    const prox = abertas.filter((b) => { const d = String(b.vencimento).slice(0, 10); return d >= hoje && d <= lim; });
    const soma = (l: BillItem[]) => l.reduce((s, b) => s + (Number(b.value) || 0), 0);
    return { venc: { n: venc.length, v: soma(venc) }, prox: { n: prox.length, v: soma(prox) } };
  }, [bills, escopo, franchises, hoje]);
  const aprovar = useMemo(() => veAprovacao ? solicitacoes.filter((s) => s.status === "aguardando_aprovacao" && noEscopo(s.tenantId, escopo, franchises)).length : 0, [solicitacoes, escopo, franchises, veAprovacao]);

  if (!unidades.length) return null;
  const nomeDia = qual === "hoje" ? "Hoje" : "Ontem";
  const fechadas = comanda.linhas.length - comanda.faltam.length;
  const variacao = comanda.variacaoPct;
  const frase = fechadas === 0
    ? `${nomeDia}, nenhuma loja lançou o fechamento ainda.`
    : `${nomeDia} ${unidadesCaixa.length > 1 ? "a rede vendeu" : "a loja vendeu"} ${brl(comanda.total)}${variacao != null ? `, ${Math.abs(variacao).toLocaleString("pt-BR")}% ${variacao >= 0 ? "acima" : "abaixo"} d${diaDaSemana(dia).endsWith("a") ? "a" : "o"} ${diaDaSemana(dia)} anterior` : ""}.`;
  const faltamTxt = comanda.faltam.length ? ` ${comanda.faltam.length === 1 ? `${comanda.faltam[0].nome} ainda não fechou` : `${comanda.faltam.length} lojas ainda não fecharam`}.` : fechadas > 1 ? " Todas as lojas já fecharam." : "";
  const total7 = comanda.linhas.length === 1 ? comanda.linhas[0].ultimos7 : comanda.semana.map((_, i) => comanda.linhas.reduce((s, l) => s + l.ultimos7[i], 0));

  return (
    <section className={`mt-4 grid gap-6 lg:items-start ${temCaixa ? "lg:grid-cols-[minmax(300px,380px)_1fr]" : ""}`} aria-label="Resumo do dia">
      <style>{`
        @media (prefers-reduced-motion: no-preference) { .comanda-papel { animation: comanda-imprime .9s cubic-bezier(.2,.7,.2,1) both; } }
        @keyframes comanda-imprime { from { clip-path: inset(0 0 100% 0); } to { clip-path: inset(0 0 0 0); } }
        .comanda-papel { -webkit-mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%; mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%; }
      `}</style>

      {temCaixa && <div className="comanda-papel bg-[#f6f6f2] px-5 pb-8 pt-5 text-[#1b1b18] shadow-[0_1px_0_#d8d8d0,0_10px_24px_-14px_rgba(20,20,10,.45)]" style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}>
        <p className="text-center text-[11px] font-bold leading-tight">{escopo.rotulo.toUpperCase()}</p>
        <p className="mt-0.5 text-center text-[11px] text-[#5d5d55]">{br(dia)} · {diaDaSemana(dia)}</p>
        <div className="mt-3 flex justify-center gap-1" role="group" aria-label="Escolher o dia">
          {(["ontem", "hoje"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={qual === k} onClick={() => setQual(k)} className={`min-h-[32px] border px-3 text-[11px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b1b18] ${qual === k ? "border-[#1b1b18] bg-[#1b1b18] text-[#f6f6f2]" : "border-[#b9b9b0] text-[#3f3f38] hover:border-[#1b1b18]"}`}>{k === "ontem" ? "Ontem" : "Hoje"}</button>
          ))}
        </div>
        <div className="my-3 border-t border-dashed border-[#8d8d84]" />
        <ul className="space-y-1.5 text-[12px]">
          {comanda.linhas.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => onNavigate("vendas_dia" as ScreenType)} className="flex w-full items-baseline gap-1.5 text-left hover:bg-[#ecece5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b1b18]" aria-label={l.fechado ? `${l.nome}: ${brl(l.total)}` : `${l.nome}: fechamento pendente. Abrir o fechamento`}>
                <span className="max-w-[55%] truncate">{l.nome}</span>
                <span className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#8d8d84]" aria-hidden="true" />
                {l.fechado
                  ? <span className="tabular-nums font-bold">{num(l.total)}</span>
                  : <span className="-rotate-2 border-2 border-[#b3261e] px-1.5 text-[10px] font-extrabold leading-4 text-[#b3261e]">PENDENTE</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="my-3 border-t-2 border-double border-[#1b1b18]" />
        <div className="flex items-baseline justify-between"><span className="text-[12px] font-bold">TOTAL</span><span className="text-[18px] font-extrabold tabular-nums">{num(comanda.total)}</span></div>
        <p className="mt-0.5 text-right text-[10px] text-[#5d5d55]">{fechadas} de {comanda.linhas.length} {comanda.linhas.length === 1 ? "loja fechou" : "lojas fecharam"}</p>
        <div className="my-3 border-t border-dashed border-[#8d8d84]" />
        <p className="mb-1.5 text-[10px] text-[#5d5d55]">Últimos 7 dias</p>
        <Semana valores={total7} dias={comanda.semana} />
      </div>}

      <div className="space-y-5 lg:pt-2">
        <div>
          <h2 className="text-[26px] font-extrabold leading-tight tracking-tight text-[#152238] sm:text-[30px]">{saudacao()}{nome ? `, ${nome}` : ""}.</h2>
          {temCaixa && <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-[#4b5e7a]">{frase}{faltamTxt}</p>}
          {comanda.faltam.length > 0 && <button type="button" onClick={() => onNavigate("vendas_dia" as ScreenType)} className="mt-3 rounded-lg bg-[#152238] px-4 py-2 text-xs font-bold text-white hover:bg-[#223657] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3c63da]">Lançar fechamento</button>}
        </div>

        <ul className="divide-y divide-[#e5eaf1] border-y border-[#e5eaf1]" aria-label="O que pede atenção">
          {[
            { k: "venc", ativo: contas.venc.n > 0, titulo: contas.venc.n ? `${contas.venc.n} ${contas.venc.n === 1 ? "conta vencida" : "contas vencidas"}` : "Nenhuma conta vencida", detalhe: contas.venc.n ? `${brl(contas.venc.v)} em aberto` : "Tudo em dia", tela: "pagamentos_despesas", acao: "Ver contas", tom: "#b3261e" },
            { k: "prox", ativo: contas.prox.n > 0, titulo: contas.prox.n ? `${contas.prox.n} ${contas.prox.n === 1 ? "conta vence" : "contas vencem"} em até 7 dias` : "Nada vence nos próximos 7 dias", detalhe: contas.prox.n ? brl(contas.prox.v) : "Semana tranquila", tela: "pagamentos_despesas", acao: "Ver contas", tom: "#a15c00" },
            ...(veAprovacao ? [{ k: "apr", ativo: aprovar > 0, titulo: aprovar ? `${aprovar} ${aprovar === 1 ? "pedido espera" : "pedidos esperam"} sua aprovação` : "Nenhum pedido para aprovar", detalhe: aprovar ? "Freelancers e reembolsos" : "Fila vazia", tela: "aprovacoes", acao: "Aprovar", tom: "#315bc5" }] : []),
          ].map((r) => (
            <li key={r.k} className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="h-8 w-1 shrink-0 rounded-full" style={{ background: r.ativo ? r.tom : "#d5dce8" }} />
                <div className="min-w-0"><p className={`truncate text-sm ${r.ativo ? "font-bold text-[#152238]" : "text-[#69778c]"}`}>{r.titulo}</p><p className="truncate text-xs text-[#69778c]">{r.detalhe}</p></div>
              </div>
              {r.ativo && <button type="button" onClick={() => onNavigate(r.tela as ScreenType)} className="shrink-0 rounded-lg border border-[#cfd8e8] px-3 py-1.5 text-xs font-bold text-[#152238] hover:bg-[#f1f5fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3c63da]">{r.acao}</button>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
