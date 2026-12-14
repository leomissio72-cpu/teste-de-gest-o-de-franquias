/**
 * Vendas do dia (fechamento de caixa) digitadas pela loja, com conferência:
 *  - na digitação: casas decimais, valor fora do normal da loja, soma ≠ total do PDV, dia repetido, data errada;
 *  - com o banco: o que deveria cair no extrato (descontando taxa e prazo de cada forma) × o que caiu.
 * As vendas digitadas NÃO viram faturamento: o faturamento continua vindo do extrato (conciliação),
 * para não contar duas vezes.
 */
export type FormaVenda = "dinheiro" | "pix" | "debito" | "credito" | "voucher" | "delivery" | "outros";

export const FORMAS_VENDA: Array<{ id: FormaVenda; nome: string; vaiAoBanco: boolean }> = [
  { id: "dinheiro", nome: "Dinheiro", vaiAoBanco: false },
  { id: "pix", nome: "PIX", vaiAoBanco: true },
  { id: "debito", nome: "Cartão de débito", vaiAoBanco: true },
  { id: "credito", nome: "Cartão de crédito", vaiAoBanco: true },
  { id: "voucher", nome: "Vale-refeição / voucher", vaiAoBanco: true },
  { id: "delivery", nome: "Delivery", vaiAoBanco: false },
  { id: "outros", nome: "Outros", vaiAoBanco: false },
];

export const PLATAFORMAS_DELIVERY = ["iFood", "Keeta", "99"] as const;
export type PlataformaDelivery = typeof PLATAFORMAS_DELIVERY[number];
export type ValoresDelivery = Partial<Record<PlataformaDelivery, number>>;

export function centavosDelivery(valores: ValoresDelivery = {}) {
  return PLATAFORMAS_DELIVERY.reduce((soma, plataforma) => soma + Math.round((valores[plataforma] ?? 0) * 100), 0);
}

export type TurnoCaixa = "Almoço" | "Jantar";

export interface TaxaServicoNaoPaga {
  valor: number;
  justificativa: string;
}

export interface VendaDiaria {
  taxaServicoNaoPaga?: TaxaServicoNaoPaga;
  semVenda?: boolean;
  turno?: TurnoCaixa;
  deliveryPorPlataforma?: ValoresDelivery;
  id: string;
  tenantId: string;
  data: string; // AAAA-MM-DD
  valores: Partial<Record<FormaVenda, number>>;
  total: number;
  totalPdv?: number;
  observacao?: string;
  digitadoPor?: string;
  criadoEm?: string;
  atualizadoEm?: string;
  alteracoes?: Array<{ quando: string; quem: string; antes: number; depois: number }>;
  /** Fechamento do caixa (negócios que não são self-service). */
  caixa?: FechamentoCaixa;
}

export const CATEGORIAS_PAGAMENTO_CAIXA = ["Fornecedor / mercadoria", "Freelancer / diária", "Vale / adiantamento de funcionário", "Compras do dia", "Insumos / ingredientes", "Transporte / motoboy / entregas", "Gás / água / gelo", "Manutenção", "Outros"];

/**
 * Grupo do DRE de cada pagamento feito pelo caixa: mercadoria, compras e insumos são CMV;
 * freelancer, vale de funcionário e transporte (motoboy, entregas, passagem) são CMO.
 * Frete ou transporte de mercadoria é custo da mercadoria (CMV).
 */
export function grupoPagamentoCaixa(categoria: string): "cmv" | "cmo" | undefined {
  const c = String(categoria || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/frete|transporte de (mercadoria|insumo)/.test(c)) return "cmv";
  if (/fornecedor|mercadoria|compras do dia|insumo|ingrediente/.test(c)) return "cmv";
  if (/freelancer|vale|adiantamento|transporte|motoboy|entrega|passage/.test(c)) return "cmo";
  return undefined;
}

export interface PagamentoCaixa { id: string; descricao: string; categoria: string; valor: number }

/** Por que o dinheiro saiu do caixa (sangria). Retirada não é despesa. */
export const MOTIVOS_RETIRADA = ["Depósito no banco", "Cofre", "Retirada do sócio / dono", "Troco para outra unidade", "Outro"];
export interface RetiradaCaixa { id: string; valor: number; motivo: string; descricao?: string }

/**
 * Por que um valor que deveria ter entrado não entrou.
 * "venda": a venda não virou dinheiro (cortesia, cancelamento, cliente que não pagou…).
 * "caixa": explica uma falta na gaveta (erro de troco, nota falsa…).
 */
export const MOTIVOS_NAO_ENTROU: Array<{ id: string; nome: string; tipo: "venda" | "caixa" }> = [
  { id: "cortesia", nome: "Cortesia", tipo: "venda" },
  { id: "cancelamento", nome: "Cancelamento / devolução", tipo: "venda" },
  { id: "nao_pagou", nome: "Cliente não pagou", tipo: "venda" },
  { id: "fiado", nome: "Fiado / pendura (a receber)", tipo: "venda" },
  { id: "desconto", nome: "Desconto concedido", tipo: "venda" },
  { id: "consumo_funcionario", nome: "Consumo de funcionário", tipo: "venda" },
  { id: "erro_troco", nome: "Erro de troco", tipo: "caixa" },
  { id: "nota_falsa", nome: "Nota falsa", tipo: "caixa" },
  { id: "falta_sem_explicacao", nome: "Falta sem explicação", tipo: "caixa" },
  { id: "outro", nome: "Outro motivo", tipo: "caixa" },
];
export const nomeMotivoNaoEntrou = (id: string) => MOTIVOS_NAO_ENTROU.find((m) => m.id === id)?.nome || id || "Sem motivo";
export interface ValorNaoEntrou {
  id: string;
  valor: number;
  /** id de MOTIVOS_NAO_ENTROU. */
  motivo: string;
  /** O porquê, nas palavras de quem fechou o caixa. */
  descricao?: string;
  /** Este valor explica a falta contada na gaveta (não soma de novo com ela). */
  daFalta?: boolean;
}

export interface FechamentoCaixa {
  /** Troco que o caixa abriu. */
  fundoInicial: number;
  /** Pagamentos feitos com o dinheiro do caixa (viram despesas, pagas em dinheiro). */
  pagamentos: PagamentoCaixa[];
  /** Dinheiro retirado para depósito/cofre (não é despesa). Com retiradas detalhadas, é a soma delas. */
  sangria: number;
  /** Cada retirada de dinheiro do caixa, com o motivo (a soma é a sangria). */
  retiradas?: RetiradaCaixa[];
  /** Valores que deveriam ter entrado e não entraram, com o porquê (justificativa). */
  naoEntrou?: ValorNaoEntrou[];
  /** Dinheiro contado na gaveta no fim do dia. */
  dinheiroContado?: number;
  /** Troco deixado para o dia seguinte. */
  fundoProximoDia?: number;
}

/** Sangria do caixa: a soma das retiradas detalhadas ou, nos fechamentos antigos, o valor único. */
export function totalRetiradas(c: Pick<FechamentoCaixa, "sangria" | "retiradas"> | undefined): number {
  if (c?.retiradas?.length) return r2(c.retiradas.reduce((t, x) => t + (Number(x.valor) || 0), 0));
  return Number(c?.sangria) || 0;
}

/** Quanto deveria haver na gaveta e a diferença para o que foi contado (negativa = faltou). */
export function resumoCaixa(dinheiroVendido: number, c: FechamentoCaixa | undefined) {
  const fundo = Number(c?.fundoInicial) || 0;
  const pagos = r2((c?.pagamentos || []).reduce((t, p) => t + (Number(p.valor) || 0), 0));
  const sangria = totalRetiradas(c);
  const esperado = r2(fundo + (Number(dinheiroVendido) || 0) - pagos - sangria);
  const contado = c?.dinheiroContado != null && String(c.dinheiroContado) !== "" ? Number(c.dinheiroContado) : undefined;
  return { fundo, pagos, sangria, esperado, contado, diferenca: contado != null ? r2(contado - esperado) : undefined };
}

/**
 * O que não entrou no dia: os valores justificados + a falta contada na gaveta, sem contar duas vezes
 * (o que foi marcado como "explica a falta" cobre a falta; o que sobrar da falta fica sem justificativa).
 */
export function naoEntrouDoDia(dinheiroVendido: number, c: FechamentoCaixa | undefined) {
  const r = resumoCaixa(dinheiroVendido, c);
  const falta = r.diferenca != null && r.diferenca <= -1 ? r2(-r.diferenca) : 0;
  const linhas = (c?.naoEntrou || []).filter((x) => Number(x.valor) > 0);
  const daFalta = r2(linhas.filter((x) => x.daFalta).reduce((t, x) => t + Number(x.valor), 0));
  const foraDaGaveta = r2(linhas.filter((x) => !x.daFalta).reduce((t, x) => t + Number(x.valor), 0));
  const faltaSemJustificativa = r2(Math.max(0, falta - daFalta));
  const porMotivo: Record<string, number> = {};
  for (const x of linhas) porMotivo[x.motivo || "sem_motivo"] = r2((porMotivo[x.motivo || "sem_motivo"] || 0) + Number(x.valor));
  if (faltaSemJustificativa > 0) porMotivo.falta_sem_justificativa = r2((porMotivo.falta_sem_justificativa || 0) + faltaSemJustificativa);
  return { falta, justificado: r2(daFalta + foraDaGaveta), daFalta, foraDaGaveta, faltaSemJustificativa, total: r2(foraDaGaveta + Math.max(falta, daFalta)), porMotivo };
}

/** Farol do mês: quanto deixou de entrar no caixa, numa escala qualitativa. */
export interface FaixasFarol { amarelo: number; vermelho: number; critico: number }
export const FAROL_PADRAO: FaixasFarol = { amarelo: 100, vermelho: 200, critico: 500 };
export type NivelFarol = "verde" | "amarelo" | "vermelho" | "critico";
export const FAROL_INFO: Record<NivelFarol, { nome: string; descricao: string }> = {
  verde: { nome: "Normal", descricao: "Perdas pequenas, dentro do esperado." },
  amarelo: { nome: "Atenção", descricao: "As perdas do mês estão crescendo: acompanhe os motivos." },
  vermelho: { nome: "Alerta", descricao: "Valor considerável: converse com a equipe do caixa e confira cada justificativa." },
  critico: { nome: "Crítico", descricao: "Perda alta: revise o processo do caixa (conferência, sangrias, cortesias e cancelamentos)." },
};
export function nivelFarol(valor: number, f: FaixasFarol = FAROL_PADRAO): NivelFarol {
  const v = Number(valor) || 0;
  return v >= f.critico ? "critico" : v >= f.vermelho ? "vermelho" : v >= f.amarelo ? "amarelo" : "verde";
}
/** Nomes dos motivos no farol (inclui a falta que ninguém justificou). */
export const nomeMotivoFarol = (id: string) => (id === "falta_sem_justificativa" ? "Falta no caixa sem justificativa" : nomeMotivoNaoEntrou(id));

export function farolDoMes(vendas: VendaDiaria[], mes: string, tenantIds?: string[], faixas: FaixasFarol = FAROL_PADRAO) {
  const doMes = vendas.filter((v) => String(v.data || "").startsWith(mes) && (!tenantIds || tenantIds.includes(v.tenantId)) && v.caixa);
  let total = 0, semJustificativa = 0, justificado = 0;
  const porMotivo: Record<string, number> = {};
  const dias: Array<{ data: string; tenantId: string; turno?: string; total: number; semJustificativa: number }> = [];
  for (const v of doMes) {
    const d = naoEntrouDoDia(Number(v.valores?.dinheiro) || 0, v.caixa);
    if (d.total <= 0) continue;
    total = r2(total + d.total); semJustificativa = r2(semJustificativa + d.faltaSemJustificativa); justificado = r2(justificado + d.justificado);
    for (const [k, x] of Object.entries(d.porMotivo)) porMotivo[k] = r2((porMotivo[k] || 0) + x);
    dias.push({ data: v.data, tenantId: v.tenantId, turno: v.turno, total: d.total, semJustificativa: d.faltaSemJustificativa });
  }
  const nivel = nivelFarol(total, faixas);
  const proximo = nivel === "verde" ? faixas.amarelo : nivel === "amarelo" ? faixas.vermelho : nivel === "vermelho" ? faixas.critico : undefined;
  return { mes, total, justificado, semJustificativa, porMotivo, dias: dias.sort((a, b) => b.data.localeCompare(a.data)), nivel, faltaParaProximo: proximo != null ? r2(proximo - total) : undefined, faixas };
}

/** Alertas do fechamento do caixa (por regra; a IA complementa). */
export function conflitoFechamento(v: Pick<VendaDiaria, "id" | "tenantId" | "data" | "turno">, historico: VendaDiaria[]) {
  return historico.find(h => h.id !== v.id && h.tenantId === v.tenantId && h.data === v.data &&
    (!v.turno || !h.turno || h.turno === v.turno));
}

export function fechamentoAnterior(v: Pick<VendaDiaria, "tenantId" | "data" | "turno">, historico: VendaDiaria[]) {
  return historico.filter(h => h.tenantId === v.tenantId && h.caixa?.fundoProximoDia != null &&
    (h.data < v.data || (h.data === v.data && h.turno === "Almoço" && v.turno === "Jantar")))
    .sort((a, b) => b.data.localeCompare(a.data) || Number(b.turno === "Jantar") - Number(a.turno === "Jantar"))[0];
}

export function conferirCaixa(v: Pick<VendaDiaria, "id" | "tenantId" | "data" | "turno" | "valores" | "caixa">, historico: VendaDiaria[]): Aviso[] {
  const c = v.caixa;
  if (!c) return [];
  const av: Aviso[] = [];
  const dinheiro = Number(v.valores?.dinheiro) || 0;
  const r = resumoCaixa(dinheiro, c);
  for (const p of c.pagamentos || []) {
    if (!(Number(p.valor) > 0)) av.push({ nivel: "erro", campo: "total", msg: `Pagamento do caixa "${p.descricao || "sem descrição"}" sem valor.` });
    if (!String(p.descricao || "").trim()) av.push({ nivel: "erro", campo: "total", msg: `Pagamento de ${brl(Number(p.valor) || 0)} sem descrição: diga para quem ou o quê foi pago.` });
  }
  for (const x of c.retiradas || []) {
    if (!(Number(x.valor) > 0)) continue;
    if (!String(x.motivo || "").trim()) av.push({ nivel: "erro", campo: "total", msg: `Retirada de ${brl(Number(x.valor))} sem motivo: diga por que o dinheiro saiu do caixa.` });
    else if (x.motivo === "Outro" && !String(x.descricao || "").trim()) av.push({ nivel: "erro", campo: "total", msg: `Retirada de ${brl(Number(x.valor))} com motivo "Outro": escreva o porquê.` });
  }
  for (const x of c.naoEntrou || []) {
    if (!(Number(x.valor) > 0)) { if (String(x.descricao || "").trim() || x.motivo) av.push({ nivel: "erro", campo: "total", msg: `Valor que não entrou${x.motivo ? ` (${nomeMotivoNaoEntrou(x.motivo)})` : ""} sem valor.` }); continue; }
    if (!x.motivo) av.push({ nivel: "erro", campo: "total", msg: `Valor que não entrou de ${brl(Number(x.valor))} sem motivo: escolha o motivo (cortesia, cancelamento, erro de troco…).` });
    else if (x.motivo === "outro" && !String(x.descricao || "").trim()) av.push({ nivel: "erro", campo: "total", msg: `Valor que não entrou de ${brl(Number(x.valor))} com "Outro motivo": escreva o porquê.` });
  }
  if (r.pagos + r.sangria > r.fundo + dinheiro + 0.009) av.push({ nivel: "erro", campo: "total", msg: `Saiu do caixa ${brl(r.pagos + r.sangria)} (pagamentos + sangria), mais do que havia: ${brl(r.fundo + dinheiro)} (troco + vendas em dinheiro). Confira os valores.` });
  if (r.contado == null) av.push({ nivel: "atencao", campo: "total", msg: `Conte o dinheiro da gaveta: deveria ter ${brl(r.esperado)}.` });
  else if (Math.abs(r.diferenca!) >= 1) {
    const ne = naoEntrouDoDia(dinheiro, c);
    if (r.diferenca! < 0 && ne.daFalta > 0 && ne.faltaSemJustificativa < 1) av.push({ nivel: "atencao", campo: "total", msg: `Quebra de caixa de ${brl(-r.diferenca!)} justificada (${(c.naoEntrou || []).filter((x) => x.daFalta && Number(x.valor) > 0).map((x) => nomeMotivoNaoEntrou(x.motivo).toLowerCase()).join(", ")}). Entra no farol do mês.` });
    else av.push({ nivel: "erro", campo: "total", msg: r.diferenca! < 0 ? `Quebra de caixa: faltam ${brl(-r.diferenca!)} (esperado ${brl(r.esperado)}, contado ${brl(r.contado)}).${ne.daFalta > 0 ? ` Justificado ${brl(ne.daFalta)}; sem justificativa ${brl(ne.faltaSemJustificativa)}.` : " Se souber o motivo, use \"Justificar a falta\"."}` : `Sobra no caixa: ${brl(r.diferenca!)} a mais (esperado ${brl(r.esperado)}, contado ${brl(r.contado)}). Confira se alguma venda em dinheiro ficou sem lançar.` });
  }
  // Troco de abertura deveria ser o que ficou no dia anterior.
  const anterior = fechamentoAnterior(v, historico);
  if (anterior && Math.abs((anterior.caixa!.fundoProximoDia || 0) - r.fundo) >= 1) av.push({ nivel: "atencao", campo: "total", msg: `O troco de abertura (${brl(r.fundo)}) é diferente do que ficou no caixa em ${anterior.data.split("-").reverse().join("/")} (${brl(anterior.caixa!.fundoProximoDia || 0)}).` });
  // Pagamento muito acima do normal da loja (vírgula esquecida?).
  const anteriores = historico.filter((h) => h.tenantId === v.tenantId && h.id !== v.id).flatMap((h) => (h.caixa?.pagamentos || []).map((p) => Number(p.valor) || 0)).filter((x) => x > 0);
  if (anteriores.length >= 5) {
    const base = mediana(anteriores);
    for (const p of c.pagamentos || []) if (Number(p.valor) > base * 8 && Number(p.valor) > 300) av.push({ nivel: "atencao", campo: "total", msg: `Pagamento "${p.descricao}" de ${brl(Number(p.valor))} é bem maior que os pagamentos de caixa de costume (por volta de ${brl(base)}).` });
  }
  if (c.fundoProximoDia != null && r.contado != null && c.fundoProximoDia > r.contado + 0.009) av.push({ nivel: "erro", campo: "total", msg: `O troco para amanhã (${brl(c.fundoProximoDia)}) é maior que o dinheiro contado (${brl(r.contado)}).` });
  return av;
}

export interface Aviso { nivel: "erro" | "atencao"; campo?: FormaVenda | "total" | "data" | "totalPdv"; msg: string; sugestao?: number }

const r2 = (v: number) => Math.round(v * 100) / 100;
export const somaVenda = (valores: VendaDiaria["valores"]) => r2(Object.values(valores || {}).reduce((t, v) => t + (Number(v) || 0), 0));
const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function validarTaxaServicoNaoPaga(entrada: unknown): { taxa?: TaxaServicoNaoPaga; erro?: string } {
  if (entrada == null) return {};
  if (typeof entrada !== "object" || Array.isArray(entrada)) return { erro: "Confira a taxa de serviço não paga." };
  const { valor, justificativa } = entrada as Partial<TaxaServicoNaoPaga>;
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > 10_000_000 || Math.abs(valor - r2(valor)) > 0.000001) {
    return { erro: "Informe um valor válido para a taxa de serviço, com até duas casas decimais." };
  }
  if (valor === 0 && justificativa === "") return {};
  if (valor === 0) return { erro: "Informe o valor da taxa de serviço não paga." };
  if (typeof justificativa !== "string" || !justificativa.trim()) return { erro: "Informe por que a taxa de serviço não foi paga." };
  if (justificativa.length > 500) return { erro: "Use até 500 caracteres na justificativa da taxa de serviço." };
  return { taxa: { valor: r2(valor), justificativa: justificativa.trim() } };
}

export function conferirDiferencaPdv(totalPdv: number | undefined, recebido: number, outrosJustificados = 0, taxaNaoPaga = 0) {
  if (totalPdv == null || !Number.isFinite(totalPdv) || totalPdv <= 0 || !Number.isFinite(recebido)) return undefined;
  const diferenca = r2(totalPdv - recebido);
  const outros = r2(Number(outrosJustificados) || 0);
  const taxaAplicada = r2(Math.min(taxaNaoPaga, Math.max(0, diferenca - outros)));
  const justificado = r2(outros + taxaAplicada);
  const pendente = diferenca === 0 ? 0 : r2(diferenca - justificado);
  return { diferenca, taxaAplicada, justificado, pendente };
}

const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86400000);

/** Converte "1.234,56", "1234.56", "150" em número (ou NaN). */
export function lerValor(texto: string | number | undefined): number {
  if (typeof texto === "number") return texto;
  const t = String(texto ?? "").trim().replace(/\s|R\$/g, "");
  if (!t) return 0;
  // "1.500" e "12.345.678" (ponto de milhar, sem centavos) = mil e quinhentos, não 1,5.
  const normal = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t.replace(/,/g, "");
  return Number(normal);
}

/** Campos em que foi digitado algo que não é valor (ex.: "kk", "1,2,3"). */
export function valoresIlegiveis(campos: Array<{ nome: string; texto: string; campo?: Aviso["campo"] }>): Aviso[] {
  return campos
    .filter((c) => String(c.texto ?? "").trim() && !Number.isFinite(lerValor(c.texto)))
    .map((c) => ({ nivel: "erro" as const, campo: c.campo, msg: `${c.nome}: "${String(c.texto).trim().slice(0, 20)}" não é um valor. Digite só números, por exemplo 1.234,56.` }));
}

/**
 * Confere a digitação antes de salvar. `historico` = outros dias da mesma loja (para saber o "normal").
 */
export function conferirDigitacao(v: Pick<VendaDiaria, "id" | "tenantId" | "data" | "turno" | "valores" | "totalPdv" | "taxaServicoNaoPaga">, historico: VendaDiaria[], hoje: string, justificadoForaDoCaixa = 0): Aviso[] {
  const avisos: Aviso[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data || "")) return [{ nivel: "erro", campo: "data", msg: "Informe a data das vendas." }];
  if (v.data > hoje) avisos.push({ nivel: "erro", campo: "data", msg: "A data está no futuro. Confira o dia." });
  else if (diasEntre(v.data, hoje) > 45) avisos.push({ nivel: "atencao", campo: "data", msg: `Data de ${diasEntre(v.data, hoje)} dias atrás. Confira se é esse dia mesmo.` });
  const outro = conflitoFechamento(v, historico);
  if (outro) avisos.push({ nivel: "erro", campo: "data", msg: `Este dia já foi lançado (${brl(outro.total)}). Edite o lançamento existente em vez de lançar de novo.` });

  const total = somaVenda(v.valores);
  const ilegiveis = FORMAS_VENDA.filter((f) => v.valores?.[f.id] != null && !Number.isFinite(Number(v.valores?.[f.id])));
  for (const f of ilegiveis) avisos.push({ nivel: "erro", campo: f.id, msg: `${f.nome}: o que foi digitado não é um valor. Digite só números, por exemplo 1.234,56.` });
  if (total <= 0 && !ilegiveis.length) avisos.push({ nivel: "erro", campo: "total", msg: "Nenhum valor digitado: preencha quanto a loja vendeu em cada forma de pagamento (dinheiro, PIX, cartões…)." });
  for (const f of FORMAS_VENDA) {
    const x = Number(v.valores?.[f.id]);
    if (!x || !Number.isFinite(x)) continue;
    if (x < 0) { avisos.push({ nivel: "erro", campo: f.id, msg: `${f.nome}: valor negativo.` }); continue; }
    if (Math.round(x * 100) !== x * 100) avisos.push({ nivel: "atencao", campo: f.id, msg: `${f.nome}: mais de 2 casas decimais (${x}).` });
  }
  const conferencia = conferirDiferencaPdv(v.totalPdv, total, justificadoForaDoCaixa, v.taxaServicoNaoPaga?.valor);
  if (conferencia && conferencia.diferenca !== 0) {
    const { justificado, taxaAplicada, pendente: semJustificar } = conferencia;
    const origem = taxaAplicada > 0 ? (justificado > taxaAplicada ? 'na taxa de serviço e em "Valores que não entraram"' : "na taxa de serviço não paga") : 'em "Valores que não entraram"';
    if (justificado > 0 && Math.abs(semJustificar) <= 0.009) avisos.push({ nivel: "atencao", campo: "totalPdv", msg: `O PDV mostra ${brl(Number(v.totalPdv))} e as formas somam ${brl(total)}: a diferença de ${brl(justificado)} está justificada ${origem}.` });
    else avisos.push({ nivel: "erro", campo: "totalPdv", msg: `A soma das formas (${brl(total)}) é diferente do total do PDV/caixa (${brl(Number(v.totalPdv))}): diferença de ${brl(r2(total - Number(v.totalPdv)))}.${justificado > 0 ? ` Justificado ${brl(justificado)}; falta explicar ${brl(semJustificar)}.` : ""}` });
  }

  // "Normal" da loja: últimos 60 dias (pelo menos 3 dias com valor naquela forma).
  const recentes = historico.filter((h) => h.tenantId === v.tenantId && h.id !== v.id && h.data !== v.data && Math.abs(diasEntre(h.data, v.data)) <= 60);
  const compara = (nome: string, campo: Aviso["campo"], x: number, amostras: number[]) => {
    if (!x || amostras.length < 3) return;
    const base = mediana(amostras);
    if (base <= 0) return;
    const perto = (y: number) => Math.abs(y - base) / base <= 0.6;
    if (x > base * 4) {
      const sug = perto(x / 100) ? r2(x / 100) : perto(x / 10) ? r2(x / 10) : undefined;
      avisos.push({ nivel: "atencao", campo, msg: `${nome}: ${brl(x)} está muito acima do normal da loja (por volta de ${brl(base)}).${sug ? ` Você quis dizer ${brl(sug)}?` : " Confira a digitação."}`, sugestao: sug });
    } else if (x < base / 4) {
      const sug = perto(x * 100) ? r2(x * 100) : perto(x * 10) ? r2(x * 10) : undefined;
      avisos.push({ nivel: "atencao", campo, msg: `${nome}: ${brl(x)} está muito abaixo do normal da loja (por volta de ${brl(base)}).${sug ? ` Você quis dizer ${brl(sug)}?` : " Confira a digitação."}`, sugestao: sug });
    }
  };
  for (const f of FORMAS_VENDA) compara(f.nome, f.id, Number(v.valores?.[f.id]) || 0, recentes.map((h) => Number(h.valores?.[f.id]) || 0).filter((n) => n > 0));
  if (!avisos.some((a) => a.campo && a.campo !== "data" && a.campo !== "totalPdv")) compara("Total do dia", "total", total, recentes.map((h) => h.total).filter((n) => n > 0));
  return avisos;
}

export interface MetodoTaxa { id: string; fee: number; prazoDias: number }

/** Próximo dia útil (banco não credita sábado e domingo). */
function diaUtil(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function somaDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface LinhaConferencia { data: string; esperado: number; recebido: number; diferenca: number; status: "ok" | "faltou" | "sobrou" | "a_receber"; origem: string[] }

/**
 * Para cada dia em que o banco deveria creditar: esperado (vendas − taxa, no prazo da forma) × recebido no extrato.
 * `entradasBanco` = entradas importadas do extrato (conciliação) da mesma loja.
 */
export function conferenciaComBanco(vendas: VendaDiaria[], entradasBanco: Array<{ date: string; value: number }>, metodos: MetodoTaxa[], hoje: string, inicio: string, fim: string): LinhaConferencia[] {
  const taxa = (id: FormaVenda) => metodos.find((m) => m.id === id) || (id === "voucher" ? metodos.find((m) => m.id === "voucher") : undefined) || { id, fee: 0, prazoDias: id === "credito" ? 30 : id === "debito" ? 1 : 0 };
  const esperado = new Map<string, { v: number; origem: string[] }>();
  for (const venda of vendas) {
    for (const f of FORMAS_VENDA) {
      if (!f.vaiAoBanco) continue;
      const x = Number(venda.valores?.[f.id]) || 0;
      if (!x) continue;
      const t = taxa(f.id);
      // PIX cai na hora, inclusive sábado e domingo; cartão e vale caem em dia útil.
      const bruto = somaDias(venda.data, Number(t.prazoDias) || 0);
      const dia = f.id === "pix" ? bruto : diaUtil(bruto);
      const liquido = r2(x * (1 - (Number(t.fee) || 0)));
      const e = esperado.get(dia) || { v: 0, origem: [] };
      e.v = r2(e.v + liquido);
      e.origem.push(`${f.nome} de ${venda.data.split("-").reverse().slice(0, 2).join("/")}: ${brl(liquido)}`);
      esperado.set(dia, e);
    }
  }
  const recebido = new Map<string, number>();
  for (const e of entradasBanco) { const d = String(e.date || "").slice(0, 10); recebido.set(d, r2((recebido.get(d) || 0) + (Number(e.value) || 0))); }
  const dias = Array.from(new Set([...esperado.keys()])).filter((d) => d >= inicio && d <= fim).sort();
  return dias.map((d) => {
    const esp = esperado.get(d)?.v || 0;
    const rec = recebido.get(d) || 0;
    const dif = r2(rec - esp);
    const tolerancia = Math.max(5, esp * 0.02);
    const status: LinhaConferencia["status"] = d > hoje ? "a_receber" : Math.abs(dif) <= tolerancia ? "ok" : dif < 0 ? "faltou" : "sobrou";
    return { data: d, esperado: esp, recebido: rec, diferenca: dif, status, origem: esperado.get(d)?.origem || [] };
  });
}

export interface ParteDiaLancado { forma: string; valor: number; diaCredito: string; situacao: "caiu" | "faltou" | "sobrou" | "aguardando_extrato" | "a_receber" }
export interface LinhaDiaLancado {
  data: string;
  /** O que vai ao banco (PIX, débito, crédito e vale, já sem a taxa). */
  lancado: number;
  /** Quanto disso já caiu no extrato (dias do crédito já importados). */
  jaCaiu: number;
  /** Ainda vai cair (prazo não chegou) ou o extrato do dia ainda não foi importado. */
  aReceber: number;
  /** Já caiu − o que já devia ter caído (negativo = faltou). */
  diferenca: number;
  status: "ok" | "em_dia" | "faltou" | "sobrou" | "aguardando_extrato" | "a_receber";
  partes: ParteDiaLancado[];
}

/**
 * Uma linha por dia lançado no fechamento: tudo o que vai ao banco naquele dia, quanto já caiu e quanto falta.
 * Cada forma cai no seu dia de crédito (prazo da forma); o que o banco creditou num dia é repartido entre as vendas
 * que caem nele, na proporção de cada uma. Dia de crédito depois do último dia com extrato importado = aguardando extrato.
 * `vendas` deve trazer todas as vendas da loja (as antigas também caem nos dias de crédito); só os dias entre `inicio` e `fim` viram linha.
 */
export function conferenciaPorDiaLancado(vendas: VendaDiaria[], entradasBanco: Array<{ date: string; value: number }>, metodos: MetodoTaxa[], hoje: string, inicio: string, fim: string): LinhaDiaLancado[] {
  const taxa = (id: FormaVenda) => metodos.find((m) => m.id === id) || { id, fee: 0, prazoDias: id === "credito" ? 30 : id === "debito" ? 1 : 0 };
  const partesPorDia = new Map<string, Array<{ forma: string; valor: number; diaCredito: string }>>();
  const esperadoCredito = new Map<string, number>();
  for (const venda of vendas) {
    for (const f of FORMAS_VENDA) {
      if (!f.vaiAoBanco) continue;
      const x = Number(venda.valores?.[f.id]) || 0;
      if (!x) continue;
      const t = taxa(f.id);
      const bruto = somaDias(venda.data, Number(t.prazoDias) || 0);
      const diaCredito = f.id === "pix" ? bruto : diaUtil(bruto);
      const valor = r2(x * (1 - (Number(t.fee) || 0)));
      esperadoCredito.set(diaCredito, r2((esperadoCredito.get(diaCredito) || 0) + valor));
      const lista = partesPorDia.get(venda.data) || [];
      const mesma = lista.find((p) => p.forma === f.nome && p.diaCredito === diaCredito);
      if (mesma) mesma.valor = r2(mesma.valor + valor); else lista.push({ forma: f.nome, valor, diaCredito });
      partesPorDia.set(venda.data, lista);
    }
  }
  const recebido = new Map<string, number>();
  let ultimoExtrato = "";
  for (const e of entradasBanco) {
    const d = String(e.date || "").slice(0, 10);
    if (!d) continue;
    recebido.set(d, r2((recebido.get(d) || 0) + (Number(e.value) || 0)));
    if (d > ultimoExtrato) ultimoExtrato = d;
  }
  const dias = Array.from(partesPorDia.keys()).filter((d) => d >= inicio && d <= fim).sort();
  return dias.map((data) => {
    let lancado = 0, devido = 0, jaCaiu = 0, aReceber = 0;
    const partes: ParteDiaLancado[] = (partesPorDia.get(data) || []).map((p) => {
      lancado += p.valor;
      if (p.diaCredito > hoje) { aReceber += p.valor; return { ...p, situacao: "a_receber" as const }; }
      if (!ultimoExtrato || p.diaCredito > ultimoExtrato) { aReceber += p.valor; return { ...p, situacao: "aguardando_extrato" as const }; }
      const esp = esperadoCredito.get(p.diaCredito) || p.valor;
      const rec = recebido.get(p.diaCredito) || 0;
      const tolerancia = Math.max(5, esp * 0.02);
      const parte = Math.abs(rec - esp) <= tolerancia ? p.valor : r2(p.valor * (rec / esp));
      devido += p.valor;
      jaCaiu += parte;
      const situacao = Math.abs(rec - esp) <= tolerancia ? "caiu" as const : rec < esp ? "faltou" as const : "sobrou" as const;
      return { ...p, situacao };
    });
    const diferenca = r2(jaCaiu - devido);
    const temFalta = partes.some((p) => p.situacao === "faltou");
    const temSobra = partes.some((p) => p.situacao === "sobrou");
    const status: LinhaDiaLancado["status"] = temFalta ? "faltou"
      : temSobra ? "sobrou"
      : partes.some((p) => p.situacao === "aguardando_extrato") ? "aguardando_extrato"
      : !devido ? "a_receber"
      : aReceber > 0 ? "em_dia" : "ok";
    return { data, lancado: r2(lancado), jaCaiu: r2(jaCaiu), aReceber: r2(aReceber), diferenca, status, partes };
  });
}

// ── Estatísticas das vendas digitadas (por mês) ─────────────────────────────
const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const mesAnteriorDe = (mes: string) => { const d = new Date(`${mes}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

export interface EstatisticasVendas {
  mes: string;
  /** Dias com venda (almoço e jantar do mesmo dia contam como um dia). */
  dias: number;
  diasSemVenda: number;
  total: number;
  media: number;
  mediana: number;
  /** Quanto os dias variam em torno da média (desvio-padrão ÷ média, em %). */
  variacaoPct: number | null;
  melhor?: { data: string; total: number };
  pior?: { data: string; total: number };
  /** Mesmo pedaço do mês anterior (do dia 1 até o último dia lançado neste mês). */
  mesAnterior: { mes: string; total: number; ateDia: number; variacaoPct: number | null };
  porDiaSemana: Array<{ dia: number; nome: string; media: number; dias: number }>;
  porForma: Array<{ id: FormaVenda; nome: string; total: number; pct: number }>;
  delivery: { total: number; pct: number; porPlataforma: Array<{ nome: string; total: number }> };
  caixa: {
    fechamentos: number;
    quebras: number; totalQuebras: number;
    sobras: number; totalSobras: number;
    retiradas: Array<{ motivo: string; total: number }>; totalRetiradas: number;
    pagamentos: Array<{ categoria: string; total: number }>; totalPagamentos: number;
    naoEntrou: number;
  };
}

/** Estatísticas do mês (AAAA-MM) das unidades escolhidas (todas, se não vier a lista). */
export function estatisticasVendas(vendas: VendaDiaria[], mes: string, tenantIds?: string[]): EstatisticasVendas {
  const daUnidade = (v: VendaDiaria) => !tenantIds || tenantIds.includes(v.tenantId);
  const doMes = vendas.filter((v) => daUnidade(v) && String(v.data || "").startsWith(mes));
  const porDia = new Map<string, number>();
  const semVenda = new Set<string>();
  for (const v of doMes) {
    if (v.semVenda) { semVenda.add(v.data); continue; }
    porDia.set(v.data, r2((porDia.get(v.data) || 0) + (Number(v.total) || 0)));
  }
  for (const d of porDia.keys()) semVenda.delete(d);
  const dias = [...porDia.entries()].filter(([, t]) => t > 0).sort((a, b) => a[0].localeCompare(b[0]));
  const totais = dias.map(([, t]) => t);
  const total = r2(totais.reduce((s, t) => s + t, 0));
  const media = totais.length ? r2(total / totais.length) : 0;
  const desvio = totais.length > 1 ? Math.sqrt(totais.reduce((s, t) => s + (t - media) ** 2, 0) / (totais.length - 1)) : 0;
  const melhor = dias.length ? dias.reduce((a, b) => (b[1] > a[1] ? b : a)) : undefined;
  const pior = dias.length ? dias.reduce((a, b) => (b[1] < a[1] ? b : a)) : undefined;
  // Mesmo pedaço do mês anterior.
  const ateDia = dias.length ? Math.max(...dias.map(([d]) => Number(d.slice(8, 10)))) : 0;
  const anterior = mesAnteriorDe(mes);
  const totalAnterior = r2(vendas.filter((v) => daUnidade(v) && !v.semVenda && String(v.data || "").startsWith(anterior) && Number(v.data.slice(8, 10)) <= ateDia).reduce((s, v) => s + (Number(v.total) || 0), 0));
  // Média por dia da semana.
  const semana = DIAS_SEMANA.map((nome, dia) => {
    const xs = dias.filter(([d]) => diaSemana(d) === dia).map(([, t]) => t);
    return { dia, nome, media: xs.length ? r2(xs.reduce((s, t) => s + t, 0) / xs.length) : 0, dias: xs.length };
  });
  // Mix por forma de pagamento e delivery por plataforma.
  const comVenda = doMes.filter((v) => !v.semVenda);
  const porForma = FORMAS_VENDA.map((f) => {
    const t = r2(comVenda.reduce((s, v) => s + (Number(v.valores?.[f.id]) || 0), 0));
    return { id: f.id, nome: f.nome, total: t, pct: total > 0 ? Math.round((t / total) * 1000) / 10 : 0 };
  }).filter((f) => f.total > 0).sort((a, b) => b.total - a.total);
  const totalDelivery = porForma.find((f) => f.id === "delivery")?.total || 0;
  const plataformas = new Map<string, number>();
  for (const v of comVenda) {
    const det = v.deliveryPorPlataforma || {};
    let soma = 0;
    for (const p of PLATAFORMAS_DELIVERY) { const x = Number(det[p]) || 0; if (x > 0) { plataformas.set(p, r2((plataformas.get(p) || 0) + x)); soma += x; } }
    const resto = r2((Number(v.valores?.delivery) || 0) - soma);
    if (resto > 0.009) plataformas.set("Sem plataforma", r2((plataformas.get("Sem plataforma") || 0) + resto));
  }
  // Caixa: quebras, sobras, retiradas por motivo e pagamentos por categoria.
  const comCaixa = doMes.filter((v) => v.caixa);
  let quebras = 0, totalQuebras = 0, sobras = 0, totalSobras = 0, naoEntrou = 0;
  const retiradas = new Map<string, number>();
  const pagamentos = new Map<string, number>();
  for (const v of comCaixa) {
    const r = resumoCaixa(Number(v.valores?.dinheiro) || 0, v.caixa);
    if (r.diferenca != null && r.diferenca <= -1) { quebras++; totalQuebras = r2(totalQuebras - r.diferenca); }
    if (r.diferenca != null && r.diferenca >= 1) { sobras++; totalSobras = r2(totalSobras + r.diferenca); }
    naoEntrou = r2(naoEntrou + naoEntrouDoDia(Number(v.valores?.dinheiro) || 0, v.caixa).total);
    const det = v.caixa!.retiradas?.length ? v.caixa!.retiradas : (Number(v.caixa!.sangria) > 0 ? [{ id: "antiga", valor: Number(v.caixa!.sangria), motivo: "Sangria (sem motivo informado)" }] : []);
    for (const x of det) if (Number(x.valor) > 0) retiradas.set(x.motivo || "Sem motivo", r2((retiradas.get(x.motivo || "Sem motivo") || 0) + Number(x.valor)));
    for (const p of v.caixa!.pagamentos || []) if (Number(p.valor) > 0) pagamentos.set(p.categoria || "Outros", r2((pagamentos.get(p.categoria || "Outros") || 0) + Number(p.valor)));
  }
  const lista = (m: Map<string, number>, chave: "motivo" | "categoria") => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, t]) => ({ [chave]: k, total: t })) as any[];
  return {
    mes, dias: dias.length, diasSemVenda: semVenda.size, total, media,
    mediana: totais.length ? r2(mediana(totais)) : 0,
    variacaoPct: totais.length > 1 && media > 0 ? Math.round((desvio / media) * 1000) / 10 : null,
    melhor: melhor ? { data: melhor[0], total: melhor[1] } : undefined,
    pior: pior ? { data: pior[0], total: pior[1] } : undefined,
    mesAnterior: { mes: anterior, total: totalAnterior, ateDia, variacaoPct: totalAnterior > 0 ? Math.round(((total - totalAnterior) / totalAnterior) * 1000) / 10 : null },
    porDiaSemana: semana,
    porForma,
    delivery: { total: totalDelivery, pct: total > 0 ? Math.round((totalDelivery / total) * 1000) / 10 : 0, porPlataforma: [...plataformas.entries()].sort((a, b) => b[1] - a[1]).map(([nome, t]) => ({ nome, total: t })) },
    caixa: {
      fechamentos: comCaixa.length, quebras, totalQuebras, sobras, totalSobras,
      retiradas: lista(retiradas, "motivo"), totalRetiradas: r2([...retiradas.values()].reduce((s, t) => s + t, 0)),
      pagamentos: lista(pagamentos, "categoria"), totalPagamentos: r2([...pagamentos.values()].reduce((s, t) => s + t, 0)),
      naoEntrou,
    },
  };
}
