import type { PaymentMethod } from "../types";

/**
 * Auditoria de taxas: compara a taxa que a adquirente COBROU (extrato de vendas da Cielo, Stone,
 * Rede, PagSeguro, iFood…) com a taxa CONTRATADA cadastrada em Taxas e Recebimentos.
 * Só lê o arquivo e mostra a diferença; não grava nada.
 */
export interface LinhaTaxa {
  data: string;
  forma: string;          // como veio no arquivo (crédito, débito, pix…)
  bandeira: string;
  bruto: number;
  liquido: number;
  taxaCobrada: number;    // %
  meioId?: string;        // meio de pagamento casado
  meioNome?: string;
  taxaContratada?: number; // %
  diferenca?: number;      // pontos percentuais (cobrada − contratada)
  aMais?: number;          // R$ cobrados acima do contratado
}
export interface ResumoTaxa { chave: string; forma: string; bandeira: string; vendas: number; bruto: number; taxaMedia: number; contratada?: number; aMais: number }

const norm = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const num = (v: unknown): number => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/R\$|\s|%/g, "");
  if (!s) return NaN;
  const n = Number(/,\d{1,4}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""));
  return n;
};
const dataIso = (v: unknown): string => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (br) return `${br[3].length === 2 ? `20${br[3]}` : br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : "";
};

/** Acha a coluna pelo nome (aceita os nomes mais comuns dos extratos das adquirentes). */
function coluna(cab: string[], nomes: RegExp): number { return cab.findIndex((c) => nomes.test(norm(c))); }

export function lerLinhasAdquirente(linhas: unknown[][]): { linhas: LinhaTaxa[]; ignoradas: number; erro?: string } {
  const idxCab = linhas.findIndex((l) => l.some((c) => /bruto|valor da venda|valor venda|valor original/.test(norm(c))));
  if (idxCab < 0) return { linhas: [], ignoradas: 0, erro: "Não achei a coluna de valor bruto. O arquivo precisa ter colunas como Data, Bandeira, Forma/Produto, Valor bruto e Valor líquido (ou Taxa)." };
  const cab = linhas[idxCab].map((c) => String(c ?? ""));
  const iData = coluna(cab, /^data|data da venda|data venda|dt/);
  const iForma = coluna(cab, /forma|produto|modalidade|tipo|meio/);
  const iBand = coluna(cab, /bandeira|cartao|marca/);
  const iBruto = coluna(cab, /bruto|valor da venda|valor venda|valor original/);
  const iLiq = coluna(cab, /liquido|valor a receber|valor recebido/);
  const iTaxaPct = coluna(cab, /taxa.*%|%.*taxa|mdr|percentual/);
  const iTaxaRs = coluna(cab, /^taxa(?!.*%)|valor da taxa|desconto|tarifa/);
  const out: LinhaTaxa[] = [];
  let ignoradas = 0;
  for (const l of linhas.slice(idxCab + 1)) {
    const bruto = Math.abs(num(l[iBruto]));
    if (!(bruto > 0)) { ignoradas++; continue; }
    let liquido = iLiq >= 0 ? Math.abs(num(l[iLiq])) : NaN;
    let taxa = iTaxaPct >= 0 ? num(l[iTaxaPct]) : NaN;
    if (!Number.isFinite(taxa) && Number.isFinite(liquido)) taxa = ((bruto - liquido) / bruto) * 100;
    if (!Number.isFinite(taxa) && iTaxaRs >= 0 && Number.isFinite(num(l[iTaxaRs]))) taxa = (Math.abs(num(l[iTaxaRs])) / bruto) * 100;
    if (!Number.isFinite(taxa)) { ignoradas++; continue; }
    if (taxa > 0 && taxa < 0.2 && iTaxaPct >= 0) taxa *= 100; // planilha com 0,0199 em vez de 1,99%
    if (!Number.isFinite(liquido)) liquido = bruto * (1 - taxa / 100);
    out.push({ data: iData >= 0 ? dataIso(l[iData]) : "", forma: String(iForma >= 0 ? l[iForma] ?? "" : "").trim(), bandeira: String(iBand >= 0 ? l[iBand] ?? "" : "").trim(), bruto: Math.round(bruto * 100) / 100, liquido: Math.round(liquido * 100) / 100, taxaCobrada: Math.round(taxa * 100) / 100 });
  }
  return { linhas: out, ignoradas };
}

/** Casa cada venda com o meio de pagamento cadastrado (crédito/débito/pix/voucher, e a bandeira quando houver). */
export function casarComContratado(linhas: LinhaTaxa[], meios: PaymentMethod[], tolerancia = 0.05): LinhaTaxa[] {
  const tipo = (t: string) => (/pix/.test(t) ? "pix" : /deb/.test(t) ? "debito" : /voucher|vale|refeic|aliment|ticket|sodexo|alelo|vr\b|va\b/.test(t) ? "voucher" : /cred|parcel|a vista|avista/.test(t) ? "credito" : "");
  return linhas.map((l) => {
    const t = tipo(norm(`${l.forma} ${l.bandeira}`));
    const band = norm(l.bandeira);
    const candidatos = meios.filter((m) => tipo(norm(`${m.id} ${m.name}`)) === t);
    const meio = candidatos.find((m) => m.bandeira && band && band.includes(norm(m.bandeira))) || candidatos.find((m) => !m.bandeira) || candidatos[0];
    if (!meio) return l;
    // O cadastro guarda a taxa em fração (0,0299 = 2,99%).
    const contratada = Math.round((Number(meio.fee) || 0) * 10000) / 100;
    const dif = Math.round((l.taxaCobrada - contratada) * 100) / 100;
    return { ...l, meioId: meio.id, meioNome: meio.name, taxaContratada: contratada, diferenca: dif, aMais: dif > tolerancia ? Math.round(l.bruto * dif) / 100 : 0 };
  });
}

export function resumirTaxas(linhas: LinhaTaxa[]): ResumoTaxa[] {
  const g = new Map<string, ResumoTaxa & { somaTaxa: number }>();
  for (const l of linhas) {
    const chave = `${l.meioNome || l.forma || "?"}|${l.bandeira}`;
    const r = g.get(chave) || { chave, forma: l.meioNome || l.forma || "Não identificado", bandeira: l.bandeira, vendas: 0, bruto: 0, taxaMedia: 0, contratada: l.taxaContratada, aMais: 0, somaTaxa: 0 };
    r.vendas++; r.bruto += l.bruto; r.somaTaxa += l.bruto * l.taxaCobrada; r.aMais += l.aMais || 0;
    g.set(chave, r);
  }
  return [...g.values()].map(({ somaTaxa, ...r }) => ({ ...r, bruto: Math.round(r.bruto * 100) / 100, aMais: Math.round(r.aMais * 100) / 100, taxaMedia: r.bruto ? Math.round((somaTaxa / r.bruto) * 100) / 100 : 0 })).sort((a, b) => b.aMais - a.aMais);
}
