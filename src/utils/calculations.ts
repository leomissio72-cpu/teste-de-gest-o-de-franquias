import { isIntercompanyEntry } from "./intercompany";
import { BillItem, DreCalculation, DreParams, PaymentMethod, DreExpenseItem, Business, ManualEntry, FranchiseUnit, RestauranteParams, RestauranteMetrics } from "../types";
import { dreExpenseDefs } from "../data/initialData";

export function isEntryInScope(
  entryTenant: string | undefined,
  currentTenantId: string,
  franchises: FranchiseUnit[] = []
): boolean {
  if (!entryTenant) return true;
  if (currentTenantId === "dono" || currentTenantId === "all" || currentTenantId === "equipe") return true;
  if (entryTenant === currentTenantId) return true;
  if (entryTenant === "dono") return true;

  const unit = franchises.find((f) => f.id === entryTenant);
  if (unit && (unit.businessId === currentTenantId || currentTenantId.startsWith("biz"))) {
    return true;
  }

  return false;
}

// Transporte de pessoas (vale-transporte, passagem, motoboy, entregador) é mão de obra (CMO).
const CMO_RE = /folha|encargo|pro-?labore|pró-?labore|sal[aá]rio|vale transporte|benef[ií]cio|pessoal|m[aã]o de obra|\bcmo\b|transporte|motoboy|entregador|passage[mn]/i;
// Frete e transporte de mercadoria entram no custo da mercadoria (CMV), antes da regra de CMO.
const FRETE_RE = /frete|transportadora|transporte de (mercadoria|insumo|produto)/i;
const CMV_RE = /cmv|insumo|mat[eé]ria|mercadoria|fornecedor|suprimento|ingrediente/i;
const IMPOSTO_RE = /imposto|tribut|contribui/i;

/** Classifica uma despesa real em CMO (mão de obra), CMV (mercadoria) ou imposto. */
/**
 * Grupos escolhidos no Plano de Contas (categoria → CMO, CMV, imposto ou despesa operacional).
 * Quando a pessoa reclassifica uma categoria lá, o DRE e o Analítico passam a usar a escolha dela.
 */
let gruposDoPlano = new Map<string, "cmo" | "cmv" | "imposto" | "outra">();
export function definirGruposDoPlano(itens: Array<{ nome?: string; dreGrupo?: string; ativo?: boolean }> | undefined) {
  const mapa = new Map<string, "cmo" | "cmv" | "imposto" | "outra">();
  for (const i of itens || []) {
    const g = i?.dreGrupo;
    if (!i?.nome || i.ativo === false) continue;
    if (g === "cmo" || g === "cmv" || g === "imposto" || g === "outra") mapa.set(i.nome.trim().toLowerCase(), g);
  }
  gruposDoPlano = mapa;
}

/** Categorias de despesa (as mesmas em Lançamentos e em Contas a Pagar). */
export const CATEGORIAS_DESPESA: Array<{ id: string; name: string }> = [
  { id: "folha", name: "Folha + encargos" },
  { id: "vt", name: "Vale Transporte" },
  { id: "aluguel", name: "Aluguel e IPTU" },
  { id: "luz", name: "Energia elétrica" },
  { id: "agua", name: "Água e esgoto" },
  { id: "internet", name: "Internet / Telefonia" },
  { id: "royalties", name: "Royalties da franquia" },
  { id: "cmv", name: "CMV / Fornecedor" },
  { id: "outros", name: "Outros / Tarifas bancárias" },
];

/** Formas de pagamento (as mesmas em Lançamentos e em Contas a Pagar). */
export const FORMAS_PAGAMENTO: Array<{ v: string; l: string }> = [
  { v: "pix", l: "PIX" },
  { v: "dinheiro", l: "Dinheiro" },
  { v: "debito", l: "Cartão Débito" },
  { v: "credito", l: "Cartão Crédito" },
  { v: "boleto", l: "Boleto Bancário" },
  { v: "transferencia", l: "Transferência / TED" },
];

/** Opções de classificação que a pessoa escolhe em cada despesa. */
export const GRUPOS_DRE: Array<{ v: "" | "cmv" | "cmo" | "outra" | "imposto"; l: string }> = [
  { v: "", l: "Automático (pela categoria)" },
  { v: "cmv", l: "CMV — mercadoria / insumos" },
  { v: "cmo", l: "CMO — mão de obra" },
  { v: "outra", l: "Despesa operacional" },
  { v: "imposto", l: "Imposto" },
];
export const ROTULO_GRUPO: Record<"cmv" | "cmo" | "outra" | "imposto", string> = { cmv: "CMV", cmo: "CMO", outra: "Despesa operacional", imposto: "Imposto" };

// Pela descrição (quando a categoria não diz o grupo): palavras típicas de restaurante.
const sem = (t: string) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const CMV_DESC = /\b(alimentos?|alimentoas|bebidas?|carnes?|frigorific\w*|acougue|laticinios?|hortifruti\w*|frutas?|verduras?|legumes|frios|sorvetes?|gelato|foods?|atacad\w*|embalage\w*|insumos?|ingredientes?|mercadorias?|pescados?|peixes?|aves|ovos|padaria|panifica\w*|cervejas?|refrigerantes?|ambev|coca[- ]?cola|distribuidora|mercearia|supermercado|tortilhas?|queijos?|graos|farinha|oleo|descartaveis|fretes?|transportadoras?)\b/;
const CMO_DESC = /\b(salarios?|folha|freelancers?|freelas?|diarias?|pro[- ]?labore|ferias|rescis\w*|13o|decimo terceiro|inss|fgts|vale transporte|vale refeicao|adiantamento salarial|garcom|garcons|cozinheir\w*|ajudante|extra|motoboys?|entregador\w*|passage(m|ns)|transportes?)\b/;
const IMPOSTO_DESC = /\b(das|simples nacional|darf|iss|issqn|icms|pis|cofins|irpj|csll|gps|tributos?|impostos?)\b/;

export type GrupoDre = "cmo" | "cmv" | "imposto" | "outra";
export type OrigemGrupo = "escolhido" | "plano" | "categoria" | "descricao" | "padrao";

/** Grupo da despesa e de onde ele veio (para mostrar na tela por que é CMV/CMO). */
export function explicarClassificacao(entry: Pick<ManualEntry, "catId" | "catName"> & { dreGrupo?: string; desc?: string }): { grupo: GrupoDre; origem: OrigemGrupo; motivo: string } {
  // A escolha feita na própria despesa vale primeiro.
  if (entry.dreGrupo === "cmv" || entry.dreGrupo === "cmo" || entry.dreGrupo === "imposto" || entry.dreGrupo === "outra") return { grupo: entry.dreGrupo, origem: "escolhido", motivo: "escolhido na despesa" };
  const id = entry.catId || "";
  const name = entry.catName || "";
  const doPlano = gruposDoPlano.get(name.trim().toLowerCase());
  if (doPlano) return { grupo: doPlano, origem: "plano", motivo: `Plano de Contas: “${name}”` };
  if (id === "folha" || id === "vt") return { grupo: "cmo", origem: "categoria", motivo: `categoria “${name || id}”` };
  if (FRETE_RE.test(name)) return { grupo: "cmv", origem: "categoria", motivo: `categoria “${name}” (frete entra no custo da mercadoria)` };
  if (CMO_RE.test(name)) return { grupo: "cmo", origem: "categoria", motivo: `categoria “${name || id}”` };
  if (id === "cmv" || CMV_RE.test(name)) return { grupo: "cmv", origem: "categoria", motivo: `categoria “${name || id}”` };
  if (IMPOSTO_RE.test(name)) return { grupo: "imposto", origem: "categoria", motivo: `categoria “${name}”` };
  const d = sem(entry.desc || "");
  const m1 = d.match(CMV_DESC); if (m1) return { grupo: "cmv", origem: "descricao", motivo: `descrição: “${m1[0]}”` };
  const m2 = d.match(CMO_DESC); if (m2) return { grupo: "cmo", origem: "descricao", motivo: `descrição: “${m2[0]}”` };
  const m3 = d.match(IMPOSTO_DESC); if (m3) return { grupo: "imposto", origem: "descricao", motivo: `descrição: “${m3[0]}”` };
  return { grupo: "outra", origem: "padrao", motivo: "sem palavra de CMV/CMO na categoria ou descrição" };
}

export function classifyExpense(entry: Pick<ManualEntry, "catId" | "catName"> & { dreGrupo?: string; desc?: string }): GrupoDre {
  return explicarClassificacao(entry).grupo;
}

/** Uma linha da composição: quanto de cada categoria caiu em CMO, CMV, imposto ou despesa operacional. */
export interface LinhaComposicao {
  chave: string;
  /** Nome da categoria; “· pela descrição” quando foi a descrição que decidiu o grupo. */
  nome: string;
  grupo: GrupoDre;
  origem: OrigemGrupo;
  total: number;
  qtd: number;
  /** Palavras da descrição que decidiram o grupo (só quando origem = descrição). */
  palavras: string[];
}

export interface ComposicaoCustos {
  totais: Record<GrupoDre, number>;
  total: number;
  linhas: Record<GrupoDre, LinhaComposicao[]>;
  /** Despesas que ficaram em “despesa operacional” só porque nada indicou outro grupo. */
  semRegra: { total: number; qtd: number };
  /** Juros, empréstimos, financiamentos, IOF, depreciação: ficam fora do EBITDA. */
  financeiras: number;
}

const FINANCEIRA_RE = /\bjuros\b|empr[eé]stimo|financiamento|\biof\b|deprecia|amortiza/i;

/**
 * CMO, CMV, impostos e despesas operacionais REAIS do período, com a lista de categorias que formam cada um.
 * Usa a mesma regra do DRE e do Analítico (escolha na despesa → Plano de Contas → categoria → descrição).
 */
export function composicaoCustos(
  despesas: Array<Pick<ManualEntry, "catId" | "catName"> & { value?: number | string; dreGrupo?: string; desc?: string }>
): ComposicaoCustos {
  const totais: Record<GrupoDre, number> = { cmo: 0, cmv: 0, imposto: 0, outra: 0 };
  const linhas: Record<GrupoDre, LinhaComposicao[]> = { cmo: [], cmv: [], imposto: [], outra: [] };
  const mapa = new Map<string, LinhaComposicao>();
  let semRegraTotal = 0;
  let semRegraQtd = 0;
  let financeiras = 0;
  for (const d of despesas || []) {
    const v = Number(d?.value) || 0;
    if (!v) continue;
    const c = explicarClassificacao(d);
    totais[c.grupo] += v;
    const cat = String(d.catName || "").trim() || "Sem categoria";
    const sufixo = c.origem === "descricao" ? " · pela descrição" : c.origem === "escolhido" ? " · escolhido na despesa" : "";
    const nome = cat + sufixo;
    const k = `${c.grupo}|${nome.toLowerCase()}`;
    const linha = mapa.get(k) || { chave: k, nome, grupo: c.grupo, origem: c.origem, total: 0, qtd: 0, palavras: [] };
    linha.total += v;
    linha.qtd += 1;
    if (c.origem === "descricao") {
      const palavra = c.motivo.match(/“(.+)”/)?.[1];
      if (palavra && !linha.palavras.includes(palavra) && linha.palavras.length < 4) linha.palavras.push(palavra);
    }
    mapa.set(k, linha);
    if (c.origem === "padrao") { semRegraTotal += v; semRegraQtd += 1; }
    if (c.grupo === "outra" && FINANCEIRA_RE.test(`${d.catName || ""} ${d.desc || ""}`)) financeiras += v;
  }
  for (const l of mapa.values()) linhas[l.grupo].push(l);
  (Object.keys(linhas) as GrupoDre[]).forEach((g) => linhas[g].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome)));
  const total = totais.cmo + totais.cmv + totais.imposto + totais.outra;
  return { totais, total, linhas, semRegra: { total: semRegraTotal, qtd: semRegraQtd }, financeiras };
}

/**
 * Indicadores de restaurante com valores REAIS (antes eram faturamento × meta).
 * EBITDA = receita − impostos − CMV − CMO − despesas operacionais (sem juros, empréstimos e depreciação).
 */
export function indicadoresCustoReal(
  dre: Pick<DreCalculation, "fatBruta" | "receitaLiquida" | "lucroLiquido" | "margemLiquida">,
  comp: ComposicaoCustos,
  params: RestauranteParams
) {
  const fat = Number(dre.fatBruta) || 0;
  const pct = (v: number) => (fat > 0 ? (v / fat) * 100 : 0);
  const cmo = comp.totais.cmo;
  const cmv = comp.totais.cmv;
  const operacionais = Math.max(0, comp.totais.outra - comp.financeiras);
  const ebitda = (Number(dre.receitaLiquida) || 0) - cmv - cmo - operacionais;
  const cmoPct = pct(cmo);
  const cmvPct = pct(cmv);
  return {
    faturamento: fat,
    cmo,
    cmoPct,
    cmoMeta: Number(params?.cmoMeta) || 0,
    cmoAcimaDaMeta: fat > 0 && cmoPct > (Number(params?.cmoMeta) || 0),
    cmv,
    cmvPct,
    cmvMeta: Number(params?.cmvMeta) || 0,
    cmvAcimaDaMeta: fat > 0 && cmvPct > (Number(params?.cmvMeta) || 0),
    primeCost: cmo + cmv,
    primeCostPct: pct(cmo + cmv),
    operacionais,
    financeiras: comp.financeiras,
    ebitda,
    ebitdaPct: pct(ebitda),
    lucroLiquido: Number(dre.lucroLiquido) || 0,
    margemLiquida: (Number(dre.margemLiquida) || 0) * 100,
  };
}

export type RealFinancialsFull = { faturamento: number; despesas: number; count: number; lucroReal: number; cmo: number; cmv: number; impostos: number };

export function getUnitRealFinancials(
  unitId: string,
  manualEntries: ManualEntry[] | undefined,
  dateFilter?: { years?: number[]; months?: number[]; days?: number[]; inicio?: string; fim?: string }
): RealFinancialsFull {
  if (!manualEntries || manualEntries.length === 0) {
    return { faturamento: 0, despesas: 0, count: 0, lucroReal: 0, cmo: 0, cmv: 0, impostos: 0 };
  }

  let faturamento = 0;
  let despesas = 0;
  let count = 0;
  let cmo = 0;
  let cmv = 0;
  let impostos = 0;

  for (const entry of manualEntries) {
    if (entry.tenant !== unitId) continue;
    if (entry.isIntercompany || entry.excludedFromDre || entry.catId === "intercompany") continue;

    if (dateFilter && entry.date) {
      const parts = entry.date.split("-");
      if (dateFilter.inicio || dateFilter.fim) {
        const dia = entry.date.slice(0, 10);
        if (dateFilter.inicio && dia < dateFilter.inicio) continue;
        if (dateFilter.fim && dia > dateFilter.fim) continue;
      } else if (parts.length >= 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const d = parseInt(parts[2], 10);
        if (dateFilter.years?.length && !dateFilter.years.includes(y)) continue;
        if (dateFilter.months?.length && !dateFilter.months.includes(m)) continue;
        if (dateFilter.days?.length && !dateFilter.days.includes(d)) continue;
      }
    }

    // Transferência entre empresas é só registro: não é receita nem despesa.
    if (isIntercompanyEntry(entry)) continue;
    const val = Number(entry.value) || 0;
    if (entry.type === "entrada") {
      faturamento += val;
      count++;
    } else if (entry.type === "despesa") {
      despesas += val;
      count++;
      const kind = classifyExpense(entry);
      if (kind === "cmo") cmo += val;
      else if (kind === "cmv") cmv += val;
      else if (kind === "imposto") impostos += val;
    }
  }

  return { faturamento, despesas, count, lucroReal: faturamento - despesas, cmo, cmv, impostos };
}

export function getScopeRealFinancials(
  scopeTenantId: string,
  franchises: FranchiseUnit[] = [],
  manualEntries: ManualEntry[] | undefined,
  dateFilter?: { years?: number[]; months?: number[]; days?: number[]; inicio?: string; fim?: string }
): RealFinancialsFull {
  if (!manualEntries || manualEntries.length === 0) {
    return { faturamento: 0, despesas: 0, count: 0, lucroReal: 0, cmo: 0, cmv: 0, impostos: 0 };
  }

  let faturamento = 0;
  let despesas = 0;
  let count = 0;
  let cmo = 0;
  let cmv = 0;
  let impostos = 0;

  for (const entry of manualEntries) {
    if (!isEntryInScope(entry.tenant, scopeTenantId, franchises)) continue;
    if (entry.isIntercompany || entry.excludedFromDre || entry.catId === "intercompany") continue;

    if (dateFilter && entry.date) {
      const parts = entry.date.split("-");
      if (dateFilter.inicio || dateFilter.fim) {
        const dia = entry.date.slice(0, 10);
        if (dateFilter.inicio && dia < dateFilter.inicio) continue;
        if (dateFilter.fim && dia > dateFilter.fim) continue;
      } else if (parts.length >= 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const d = parseInt(parts[2], 10);
        if (dateFilter.years?.length && !dateFilter.years.includes(y)) continue;
        if (dateFilter.months?.length && !dateFilter.months.includes(m)) continue;
        if (dateFilter.days?.length && !dateFilter.days.includes(d)) continue;
      }
    }

    // Transferência entre empresas é só registro: não é receita nem despesa.
    if (isIntercompanyEntry(entry)) continue;
    const val = Number(entry.value) || 0;
    if (entry.type === "entrada") {
      faturamento += val;
      count++;
    } else if (entry.type === "despesa") {
      despesas += val;
      count++;
      const kind = classifyExpense(entry);
      if (kind === "cmo") cmo += val;
      else if (kind === "cmv") cmv += val;
      else if (kind === "imposto") impostos += val;
    }
  }

  return { faturamento, despesas, count, lucroReal: faturamento - despesas, cmo, cmv, impostos };
}

export const formatBrl = (n: number | string): string => {
  const num = Number(n) || 0;
  return "R$ " + num.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

export const formatBrl2 = (n: number | string): string => {
  const num = Number(n) || 0;
  return "R$ " + num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const formatPct = (n: number | string): string => {
  const num = Number(n) || 0;
  return (num * 100).toFixed(1).replace(".", ",") + "%";
};

export const formatPct2 = (n: number | string): string => {
  const num = Number(n) || 0;
  return (num * 100).toFixed(2).replace(".", ",") + "%";
};

export type BillDueStatus = "paid" | "overdue" | "today" | "soon" | "scheduled";

function dateOnly(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function parseVencimentoDate(vencimentoStr: string): Date {
  if (!vencimentoStr) return new Date();
  const clean = String(vencimentoStr).trim();
  if (clean.includes("/")) {
    const parts = clean.split("/").map(Number);
    if (parts.length >= 3) {
      if (parts[0] > 1000) {
        // YYYY/MM/DD
        return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
      } else {
        // DD/MM/YYYY
        return new Date(parts[2], (parts[1] || 1) - 1, parts[0] || 1);
      }
    }
  } else if (clean.includes("-")) {
    const parts = clean.split("-").map(Number);
    if (parts.length >= 3) {
      if (parts[0] > 1000) {
        // YYYY-MM-DD
        return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
      } else {
        // DD-MM-YYYY
        return new Date(parts[2], (parts[1] || 1) - 1, parts[0] || 1);
      }
    }
  }
  const parsed = new Date(clean);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function getBillDaysUntilDue(bill: Pick<BillItem, "vencimento">, referenceDate = new Date()): number {
  const dueDate = parseVencimentoDate(bill.vencimento);
  return Math.round((dateOnly(dueDate).getTime() - dateOnly(referenceDate).getTime()) / 86400000);
}

export function getBillDueStatus(bill: BillItem, referenceDate = new Date()): BillDueStatus {
  if (bill.status === "paid") return "paid";
  const days = getBillDaysUntilDue(bill, referenceDate);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "soon";
  return "scheduled";
}

export function isWeekend(date: Date): boolean {
  const wd = date.getDay();
  return wd === 0 || wd === 6;
}

export function addBusinessDays(date: Date, days: number): Date {
  const d = new Date(date);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (!isWeekend(d)) added++;
  }
  return d;
}

export function nextBusinessDay(date: Date): Date {
  const d = new Date(date);
  while (isWeekend(d)) d.setDate(d.getDate() + 1);
  return d;
}

export function calculateSettlement(method: PaymentMethod, saleDate?: Date, installments: number = 1) {
  const now = saleDate ? new Date(saleDate) : new Date();
  const baseDias = method.prazoDias;

  const afterCutoff = now.getHours() >= method.cutoffHour;
  let start = new Date(now);
  if (afterCutoff) start = addBusinessDays(start, 1);
  if (isWeekend(start)) start = nextBusinessDay(start);

  if (baseDias === 0 && !afterCutoff && !isWeekend(start)) {
    return { date: start, label: "D+0 (hoje)", sameDay: true };
  }

  const settlement = addBusinessDays(start, baseDias || 1);
  const diff = Math.round((settlement.getTime() - new Date().getTime()) / 86400000);
  const label = diff <= 0 ? "D+0" : "D+" + diff;
  return { date: settlement, label, sameDay: diff === 0 };
}

export function calculateDre(
  fatBruta: number,
  params: DreParams,
  customRoyalties?: number,
  business?: Business
): DreCalculation {
  const safeParams = params || {
    impostos: 0.08,
    cmv: 0.30,
    fees: 0.025,
    discount: 0.015,
    despesas: {}
  };

  const desconto = fatBruta * (safeParams.discount || 0);
  const receitaAjustada = fatBruta - desconto;
  const impostos = receitaAjustada * safeParams.impostos;
  const receitaLiquida = receitaAjustada - impostos;
  const cmv = receitaAjustada * safeParams.cmv;
  const taxasNegocio = receitaAjustada * (safeParams.fees || 0);
  const lucroBruto = receitaLiquida - cmv - taxasNegocio;

  const despMap = { ...safeParams.despesas };
  if (customRoyalties !== undefined) {
    despMap["royalties"] = customRoyalties;
  } else if (business?.royalty !== undefined && business.royaltyType !== "fixed") {
    despMap["royalties"] = business.royalty;
  }

  const despesas: DreExpenseItem[] = dreExpenseDefs.map((e) => {
    if (e.id === "royalties" && business?.royaltyType === "fixed") {
      const fixedVal = business.royalty ?? 0;
      return {
        ...e,
        pct: receitaAjustada > 0 ? fixedVal / receitaAjustada : 0,
        value: fixedVal,
      };
    }
    const rate = despMap[e.id] ?? e.pct;
    return {
      ...e,
      pct: rate,
      value: receitaAjustada * rate,
    };
  });

  const totalDesp = despesas.reduce((s, e) => s + e.value, 0);
  const lucroLiquido = lucroBruto - totalDesp;

  return {
    fatBruta,
    desconto,
    receitaAjustada,
    impostos,
    receitaLiquida,
    cmv,
    taxasNegocio,
    lucroBruto,
    despesas,
    totalDesp,
    lucroLiquido,
    margemBruta: fatBruta ? lucroBruto / fatBruta : 0,
    margemLiquida: fatBruta ? lucroLiquido / fatBruta : 0,
    despRatio: fatBruta ? (totalDesp + taxasNegocio) / fatBruta : 0,
    params: safeParams,
  };
}

export type RealFinancials = { faturamento: number; despesas: number; count: number; lucroReal: number };

/**
 * Resultado da unidade para os painéis (Início, Analítico, Rede).
 * Quando a unidade tem lançamentos reais no período, o lucro é o apurado:
 * receitas reais menos despesas reais — a mesma regra da tela de DRE.
 * Os percentuais parametrizados só valem como projeção para unidades
 * que ainda não têm lançamentos.
 */
export function calculateUnitDre(
  fatBruta: number,
  params: DreParams,
  customRoyalties: number | undefined,
  real?: RealFinancials
): DreCalculation {
  const projected = calculateDre(fatBruta, params, customRoyalties);
  if (!real || real.count === 0) return projected;

  const fat = real.faturamento;
  const totalDesp = real.despesas;
  const lucroLiquido = fat - totalDesp;
  return {
    ...projected,
    fatBruta: fat,
    desconto: 0,
    receitaAjustada: fat,
    impostos: 0,
    receitaLiquida: fat,
    cmv: 0,
    taxasNegocio: 0,
    lucroBruto: fat,
    despesas: [],
    totalDesp,
    lucroLiquido,
    margemBruta: fat ? 1 : 0,
    margemLiquida: fat ? lucroLiquido / fat : 0,
    despRatio: fat ? totalDesp / fat : 0,
  };
}

export function generateDailyRevenue(baseMonthly: number, days: number = 30, seedBase: number = 42) {
  const arr: Array<{ date: Date; label: string; value: number }> = [];
  let seed = seedBase;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const wd = d.getDay();
    const weekend = wd === 0 || wd === 6 ? 1.22 : 1;
    const fri = wd === 5 ? 1.08 : 1;
    const noise = 0.78 + rand() * 0.44;
    const value = Math.round((baseMonthly / days) * weekend * fri * noise);
    arr.push({
      date: new Date(d),
      label: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value,
    });
  }
  return arr;
}

export function generateMonthlyRevenue(baseMonthly: number, months: number = 12, seedBase: number = 7) {
  const arr: Array<{ month: Date; label: string; value: number }> = [];
  let seed = seedBase;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  for (let i = months - 1; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i, 1);
    const growth = 1 + (months - 1 - i) * 0.012;
    const noise = 0.90 + rand() * 0.20;
    const value = Math.round(baseMonthly * growth * noise);
    arr.push({
      month: new Date(d),
      label: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      value,
    });
  }
  return arr;
}

export function getBusinessDaysInMonth(year?: number, monthZeroIndexed?: number): {
  totalDays: number;
  businessDays: number;
  monthName: string;
  year: number;
  monthIndex: number;
} {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = monthZeroIndexed ?? now.getMonth();

  const monthNames = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  const totalDays = new Date(y, m + 1, 0).getDate();
  let businessDays = 0;

  for (let day = 1; day <= totalDays; day++) {
    const d = new Date(y, m, day);
    const dayOfWeek = d.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      businessDays++;
    }
  }

  return {
    totalDays,
    businessDays,
    monthName: monthNames[m],
    year: y,
    monthIndex: m,
  };
}

export function getBusinessDaysRange(startDate: Date, businessDaysCount: number): {
  startDateStr: string;
  endDateStr: string;
  formattedRange: string;
} {
  if (businessDaysCount <= 0) {
    const sStr = startDate.toLocaleDateString("pt-BR");
    return { startDateStr: sStr, endDateStr: sStr, formattedRange: sStr };
  }

  let count = 0;
  const curr = new Date(startDate);
  while (isWeekend(curr)) {
    curr.setDate(curr.getDate() + 1);
  }
  const startStr = curr.toLocaleDateString("pt-BR");

  const end = new Date(curr);
  while (count < businessDaysCount - 1) {
    end.setDate(end.getDate() + 1);
    if (!isWeekend(end)) {
      count++;
    }
  }
  const endStr = end.toLocaleDateString("pt-BR");

  return {
    startDateStr: startStr,
    endDateStr: endStr,
    formattedRange: `${startStr} a ${endStr}`,
  };
}


// ─── Métricas de Restaurante ─────────────────────────────────────────────────

// RestauranteParams, RestauranteMetrics, DreCalculation already imported above

export function calcRestauranteMetrics(
  dreCalc: DreCalculation,
  params: RestauranteParams,
  composicao?: ComposicaoCustos
): RestauranteMetrics {
  // Com a composição real das despesas, usa os valores lançados (e não faturamento × meta).
  if (composicao) {
    const r = indicadoresCustoReal(dreCalc, composicao, params);
    return { faturamento: r.faturamento, cmo: r.cmo, cmoPct: r.cmoPct, cmv: r.cmv, cmvPct: r.cmvPct, ebitda: r.ebitda, ebitdaPct: r.ebitdaPct, lucroLiquido: r.lucroLiquido, margemLiquida: r.margemLiquida };
  }
  const fat = dreCalc.fatBruta;
  const cmo = fat * (params.cmoMeta / 100);
  const cmv = fat * (params.cmvMeta / 100);

  // EBITDA = Lucro líquido + depreciação (não mapeada) + amortização + juros
  // Aproximação: usamos lucro líquido + despesas financeiras (que estão dentro de despesas do DRE)
  // Para simplificar: EBITDA ≈ lucroLiquido + totalDesp (re-adiciona deprec. e amort. implícitas)
  // Fórmula prática: EBITDA = ReceitaLíquida - CMV - MO - DespasOperacionais (sem deprec.)
  const ebitda = dreCalc.receitaLiquida - cmv - cmo - dreCalc.taxasNegocio;
  const ebitdaPct = fat > 0 ? (ebitda / fat) * 100 : 0;

  return {
    faturamento: fat,
    cmo,
    cmoPct: params.cmoMeta,
    cmv,
    cmvPct: params.cmvMeta,
    ebitda,
    ebitdaPct,
    lucroLiquido: dreCalc.lucroLiquido,
    margemLiquida: dreCalc.margemLiquida * 100,
  };
}
