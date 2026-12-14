import type { BillItem } from "../types";

/**
 * Fluxo de pagamento de freelancers e reembolsos:
 *   solicitado (aguardando aprovação) → aprovado pelo dono → pago pelo analista fiscal
 *   (ou recusado / cancelado pelo solicitante enquanto aguarda).
 * Ao aprovar, vira uma conta a pagar (aparece em Contas a Pagar, farol, Fluxo e indicadores);
 * ao pagar, a conta é baixada e a saída entra nos indicadores (CMO para freelancer).
 */
export type TipoSolicitacao = "freelancer" | "reembolso";
export type StatusSolicitacao = "aguardando_aprovacao" | "aprovado" | "recusado" | "pago" | "cancelado";

export interface Freelancer {
  id: string;
  nome: string;
  cpf?: string;
  telefone?: string;
  pix?: string;
  funcao?: string;
  valorDiaria?: number;
  tenantId: string;
  ativo?: boolean;
  criadoEm?: string;
  criadoPor?: string;
}

export interface AnexoInfo { id: string; nome: string; tipo: string; tamanho: number }

export interface EventoSolicitacao { quando: string; quem: string; acao: string; obs?: string }

export interface Solicitacao {
  id: string;
  tipo: TipoSolicitacao;
  tenantId: string;
  descricao: string;
  valor: number;
  status: StatusSolicitacao;
  criadoEm: string;
  solicitante: string;
  solicitanteId?: string;
  /** Data combinada para o pagamento. */
  dataPrevista?: string;
  // Freelancer
  freelancerId?: string;
  freelancerNome?: string;
  pix?: string;
  diarias?: string[];
  valorDiaria?: number;
  // Reembolso
  categoria?: string;
  justificativa?: string;
  anexos?: AnexoInfo[];
  // Fluxo
  aprovadoPor?: string;
  aprovadoEm?: string;
  recusadoPor?: string;
  motivoRecusa?: string;
  pagoPor?: string;
  pagoEm?: string;
  formaPagamento?: string;
  comprovantePagamento?: AnexoInfo;
  contaId?: string;
  historico: EventoSolicitacao[];
}

export const CATEGORIAS_REEMBOLSO = ["Uber / 99 / Táxi", "Combustível", "Estacionamento", "Alimentação", "Compras de mercado", "Material de limpeza", "Manutenção", "Outros"];

/** Quem aprova: Administrador Geral (dono) e Administrador de Marca (na marca dele). */
export const podeAprovar = (perfil?: string, aprovador?: boolean) => aprovador === true || ["dono", "admin"].includes(String(perfil || "").toLowerCase());
/** Quem paga (analista fiscal / responsável): Administrador Geral e Equipe matriz. */
export const podePagar = (perfil?: string, pagador?: boolean) => pagador === true || ["dono", "equipe"].includes(String(perfil || "").toLowerCase());

const dataValida = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const texto = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const dinheiro = (v: unknown) => Math.round((Number(String(v ?? "").replace(",", ".")) || 0) * 100) / 100;

export function validarFreelancer(input: any): { ok: true; f: Omit<Freelancer, "id" | "criadoEm" | "criadoPor"> } | { ok: false; erro: string } {
  const nome = texto(input?.nome, 120);
  if (nome.length < 2) return { ok: false, erro: "Informe o nome do freelancer." };
  const tenantId = texto(input?.tenantId, 80);
  if (!tenantId) return { ok: false, erro: "Escolha a unidade do freelancer." };
  const valorDiaria = dinheiro(input?.valorDiaria);
  if (valorDiaria < 0 || valorDiaria > 100000) return { ok: false, erro: "Valor da diária inválido." };
  const cpf = texto(input?.cpf, 20).replace(/[^\d.-]/g, "");
  return { ok: true, f: { nome, tenantId, valorDiaria, cpf, telefone: texto(input?.telefone, 30), pix: texto(input?.pix, 140), funcao: texto(input?.funcao, 60), ativo: input?.ativo !== false } };
}

/** Monta a solicitação a partir do que a pessoa enviou (o servidor decide status, datas e valores). */
export function montarSolicitacao(input: any, ctx: { id: string; agora: string; solicitante: string; solicitanteId?: string; freelancer?: Freelancer | null; anexos?: AnexoInfo[] }): { ok: true; s: Solicitacao } | { ok: false; erro: string } {
  const tipo: TipoSolicitacao = input?.tipo === "freelancer" ? "freelancer" : input?.tipo === "reembolso" ? "reembolso" : (null as any);
  if (!tipo) return { ok: false, erro: "Tipo de solicitação inválido." };
  const tenantId = texto(input?.tenantId, 80);
  if (!tenantId) return { ok: false, erro: "Escolha a unidade." };
  const dataPrevista = dataValida(input?.dataPrevista) ? String(input.dataPrevista) : undefined;
  const base = { id: ctx.id, tipo, tenantId, status: "aguardando_aprovacao" as const, criadoEm: ctx.agora, solicitante: ctx.solicitante, solicitanteId: ctx.solicitanteId, dataPrevista, historico: [{ quando: ctx.agora, quem: ctx.solicitante, acao: "Solicitou" }] };
  if (tipo === "freelancer") {
    const f = ctx.freelancer;
    if (!f) return { ok: false, erro: "Escolha o freelancer." };
    if (f.tenantId !== tenantId) return { ok: false, erro: "O freelancer é de outra unidade." };
    const diarias = Array.from(new Set((Array.isArray(input?.diarias) ? input.diarias : []).filter(dataValida))).sort() as string[];
    if (!diarias.length) return { ok: false, erro: "Informe os dias trabalhados." };
    if (diarias.length > 62) return { ok: false, erro: "Muitos dias numa só solicitação." };
    const valorDiaria = dinheiro(input?.valorDiaria ?? f.valorDiaria);
    if (valorDiaria <= 0) return { ok: false, erro: "Informe o valor da diária." };
    const valor = Math.round(valorDiaria * diarias.length * 100) / 100;
    const br = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
    return { ok: true, s: { ...base, descricao: texto(input?.descricao, 200) || `Freelancer ${f.nome} — ${diarias.length} diária${diarias.length === 1 ? "" : "s"} (${diarias.map(br).join(", ")})`, valor, freelancerId: f.id, freelancerNome: f.nome, pix: f.pix, diarias, valorDiaria } };
  }
  const valor = dinheiro(input?.valor);
  if (valor <= 0 || valor > 1000000) return { ok: false, erro: "Informe o valor do reembolso." };
  const justificativa = texto(input?.justificativa, 1000);
  if (justificativa.length < 3) return { ok: false, erro: "Escreva a justificativa do reembolso." };
  const categoria = texto(input?.categoria, 60) || "Outros";
  return { ok: true, s: { ...base, descricao: texto(input?.descricao, 200) || `Reembolso — ${categoria}`, valor, categoria, justificativa, pix: texto(input?.pix, 140), anexos: ctx.anexos || [] } };
}

/** Conta a pagar criada quando o dono aprova. */
export function contaDaSolicitacao(s: Solicitacao, businessId?: string, hoje = new Date().toISOString().slice(0, 10)): BillItem {
  return {
    id: `solic-${s.id}`,
    desc: s.tipo === "freelancer" ? s.descricao : `${s.descricao} — ${s.solicitante}`,
    vencimento: s.dataPrevista || hoje,
    value: s.valor,
    cat: s.tipo === "freelancer" ? "Freelancers / Diárias" : `Reembolso — ${s.categoria || "Outros"}`,
    status: "open",
    payMethod: "pix",
    tenantId: s.tenantId,
    ...(businessId ? { businessId } : {}),
    createdAt: new Date().toISOString(),
    ...(s.tipo === "freelancer" ? { dreGrupo: "cmo" as const } : {}),
  };
}

export type AcaoSolicitacao = "aprovar" | "recusar" | "pagar" | "cancelar";

/** Próximo status (ou o motivo de não poder). Quem pode fazer cada passo é conferido aqui também. */
export function proximoStatus(s: Solicitacao, acao: AcaoSolicitacao, perfil: string, euSouSolicitante: boolean, aprovador = false, pagador = false): { ok: true; status: StatusSolicitacao } | { ok: false; erro: string } {
  if (acao === "aprovar" || acao === "recusar") {
    if (!podeAprovar(perfil, aprovador)) return { ok: false, erro: "Só quem tem a permissão de aprovador (Administrador Geral, de Marca ou liberado no perfil) aprova ou recusa." };
    if (s.status !== "aguardando_aprovacao") return { ok: false, erro: "Esta solicitação não está aguardando aprovação." };
    return { ok: true, status: acao === "aprovar" ? "aprovado" : "recusado" };
  }
  if (acao === "pagar") {
    if (!podePagar(perfil, pagador)) return { ok: false, erro: "Só quem tem o perfil de pagador (ou o Administrador Geral / Equipe matriz) registra o pagamento." };
    if (s.status !== "aprovado") return { ok: false, erro: "Só dá para pagar depois da aprovação do dono." };
    return { ok: true, status: "pago" };
  }
  if (acao === "cancelar") {
    if (!euSouSolicitante && !podeAprovar(perfil, aprovador)) return { ok: false, erro: "Só quem pediu pode cancelar." };
    if (s.status !== "aguardando_aprovacao") return { ok: false, erro: "Só dá para cancelar enquanto aguarda aprovação." };
    return { ok: true, status: "cancelado" };
  }
  return { ok: false, erro: "Ação inválida." };
}

export const ROTULO_STATUS: Record<StatusSolicitacao, string> = {
  aguardando_aprovacao: "Aguardando aprovação do dono",
  aprovado: "Aprovado · aguardando pagamento",
  recusado: "Recusado",
  pago: "Pago",
  cancelado: "Cancelado",
};

// ── Métricas do fluxo (pedido → aprovação → pagamento) ───────────────────
export interface MetricasFluxo {
  aguardando: { qtd: number; valor: number; maisAntigaDias: number; paradasMais2Dias: number };
  aprovadas: { qtd: number; valor: number; atrasadas: number; valorAtrasado: number };
  pagasPeriodo: { qtd: number; valor: number };
  recusadas: number;
  canceladas: number;
  /** Média em horas do pedido até a aprovação/recusa, e da aprovação até o pagamento. */
  horasAteAprovar: number | null;
  horasAtePagar: number | null;
  taxaRecusa: number | null;
  porUnidade: Array<{ tenantId: string; aguardando: number; aprovadas: number; pagas: number; valorPendente: number }>;
  porSolicitante: Array<{ nome: string; pedidos: number; valor: number; recusados: number }>;
  porTipo: Record<TipoSolicitacao, { qtd: number; valor: number }>;
}

const horas = (a?: string, b?: string) => (a && b ? (Date.parse(b) - Date.parse(a)) / 3_600_000 : NaN);
const media = (xs: number[]) => (xs.length ? Math.round((xs.reduce((t, x) => t + x, 0) / xs.length) * 10) / 10 : null);
const r2m = (v: number) => Math.round(v * 100) / 100;

/**
 * Indicadores do fluxo de aprovação. `status` permite passar o status efetivo (conta já paga em Contas a Pagar).
 * `desde` limita as pagas/recusadas e as médias ao período (AAAA-MM-DD); pendentes contam sempre.
 */
export function metricasSolicitacoes(lista: Solicitacao[], agora = new Date(), desde?: string, status: (s: Solicitacao) => StatusSolicitacao = (s) => s.status): MetricasFluxo {
  const hojeIso = agora.toISOString().slice(0, 10);
  const noPeriodo = (d?: string) => !desde || String(d || "").slice(0, 10) >= desde;
  const aguardando = lista.filter((s) => status(s) === "aguardando_aprovacao");
  const aprovadas = lista.filter((s) => status(s) === "aprovado");
  const pagas = lista.filter((s) => status(s) === "pago");
  const idadeDias = (s: Solicitacao) => Math.max(0, Math.floor((agora.getTime() - Date.parse(s.criadoEm)) / 86_400_000));
  const atrasadas = aprovadas.filter((s) => (s.dataPrevista || "9999") < hojeIso);
  const decididas = lista.filter((s) => (s.aprovadoEm || s.historico?.some((h) => /Recus/i.test(h.acao))) && noPeriodo(s.aprovadoEm || s.criadoEm));
  const tAprovar = decididas.map((s) => horas(s.criadoEm, s.aprovadoEm || s.historico?.find((h) => /Recus/i.test(h.acao))?.quando)).filter((x) => Number.isFinite(x) && x >= 0);
  const tPagar = pagas.filter((s) => noPeriodo(s.pagoEm || s.aprovadoEm)).map((s) => horas(s.aprovadoEm, s.pagoEm)).filter((x) => Number.isFinite(x) && x >= 0);
  const recusadasP = lista.filter((s) => status(s) === "recusado" && noPeriodo(s.criadoEm));
  const aprovadasP = lista.filter((s) => ["aprovado", "pago"].includes(status(s)) && noPeriodo(s.aprovadoEm || s.criadoEm));
  const unidades = new Map<string, MetricasFluxo["porUnidade"][number]>();
  const pessoas = new Map<string, MetricasFluxo["porSolicitante"][number]>();
  const porTipo: MetricasFluxo["porTipo"] = { freelancer: { qtd: 0, valor: 0 }, reembolso: { qtd: 0, valor: 0 } };
  for (const s of lista) {
    const st = status(s);
    if (st === "cancelado") continue;
    if (!noPeriodo(s.criadoEm) && !["aguardando_aprovacao", "aprovado"].includes(st)) continue;
    const u = unidades.get(s.tenantId) || { tenantId: s.tenantId, aguardando: 0, aprovadas: 0, pagas: 0, valorPendente: 0 };
    if (st === "aguardando_aprovacao") { u.aguardando++; u.valorPendente = r2m(u.valorPendente + s.valor); }
    if (st === "aprovado") { u.aprovadas++; u.valorPendente = r2m(u.valorPendente + s.valor); }
    if (st === "pago") u.pagas++;
    unidades.set(s.tenantId, u);
    const p = pessoas.get(s.solicitante) || { nome: s.solicitante, pedidos: 0, valor: 0, recusados: 0 };
    p.pedidos++; p.valor = r2m(p.valor + s.valor); if (st === "recusado") p.recusados++;
    pessoas.set(s.solicitante, p);
    porTipo[s.tipo].qtd++; porTipo[s.tipo].valor = r2m(porTipo[s.tipo].valor + s.valor);
  }
  const soma = (xs: Solicitacao[]) => r2m(xs.reduce((t, s) => t + (Number(s.valor) || 0), 0));
  return {
    aguardando: { qtd: aguardando.length, valor: soma(aguardando), maisAntigaDias: aguardando.reduce((m, s) => Math.max(m, idadeDias(s)), 0), paradasMais2Dias: aguardando.filter((s) => idadeDias(s) >= 2).length },
    aprovadas: { qtd: aprovadas.length, valor: soma(aprovadas), atrasadas: atrasadas.length, valorAtrasado: soma(atrasadas) },
    pagasPeriodo: { qtd: pagas.filter((s) => noPeriodo(s.pagoEm || s.aprovadoEm || s.criadoEm)).length, valor: soma(pagas.filter((s) => noPeriodo(s.pagoEm || s.aprovadoEm || s.criadoEm))) },
    recusadas: recusadasP.length,
    canceladas: lista.filter((s) => status(s) === "cancelado" && noPeriodo(s.criadoEm)).length,
    horasAteAprovar: media(tAprovar),
    horasAtePagar: media(tPagar),
    taxaRecusa: recusadasP.length + aprovadasP.length ? Math.round((recusadasP.length / (recusadasP.length + aprovadasP.length)) * 1000) / 10 : null,
    porUnidade: [...unidades.values()].sort((a, b) => b.valorPendente - a.valorPendente),
    porSolicitante: [...pessoas.values()].sort((a, b) => b.valor - a.valor).slice(0, 10),
    porTipo,
  };
}

/** "3 h", "1,5 dia" etc. */
export const formatarDuracao = (h: number | null) => (h == null ? "—" : h < 24 ? `${String(Math.round(h * 10) / 10).replace(".", ",")} h` : `${String(Math.round((h / 24) * 10) / 10).replace(".", ",")} dia${h >= 48 ? "s" : ""}`);
