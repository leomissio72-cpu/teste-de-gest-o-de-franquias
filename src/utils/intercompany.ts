import type { ConciliationItem, IntercompanyRule, ManualEntry } from "../types";

export interface IntercompanyMatchContext {
  tenantId: string;
  businessId?: string;
}

export function normalizeIntercompanyText(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function compact(value: unknown): string {
  return normalizeIntercompanyText(value).replace(/[^a-z0-9]/g, "");
}

function matchesIdentifier(values: string[] | undefined, field: unknown): boolean {
  const id = compact(field);
  return Boolean(id && values?.some(value => compact(value) === id));
}

function words(value: unknown): string {
  return normalizeIntercompanyText(value).replace(/[^a-z0-9]+/g, " ").trim();
}

/** Item comparado com as regras: linha do extrato (numericValue) ou lançamento (type entrada/despesa). */
export type ItemRegraIntercompany = Pick<ConciliationItem, "desc" | "counterpartyDocument" | "sourceAccount" | "destinationAccount">
  & Partial<Pick<ConciliationItem, "numericValue">>
  & { type?: string };

/** Entrada (dinheiro que chega) ou saída, pelo tipo do lançamento ou pelo sinal do valor do extrato. */
export function direcaoDoItem(item: ItemRegraIntercompany): "entrada" | "saida" | undefined {
  const tipo = String(item?.type || "").toLowerCase();
  if (tipo === "entrada" || tipo === "receita" || tipo === "credito") return "entrada";
  if (tipo === "despesa" || tipo === "saida" || tipo === "debito") return "saida";
  const valor = Number(item?.numericValue);
  if (valor > 0) return "entrada";
  if (valor < 0) return "saida";
  return undefined;
}

export function ruleMatchesItem(
  rule: IntercompanyRule,
  item: ItemRegraIntercompany,
  context: IntercompanyMatchContext,
): boolean {
  if (!rule.active) return false;
  if (rule.scope === "empresa" && (!rule.businessId || rule.businessId !== context.businessId)) return false;
  if (rule.scope === "unidade" && (!rule.tenantId || rule.tenantId !== context.tenantId)) return false;
  // Regra só de entradas (ou só de saídas): sem saber a direção, não marca.
  if (rule.direcao && direcaoDoItem(item) !== rule.direcao) return false;

  const description = " " + words(item.desc) + " ";
  const termMatches = rule.terms?.some(value => {
    const term = words(value);
    return Boolean(term && description.includes(" " + term + " "));
  });
  const amount = item.numericValue ?? 0;
  const counterparty = amount < 0 ? item.destinationAccount : amount > 0 ? item.sourceAccount : undefined;
  return Boolean(termMatches)
    || matchesIdentifier(rule.counterpartyDocuments, item.counterpartyDocument)
    || matchesIdentifier(rule.counterpartyAccounts, counterparty);
}

export function findIntercompanyRule(
  item: ItemRegraIntercompany,
  rules: IntercompanyRule[] = [],
  context: IntercompanyMatchContext,
): IntercompanyRule | undefined {
  return rules.find((rule) => ruleMatchesItem(rule, item, context));
}

export function classifyIntercompanyItem(
  item: ConciliationItem,
  rules: IntercompanyRule[] = [],
  context: IntercompanyMatchContext,
): ConciliationItem {
  const rule = findIntercompanyRule(item, rules, context);
  if (!rule) return item;
  return {
    ...item,
    isIntercompany: true,
    intercompanyRuleId: rule.id,
    intercompanyReason: `Regra "${rule.name}"`,
    categoria: "Transferência entre empresas",
    match: "Marcada para não entrar no DRE",
    label: "Intercompany",
    tone: "amber",
    toDre: false,
  };
}

export function isIntercompanyEntry(entry: Pick<ManualEntry, "isIntercompany" | "excludedFromDre" | "catId" | "catName">): boolean {
  return Boolean(
    entry.isIntercompany
    || entry.excludedFromDre
    || entry.catId === "intercompany"
    || normalizeIntercompanyText(entry.catName) === "transferencia entre empresas",
  );
}
