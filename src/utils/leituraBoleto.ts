/**
 * Lê boleto: linha digitável (47 dígitos bancário / 48 arrecadação), código de barras (44) e,
 * no texto do PDF, beneficiário (favorecido), CNPJ, vencimento e valor. Nada é gravado: só
 * preenche o formulário para a pessoa conferir.
 */
export interface LeituraBoleto {
  linha?: string;
  valor?: number;
  vencimento?: string; // AAAA-MM-DD
  favorecido?: string;
  cnpj?: string;
  descricao?: string;
  tipo?: "bancario" | "arrecadacao";
  confianca: "alta" | "media" | "baixa";
  avisos: string[];
}

const so = (t: string) => String(t || "").replace(/\D/g, "");
const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const somaDiasUTC = (base: string, n: number) => { const d = new Date(`${base}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

/** Fator de vencimento → data. Desde 22/02/2025 o fator recomeçou em 1000; fica a data mais perto de hoje. */
export function dataDoFator(fator: number, hoje = new Date().toISOString().slice(0, 10)): string | undefined {
  if (!fator) return undefined;
  const antigo = somaDiasUTC("1997-10-07", fator);
  if (fator < 1000) return antigo;
  const novo = somaDiasUTC("2025-02-22", fator - 1000);
  const dist = (d: string) => Math.abs(Date.parse(d) - Date.parse(hoje));
  return dist(novo) < dist(antigo) ? novo : antigo;
}

function mod10(num: string): number {
  let soma = 0; let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { let p = Number(num[i]) * peso; if (p > 9) p = Math.floor(p / 10) + (p % 10); soma += p; peso = peso === 2 ? 1 : 2; }
  const r = soma % 10; return r === 0 ? 0 : 10 - r;
}

/** Converte linha digitável bancária (47) em código de barras (44). */
export function linhaParaBarras(linha47: string): string {
  const l = so(linha47);
  return l.slice(0, 4) + l.slice(32, 33) + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31);
}

/** Lê os números do boleto (linha digitável ou código de barras). */
export function lerLinhaDigitavel(texto: string, hoje?: string): LeituraBoleto {
  const d = so(texto);
  const avisos: string[] = [];
  if (d.length === 47) {
    const campos = [d.slice(0, 9), d.slice(10, 20), d.slice(21, 31)];
    const dvs = [Number(d[9]), Number(d[20]), Number(d[31])];
    const confere = campos.every((c, i) => mod10(c) === dvs[i]);
    if (!confere) avisos.push("Os dígitos verificadores da linha não conferem: confira se foi digitada certo.");
    const fator = Number(d.slice(33, 37));
    const valor = Number(d.slice(37, 47)) / 100;
    return { linha: d, tipo: "bancario", valor: valor || undefined, vencimento: dataDoFator(fator, hoje), confianca: confere ? "alta" : "baixa", avisos };
  }
  if (d.length === 44 && d[0] !== "8") {
    const fator = Number(d.slice(5, 9));
    const valor = Number(d.slice(9, 19)) / 100;
    return { linha: d, tipo: "bancario", valor: valor || undefined, vencimento: dataDoFator(fator, hoje), confianca: "media", avisos };
  }
  if ((d.length === 48 || d.length === 44) && d[0] === "8") {
    // Arrecadação (água, luz, telefone, tributos): 4 blocos de 11 + DV.
    const barras = d.length === 48 ? [0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join("") : d;
    const idValor = barras[2];
    const valor = ["6", "8"].includes(idValor) ? Number(barras.slice(4, 15)) / 100 : undefined;
    // Muitas concessionárias põem AAAAMMDD no campo livre: usa se for uma data plausível.
    let vencimento: string | undefined;
    for (let i = 19; i <= 36; i++) {
      const t = barras.slice(i, i + 8);
      const a = Number(t.slice(0, 4)), m = Number(t.slice(4, 6)), dd = Number(t.slice(6, 8));
      if (a >= 2020 && a <= 2040 && m >= 1 && m <= 12 && dd >= 1 && dd <= 31) { vencimento = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`; break; }
    }
    if (!vencimento) avisos.push("Conta de consumo/tributo: o vencimento nem sempre vem nos números; confira no documento.");
    return { linha: d, tipo: "arrecadacao", valor, vencimento, confianca: valor ? "media" : "baixa", avisos };
  }
  return { confianca: "baixa", avisos: d.length ? [`A linha tem ${d.length} números; boleto tem 47 (ou 48 nas contas de consumo).`] : [] };
}

const DATA_BR = /(\d{2})\/(\d{2})\/(\d{4})/;
const brParaIso = (t: string) => { const m = t.match(DATA_BR); return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined; };
const dinheiro = (t: string) => { const n = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : undefined; };

/** Lê o texto do PDF do boleto (ou da nota) e junta com a linha digitável encontrada nele. */
export function lerTextoBoleto(texto: string, hoje?: string): LeituraBoleto {
  const t = String(texto || "").replace(/ /g, " ");
  // Linha digitável: blocos com pontos/espaços (47/48 dígitos) ou código de barras de 44.
  const candidatos = [
    ...(t.match(/\d{5}[.\s]?\d{5}\s+\d{5}[.\s]?\d{6}\s+\d{5}[.\s]?\d{6}\s+\d\s+\d{14}/g) || []),
    ...(t.match(/8\d{10}[-\s]?\d\s+\d{11}[-\s]?\d\s+\d{11}[-\s]?\d\s+\d{11}[-\s]?\d/g) || []),
    ...(t.match(/\b\d{47,48}\b/g) || []),
  ];
  let base: LeituraBoleto = { confianca: "baixa", avisos: [] };
  for (const c of candidatos) { const l = lerLinhaDigitavel(c, hoje); if (l.valor || l.vencimento) { base = l; break; } }
  if (!base.linha) base.avisos.push("Não achei a linha digitável no arquivo.");
  const linhas = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const junto = linhas.join("\n");
  // Beneficiário / cedente (favorecido). Em muitos boletos o nome fica na linha de baixo e ao lado do título vem outro rótulo
  // ("Beneficiário  Nosso Número"): pula os rótulos e pega o primeiro texto que parece nome de empresa/pessoa.
  const ROTULO = /^(nosso\s*n[uú]mero|ag[eê]ncia|c[oó]digo|cnpj|cpf|vencimento|valor|pagador|sacado|endere[cç]o|nome|data|n[uú]mero|local|esp[eé]cie|carteira|aceite|uso\s*do\s*banco|autentica|\(|recibo|final)/i;
  const limpaNome = (t: string) => t.replace(/\b(CNPJ|CPF)\b.*$/i, "").replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}.*/, "").replace(/ag[eê]ncia.*$/i, "").replace(/nosso\s*n[uú]mero.*$/i, "").replace(/[|:;,\-–]+\s*$/, "").trim();
  const bomNome = (t: string) => t.length >= 3 && /[A-Za-zÀ-ú]{3}/.test(t) && !ROTULO.test(t) && !/^\d[\d\s./-]*$/.test(t);
  let favorecido: string | undefined;
  for (let i = 0; i < linhas.length && !favorecido; i++) {
    const m = linhas[i].match(/(?:benefici[aá]rio|cedente|favorecido)(?:\s*final)?\s*[:\-]?\s*(.*)$/i);
    if (!m) continue;
    const candidatos = [m[1], linhas[i + 1] || "", linhas[i + 2] || ""].map((x) => limpaNome(x.trim()));
    favorecido = candidatos.find(bomNome);
  }
  // Sem a palavra "Beneficiário": a linha "NOME - CNPJ: 00.000.000/0000-00" no topo do boleto.
  if (!favorecido) { const m = junto.match(/^(.{3,90}?)\s*[-–]\s*CNPJ[:\s]*\d{2}\.\d{3}/im); if (m && bomNome(limpaNome(m[1]))) favorecido = limpaNome(m[1]); }
  const cnpj = (junto.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/) || [])[0];
  // Vencimento e valor escritos no boleto (servem para conferir ou completar a linha).
  // Pode haver várias datas depois da palavra "Vencimento" (ex.: a data do documento na linha de baixo do título): junta todas.
  const vencsEscritos = [...junto.matchAll(/vencimento\s*[:\-]?\s*\n?\s*(\d{2}\/\d{2}\/\d{4})/gi)].map((m) => m[1]);
  const mVenc = null as RegExpMatchArray | null;
  const mValor = junto.match(/valor\s*(?:do\s*documento|cobrado|a\s*pagar|total)?\s*[:\-]?\s*\n?\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i);
  const escritosIso = vencsEscritos.map((x) => brParaIso(x)!).filter(Boolean);
  // Vale o que bate com os números do boleto; senão, a data escrita que mais se repete.
  const vencTexto = (base.vencimento && escritosIso.includes(base.vencimento)) ? base.vencimento
    : [...new Set(escritosIso)].sort((x, y) => escritosIso.filter((v) => v === y).length - escritosIso.filter((v) => v === x).length)[0];
  const valorTexto = mValor ? dinheiro(mValor[1]) : undefined;
  const pedido = (junto.match(/pedido\s*[:\-]?\s*(\d{2,})/i) || [])[1];
  const r: LeituraBoleto = { ...base, favorecido, cnpj, descricao: pedido ? `Pedido ${pedido}` : undefined, avisos: [...base.avisos] };
  if (!r.vencimento && vencTexto) r.vencimento = vencTexto;
  if (!r.valor && valorTexto) r.valor = valorTexto;
  // Linha que confere (dígitos verificadores ok) manda: a data escrita pode ser a "Data do Documento" da coluna ao lado.
  if (r.vencimento && vencTexto && r.vencimento !== vencTexto && base.confianca !== "alta") r.avisos.push(`O vencimento escrito no boleto (${vencTexto!.split("-").reverse().join("/")}) é diferente do que está nos números; usei o escrito.`), (r.vencimento = vencTexto);
  if (r.valor && valorTexto && Math.abs(r.valor - valorTexto) > 0.009) r.avisos.push(`O valor escrito no boleto é diferente do que está nos números; confira.`);
  if (base.linha && r.confianca === "baixa" && (r.valor || r.vencimento)) r.confianca = "media";
  if (!base.linha && (r.valor || r.vencimento)) r.confianca = "media";
  return r;
}
