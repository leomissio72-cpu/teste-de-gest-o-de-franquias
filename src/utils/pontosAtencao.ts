import type { BillItem, ManualEntry, PontoAtencao } from "../types";
import { noEscopo, type Escopo } from "./escopo";
import { somarDias } from "./comandaDoDia";
import { FAROL_INFO, farolDoMes, nomeMotivoFarol, type VendaDiaria } from "./vendas";

export type Ponto = {
  id: string;
  titulo: string;
  descricao: string;
  severidade: "critico" | "alto" | "medio" | "info";
  valor?: string;
};

const fmt = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function diaCalendario(valor: string): string {
  const data = String(valor || "").trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(data);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data);
  const dia = iso?.[1] || (br ? `${br[3]}-${br[2]}-${br[1]}` : "");
  return dia && somarDias(dia, 0) === dia ? dia : "";
}

export function calcularPontosAtencao(
  contas: BillItem[],
  lancamentos: ManualEntry[],
  escopo: Escopo,
  hoje: string,
  pontosSalvos: PontoAtencao[] = [],
  podeVerPontosDaRede = false,
  vendas: VendaDiaria[] = [],
): Ponto[] {
  const pontos: Ponto[] = [];
  const contasAbertas = contas
    .filter((conta) => conta.status === "open" && noEscopo(conta.tenantId, escopo, escopo.unidades))
    .map((conta) => ({ dia: diaCalendario(conta.vencimento), valor: Math.abs(Number(conta.value) || 0) }));
  const emAtraso = contasAbertas.filter(({ dia }) => dia && dia < hoje);
  const limite = somarDias(hoje, 3);
  const aVencer = contasAbertas.filter(({ dia }) => dia >= hoje && dia <= limite);

  if (emAtraso.length) pontos.push({
    id: "auto_atrasados",
    titulo: `Contas em atraso (${emAtraso.length})`,
    descricao: "Pagamentos vencidos que ainda estão em aberto.",
    severidade: "critico",
    valor: fmt(emAtraso.reduce((total, conta) => total + conta.valor, 0)),
  });
  if (aVencer.length) pontos.push({
    id: "auto_vencendo",
    titulo: `Vencimentos em até 3 dias (${aVencer.length})`,
    descricao: "Contas em aberto que vencem hoje ou nos próximos três dias.",
    severidade: "alto",
    valor: fmt(aVencer.reduce((total, conta) => total + conta.valor, 0)),
  });

  const mes = hoje.slice(0, 7);
  const comMovimento = new Set<string>();
  let saldo = 0;
  for (const lancamento of lancamentos) {
    if (!noEscopo(lancamento.tenant, escopo, escopo.unidades) || lancamento.isIntercompany || lancamento.excludedFromDre) continue;
    const dia = diaCalendario(lancamento.date);
    if (!dia || dia > hoje) continue;
    if (dia.startsWith(mes)) comMovimento.add(lancamento.tenant);
    const valor = Math.round(Math.abs(Number(lancamento.value) || 0) * 100);
    saldo += lancamento.type === "despesa" ? -valor : valor;
  }

  const semMovimento = escopo.unidades.filter((unidade) => unidade.active !== false && !comMovimento.has(unidade.id));
  if (semMovimento.length) pontos.push({
    id: "auto_sem_lancamento",
    titulo: `Unidades sem lançamento neste mês (${semMovimento.length})`,
    descricao: semMovimento.map((unidade) => unidade.name).join(", "),
    severidade: "medio",
  });
  if (saldo < 0) pontos.push({
    id: "auto_saldo_negativo",
    titulo: "Saldo dos lançamentos negativo",
    descricao: "As despesas registradas superam as entradas no escopo selecionado.",
    severidade: "critico",
    valor: fmt(saldo / 100),
  });

  // Farol do caixa: o que deixou de entrar no caixa da loja neste mês (justificado + falta sem justificativa).
  if (vendas.length) {
    const severidade = { amarelo: "medio", vermelho: "alto", critico: "critico" } as const;
    for (const unidade of escopo.unidades) {
      const farol = farolDoMes(vendas, mes, [unidade.id]);
      if (farol.nivel === "verde") continue;
      const motivos = Object.entries(farol.porMotivo).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${nomeMotivoFarol(k).toLowerCase()} ${fmt(v)}`).join(", ");
      pontos.push({
        id: `auto_farol_${unidade.id}`,
        titulo: `Farol do caixa: ${FAROL_INFO[farol.nivel].nome} — ${unidade.name}`,
        descricao: `Não entraram no caixa ${fmt(farol.total)} neste mês${farol.semJustificativa > 0 ? ` (${fmt(farol.semJustificativa)} sem justificativa)` : ""}. Principais motivos: ${motivos}. ${FAROL_INFO[farol.nivel].descricao}`,
        severidade: severidade[farol.nivel],
        valor: fmt(farol.total),
      });
    }
  }

  for (const ponto of pontosSalvos) {
    if (ponto.resolvidoEm) continue;
    const visivel = ponto.unidadeId
      ? escopo.unidades.some((unidade) => unidade.id === ponto.unidadeId)
      : ponto.businessId
        ? !escopo.unidade && (ponto.businessId === escopo.marcaId || escopo.unidades.some((unidade) => unidade.businessId === ponto.businessId))
        : escopo.redeToda && podeVerPontosDaRede;
    if (!visivel) continue;
    pontos.push({
      id: ponto.id,
      titulo: ponto.titulo,
      descricao: ponto.descricao,
      severidade: ponto.severidade === "atencao" ? "medio" : ponto.severidade,
    });
  }
  return pontos;
}
