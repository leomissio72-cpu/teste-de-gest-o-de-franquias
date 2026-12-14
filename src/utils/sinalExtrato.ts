/** Leitura do valor de uma linha de extrato COM o sinal certo: entrada (+) ou saída (−). */

export const textoChave = (v: unknown) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

/** "1.234,56", "-50,00", "(50,00)", "50,00-", "50,00 D" (débito), "50,00 C" (crédito). */
export function lerNumeroExtrato(value: unknown): number {
  const bruto = String(value ?? "").replace(/R\$|\s/g, "").trim();
  if (!bruto) return 0;
  const negativoPorMarca = /^\(.*\)$/.test(bruto) || /-$/.test(bruto) || /d$/i.test(bruto);
  const limpo = bruto.replace(/^\(|\)$/g, "").replace(/[dc]$/i, "").replace(/-$/, "");
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo.replace(/,/g, "");
  const n = Number(normalizado.replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(n)) return 0;
  return negativoPorMarca ? -Math.abs(n) : n;
}

const DEBITO_NA_DESCRICAO = /^(pix\s*(enviado|env|pagamento|pgto)|pagamento|pagto|pgto|pag\s|compra|debito|deb\s|tarifa|tar\s|saque|transf\w*\s*(enviada|env|para)|ted\s*(env|enviada)|doc\s*(env|enviado)|boleto|iof|juros|encargos|cesta|anuidade)/;
const SO_DEBITO = /^(d|deb|debito|debit|saida|saidas|pagamento|despesa)/;
const SO_CREDITO = /^(c|cred|credito|credit|entrada|entradas|recebimento|receita)/;

/**
 * Valor com sinal. Regras (da mais segura para a menos):
 * 1. colunas separadas de entrada/crédito e saída/débito → crédito − débito;
 * 2. o número já traz o sinal (ou o arquivo é OFX, que é sempre assinado) → vale o que veio;
 * 3. a coluna do valor se chama "saída/débito" ou "entrada/crédito";
 * 4. uma coluna de tipo/natureza (D/C, Débito/Crédito) diz qual é;
 * 5. só se não houver nenhuma pista: a descrição COMEÇA com palavra de pagamento. Nunca "contém": "PIX recebido - pagamento" é entrada.
 */
/** Coluna que não é de valor, mesmo tendo "crédito"/"débito" no nome (data, saldo, tipo D/C). */
const NAO_E_VALOR = /data|date|saldo|balance|tipo|natureza|historico|descricao/;
const ehCred = (k: string) => /(entrada|credito|credit|recebid)/.test(k) && !/(saida|debito|debit)/.test(k) && !NAO_E_VALOR.test(k);
const ehDeb = (k: string) => /(saida|debito|debit|pago|pagament)/.test(k) && !/(entrada|credito|credit)/.test(k) && !NAO_E_VALOR.test(k);

export function valorAssinadoDaLinha(row: Record<string, unknown>, assinado = false): number {
  const entradas = Object.entries(row);
  const chave = (k: string) => textoChave(k);
  // Colunas separadas ("Crédito (R$)" / "Débito (R$)", "Valor Entrada" / "Valor Saída"...).
  const colCred = entradas.find(([k]) => ehCred(chave(k)));
  const colDeb = entradas.find(([k]) => ehDeb(chave(k)));
  if (colCred && colDeb) return Math.abs(lerNumeroExtrato(colCred[1])) - Math.abs(lerNumeroExtrato(colDeb[1]));
  const col = entradas.find(([k]) => /(valor|amount|montante|quantia|importancia)/.test(chave(k)) && !/(saldo|data|date)/.test(chave(k)))
    || entradas.find(([k]) => (ehCred(chave(k)) || ehDeb(chave(k))))
    || entradas.find(([k]) => chave(k).includes("total") && !/saldo/.test(chave(k)));
  const n = lerNumeroExtrato(col?.[1]);
  if (n < 0 || n === 0) return n;
  if (assinado) return n;
  const nomeCol = col ? chave(col[0]) : "";
  if (/saida|debito|debit/.test(nomeCol)) return -n;
  if (/entrada|credito|credit/.test(nomeCol)) return n;
  const tipo = entradas.find(([k]) => /^(tipo|natureza|dc$|cd$|movimento|movimentacao|operacao|sinal|debitocredito|creditodebito|debcred|creddeb|debcre|credeb|tipodelancamento|tipolancamento)/.test(chave(k)));
  if (tipo) {
    const t = textoChave(tipo[1]);
    if (SO_DEBITO.test(t)) return -n;
    if (SO_CREDITO.test(t)) return n;
  }
  // Coluna de texto (nunca a de data, ex.: "Data Lançamento").
  const descTexto = String(entradas.find(([k]) => /descricao|historico|desc|memo|nome|lancamento/.test(chave(k)) && !/^(data|dt)/.test(chave(k)))?.[1] ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  return DEBITO_NA_DESCRICAO.test(descTexto) ? -n : n;
}

/** Uniformiza apenas a escrita; mantém todas as palavras e números do histórico. */
function descricaoComparavel(valor: string | undefined): string {
  return (valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Valor da conta em centavos, aceitando número (490) ou texto ("490,00" / "R$ 1.234,56"). */
function centavosDaConta(v: unknown): number {
  const n = typeof v === "number" ? v : lerNumeroExtrato(v);
  return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) : NaN;
}

function mesmoTitulo(valor: number, valorTitulo: unknown, descricao: string, descricaoTitulo?: string): boolean {
  const centavos = Math.round(Math.abs(valor) * 100);
  const esperado = centavosDaConta(valorTitulo);
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos !== esperado) return false;
  const nome = descricaoComparavel(descricao);
  return nome !== "" && nome === descricaoComparavel(descricaoTitulo);
}

export function contaCompativel(item: { valor: number; desc: string; counterpartyName?: string }, conta: { value: unknown; desc?: string; favorecido?: string; payMethod?: string }): boolean {
  if (item.valor >= 0 || !mesmoTitulo(item.valor, conta.value, item.desc, conta.desc)) return false;
  const esperado = descricaoComparavel(conta.favorecido);
  if (!esperado) return !/boleto/i.test(conta.payMethod || "");
  return descricaoComparavel(item.counterpartyName?.trim() || item.desc) === esperado;
}

export function recebimentoCompativel(item: { valor: number; desc: string }, conta: { valor: number; descricao?: string; cliente: string }): boolean {
  return item.valor > 0 && mesmoTitulo(item.valor, conta.valor, item.desc, conta.descricao?.trim() || conta.cliente);
}

/** Palavras que aparecem em qualquer extrato e não identificam ninguém. */
const PALAVRAS_GENERICAS = new Set(["pix", "bco", "ref", "nfe", "sao", "dos", "das", "rua", "env", "rec", "pgt", "deb", "cred", "tar", "sal", "ltd", "ted", "doc", "pagamento", "pagto", "pgto", "pag", "boleto", "enviado", "enviada", "recebido", "recebida", "transf", "transferencia", "compra", "debito", "credito", "conta", "ltda", "eireli", "epp", "mei", "com", "para", "cartao", "banco", "tarifa", "nota", "fiscal", "parcela", "mensalidade", "servico", "servicos", "pagamentos", "titulo", "cobranca", "liquidacao", "sispag", "fornecedor", "fornecedores", "empresa", "comercio", "distribuidora", "industria"]);
function palavrasFortes(texto: string | undefined): Set<string> {
  return new Set(descricaoComparavel(texto).split(" ").filter((p) => (p.length >= 3 && /[a-z]/.test(p) && !PALAVRAS_GENERICAS.has(p)) || /^\d{6,}$/.test(p)));
}
/** Data em ISO (2026-11-26) ou no formato brasileiro (26/11/2026) → milissegundos (NaN se não for data). */
function lerData(v?: string): number {
  const t = String(v || "").trim();
  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return br ? Date.parse(`${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`) : Date.parse(t.slice(0, 10));
}
const diasEntre = (a?: string, b?: string) => {
  const x = lerData(a); const y = lerData(b);
  return Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) / 86_400_000 : Infinity;
};

/**
 * Sugestão de baixa (não baixa sozinha; a pessoa confirma com 1 clique): saída com o MESMO valor nos centavos e
 * (alguma palavra do favorecido/descrição da conta aparece no extrato OU o vencimento está a até 5 dias da data do extrato).
 */
export function contaSugerida(item: { valor: number; desc: string; counterpartyName?: string; data?: string }, conta: { value: unknown; desc?: string; favorecido?: string; vencimento?: string }): boolean {
  if (item.valor >= 0) return false;
  const centavos = Math.round(Math.abs(item.valor) * 100);
  if (!centavos || centavos !== centavosDaConta(conta.value)) return false;
  const doExtrato = palavrasFortes(`${item.desc} ${item.counterpartyName || ""}`);
  const daConta = palavrasFortes(`${conta.favorecido || ""} ${conta.desc || ""}`);
  const temPalavra = [...daConta].some((p) => doExtrato.has(p));
  return temPalavra || diasEntre(item.data, conta.vencimento) <= 5;
}

/** Sugestão de recebimento: entrada com o mesmo valor e (palavra do cliente/descrição no extrato OU vencimento a até 5 dias). */
export function recebimentoSugerido(item: { valor: number; desc: string; data?: string }, conta: { valor: number; descricao?: string; cliente: string; vencimento?: string }): boolean {
  if (item.valor <= 0) return false;
  const centavos = Math.round(item.valor * 100);
  if (!centavos || centavos !== centavosDaConta(conta.valor)) return false;
  const doExtrato = palavrasFortes(item.desc);
  const daConta = palavrasFortes(`${conta.cliente} ${conta.descricao || ""}`);
  return [...daConta].some((p) => doExtrato.has(p)) || diasEntre(item.data, conta.vencimento) <= 5;
}

/**
 * Linha do cabeçalho numa planilha/CSV de banco (muitos bancos põem nome da conta, período etc. antes).
 * É a primeira linha (até a 40ª) com uma coluna de data e uma de valor/histórico. Sem achar: a primeira.
 */
export function linhaDoCabecalho(linhas: unknown[][]): number {
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const cel = (linhas[i] || []).map((c) => textoChave(c));
    const temData = cel.some((c) => /^(data|date|dt|datadolancamento|datamovimento|datalancamento|dtlancamento|datamov)/.test(c));
    const temValor = cel.some((c) => /(valor|amount|credito|debito|entrada|saida|historico|descricao|lancamento|montante)/.test(c) && !/^data/.test(c));
    if (temData && temValor) return i;
  }
  return 0;
}

/**
 * Linhas do arquivo que já estão gravadas (mesma unidade, data, valor e descrição) não entram de novo.
 * Conta por quantidade: se o arquivo tem 3 linhas iguais e 1 já está gravada, entram 2 (despesas iguais no mesmo dia são legítimas).
 */
export function semJaGravadas<T extends { date: string; desc: string; numericValue: number }, G extends { date: string; desc: string; numericValue: number }>(novas: T[], gravadas: G[]): { novas: T[]; repetidas: number; gravadasRepetidas: G[] } {
  const id = (i: { date: string; desc: string; numericValue: number }) => `${String(i.date || "").slice(0, 10)}|${Number(i.numericValue || 0).toFixed(2)}|${textoChave(i.desc)}`;
  const livres = new Map<string, G[]>();
  for (const g of gravadas) livres.set(id(g), [...(livres.get(id(g)) || []), g]);
  const out: T[] = [];
  const gravadasRepetidas: G[] = [];
  for (const n of novas) {
    const fila = livres.get(id(n));
    if (fila && fila.length) gravadasRepetidas.push(fila.shift()!); else out.push(n);
  }
  return { novas: out, repetidas: gravadasRepetidas.length, gravadasRepetidas };
}

/**
 * Saída do extrato que já entrou no sistema pela baixa manual de uma conta (lançamento "baixa-<conta>"):
 * mesma unidade, mesmo valor nos centavos, data até 5 dias de diferença e ainda não conciliada. Só se for única.
 */
export function lancamentoDaBaixa<E extends { id: string; tenant: string; type: string; value: number; date: string; conciliationStatus?: string }>(item: { valor: number; data?: string }, unidade: string | undefined, lancamentos: E[]): E | undefined {
  if (item.valor >= 0 || !unidade) return undefined;
  const centavos = Math.round(Math.abs(item.valor) * 100);
  return tituloUnico(lancamentos.filter((e) => e.id.startsWith("baixa-") && e.tenant === unidade && e.type === "despesa" && e.conciliationStatus !== "matched"
    && Math.round(Math.abs(Number(e.value)) * 100) === centavos && diasEntre(item.data, e.date) <= 5));
}

/**
 * Baixa automática pelo NOME do favorecido (boletos: "PAGAMENTO DE BOLETO OUTROS BANCOS JOIA FRUTAS" × favorecido "JOIA FRUTAS"):
 * saída, mesmo valor nos centavos e o extrato traz o nome inteiro do favorecido, ou as duas primeiras palavras
 * fortes dele (o banco corta nomes longos: "PAPAGAS ABC COMERCIO DE G").
 */
export function contaPeloNome(item: { valor: number; desc: string; counterpartyName?: string }, conta: { value: unknown; desc?: string; favorecido?: string }): boolean {
  if (item.valor >= 0) return false;
  const centavos = Math.round(Math.abs(item.valor) * 100);
  if (!centavos || centavos !== centavosDaConta(conta.value)) return false;
  const extrato = ` ${descricaoComparavel(`${item.desc} ${item.counterpartyName || ""}`)} `;
  for (const nome of [conta.favorecido, conta.desc]) {
    const n = descricaoComparavel(nome);
    if (n.length >= 6 && extrato.includes(` ${n} `)) return true;
    const fortes = descricaoComparavel(nome).split(" ").filter((p) => p.length >= 3 && /[a-z]/.test(p) && !PALAVRAS_GENERICAS.has(p));
    if (fortes.length >= 2 && extrato.includes(` ${fortes[0]} `) && extrato.includes(` ${fortes[1]} `)) return true;
  }
  return false;
}

/**
 * Contas que se repetem todo mês (mesmo fornecedor e valor): escolhe a de vencimento mais perto da data do extrato,
 * até `janelaDias`. Empate (duas igualmente perto) ou nenhuma na janela: não escolhe.
 */
export function escolherPorVencimento<T extends { vencimento?: string }>(candidatos: T[], data: string | undefined, janelaDias = 20): T | undefined {
  // (usado também com contas já pagas na lista: se a mais perto já está paga, quem chama não baixa nenhuma)
  const comDist = candidatos.map((c) => ({ c, d: diasEntre(data, c.vencimento) })).filter((x) => x.d <= janelaDias).sort((a, b) => a.d - b.d);
  if (!comDist.length) return undefined;
  if (comDist.length > 1 && comDist[1].d === comDist[0].d) return undefined;
  return comDist[0].c;
}

export function tituloUnico<T>(candidatos: T[]): T | undefined {
  return candidatos.length === 1 ? candidatos[0] : undefined;
}
