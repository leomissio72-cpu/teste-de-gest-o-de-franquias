import type { BillItem, FranchiseUnit, NotaFiscal } from "../types";

export const onlyDigits = (v?: string) => (v || "").replace(/\D/g, "");

/** Converte um item de NF-e recebida (Focus NFe) para o formato do sistema. */
export function mapRecebida(item: any, tenantId: string, createdBy: string): NotaFiscal | null {
  const chave = onlyDigits(item.chave_nfe || item.chave || item.chaveAcesso);
  if (chave.length !== 44) return null;
  const situacao = String(item.situacao || "").toLowerCase();
  const cancelada = situacao.includes("cancel") || situacao.includes("deneg");
  return {
    id: `nfe-${chave}`,
    chaveAcesso: chave,
    // Série e número fazem parte da chave de acesso (posições 23-25 e 26-34).
    serie: String(Number(chave.slice(22, 25))),
    numero: String(item.numero || Number(chave.slice(25, 34))),
    dataEmissao: String(item.data_emissao || "").split("T")[0] || new Date().toISOString().split("T")[0],
    cnpjEmitente: onlyDigits(item.documento_emitente || item.cnpj_emitente),
    nomeEmitente: item.nome_emitente || "—",
    cnpjDestinatario: onlyDigits(item.cnpj_destinatario),
    valor: Number(item.valor_total || 0),
    status: cancelada ? "rejeitada" : "pendente",
    validaNaReceita: situacao ? !cancelada : undefined,
    validadaEm: situacao ? new Date().toISOString() : undefined,
    descricao: situacao ? `Situação na SEFAZ: ${item.situacao}` : undefined,
    motivosInvalida: cancelada ? [`${situacao.includes("deneg") ? "Denegada" : "Cancelada"} na Receita Federal`] : undefined,
    origem: "receita",
    tenantId,
    createdAt: new Date().toISOString(),
    createdBy,
    itens: [],
  };
}

/** Dígito verificador (módulo 11) da chave de acesso de 44 dígitos. */
export function chaveValida(chave?: string): boolean {
  const d = onlyDigits(chave);
  if (d.length !== 44) return false;
  let peso = 2;
  let soma = 0;
  for (let i = 42; i >= 0; i--) {
    soma += Number(d[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = resto < 2 ? 0 : 11 - resto;
  return dv === Number(d[43]);
}

/** Dígitos verificadores do CNPJ. */
export function cnpjValido(cnpj?: string): boolean {
  const d = onlyDigits(cnpj);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len: number) => {
    const pesos = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((s, p, i) => s + Number(d[i]) * p, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

/** Mesma nota: mesma chave, ou mesmo emitente + número + série. */
export function isMesmaNota(a: Pick<NotaFiscal, "chaveAcesso" | "cnpjEmitente" | "numero" | "serie">, b: Pick<NotaFiscal, "chaveAcesso" | "cnpjEmitente" | "numero" | "serie">): boolean {
  const ca = onlyDigits(a.chaveAcesso);
  const cb = onlyDigits(b.chaveAcesso);
  if (ca && cb) return ca === cb;
  const ea = onlyDigits(a.cnpjEmitente);
  return Boolean(ea) && ea === onlyDigits(b.cnpjEmitente)
    && String(Number(a.numero) || a.numero) === String(Number(b.numero) || b.numero)
    && String(Number(a.serie || 0)) === String(Number(b.serie || 0));
}

export function encontrarDuplicada<T extends Pick<NotaFiscal, "id" | "chaveAcesso" | "cnpjEmitente" | "numero" | "serie">>(nota: T, lista: T[]): T | undefined {
  return lista.find((outra) => outra.id !== nota.id && isMesmaNota(nota, outra));
}

/**
 * Validações que não dependem da Receita: chave de acesso, destinatário
 * cadastrado e duplicidade. A situação na SEFAZ é somada quando há token.
 */
export function validarNotaLocal(nota: NotaFiscal, unidades: FranchiseUnit[], todas: NotaFiscal[]): string[] {
  const motivos: string[] = [];
  if (nota.chaveAcesso && !chaveValida(nota.chaveAcesso)) motivos.push("Chave de acesso com dígito verificador inválido");
  if (!nota.chaveAcesso && nota.origem !== "manual") motivos.push("Nota sem chave de acesso");
  if (!(nota.valor > 0)) motivos.push("Valor da nota zerado");
  const dest = onlyDigits(nota.cnpjDestinatario);
  if (dest && !unidades.some((u) => onlyDigits(u.fiscal?.cnpj) === dest)) motivos.push("CNPJ destinatário não pertence a nenhuma unidade cadastrada");
  if (encontrarDuplicada(nota, todas.filter((n) => n.status !== "rejeitada"))) motivos.push("Nota duplicada (já existe outra igual)");
  return motivos;
}

/** Conta a pagar gerada por uma nota validada. */
export function contaDaNota(nota: NotaFiscal, unidade?: FranchiseUnit): BillItem {
  return {
    id: `bill-nfe-${onlyDigits(nota.chaveAcesso) || nota.id}`,
    desc: `NF ${nota.numero} — ${nota.nomeEmitente}`,
    apelido: nota.nomeEmitente,
    vencimento: nota.vencimento || nota.dataEmissao,
    value: nota.valor,
    cat: "CMV / Fornecedor",
    status: "open",
    payMethod: "Boleto",
    tenantId: nota.tenantId,
    businessId: unidade?.businessId,
    createdAt: new Date().toISOString(),
  };
}

/** Lê uma NF-e em XML. */
export function parseXmlNf(xml: string, tenantId: string, createdBy?: string): Omit<NotaFiscal, "id"> | null {
  try {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const get = (sel: string) => doc.querySelector(sel)?.textContent?.trim() ?? "";
    const chave = onlyDigits(doc.querySelector("infNFe")?.getAttribute("Id") || get("chNFe"));
    const numero = get("ide nNF") || get("nNF");
    const cnpjEmitente = onlyDigits(get("emit CNPJ") || get("emit CPF"));
    if (!numero || !cnpjEmitente) return null;
    const itens = Array.from(doc.querySelectorAll("det")).map((det) => ({
      descricao: det.querySelector("xProd")?.textContent?.trim() ?? "",
      quantidade: parseFloat(det.querySelector("qCom")?.textContent ?? "0"),
      valorUnitario: parseFloat(det.querySelector("vUnCom")?.textContent ?? "0"),
      valorTotal: parseFloat(det.querySelector("vProd")?.textContent ?? "0"),
      ncm: det.querySelector("NCM")?.textContent?.trim() ?? "",
      cfop: det.querySelector("CFOP")?.textContent?.trim() ?? "",
    })).filter((i) => i.descricao);
    const vencimentos = Array.from(doc.querySelectorAll("dup dVenc")).map((n) => n.textContent?.trim() || "").filter(Boolean).sort();
    return {
      chaveAcesso: chave.length === 44 ? chave : undefined,
      numero,
      serie: get("ide serie") || get("serie"),
      dataEmissao: (get("dhEmi") || get("dEmi")).split("T")[0],
      cnpjEmitente,
      nomeEmitente: get("emit xNome") || get("emit xFant") || "—",
      cnpjDestinatario: onlyDigits(get("dest CNPJ") || get("dest CPF")),
      valor: parseFloat(get("ICMSTot vNF") || get("vNF") || "0"),
      vencimento: vencimentos[0],
      status: "pendente",
      origem: "xml",
      tenantId,
      createdAt: new Date().toISOString(),
      createdBy,
      itens,
      xmlRaw: xml,
    };
  } catch {
    return null;
  }
}
