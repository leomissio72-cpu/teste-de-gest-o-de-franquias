import { lerValor } from "./vendas";

/** O que foi lido de cupons, relatórios da maquininha ou da mensagem do dono para preencher o fechamento. A pessoa confere antes de salvar. */
export interface LeituraFechamento {
  data?: string; // AAAA-MM-DD
  valores: { dinheiro?: number; pix?: number; debito?: number; credito?: number; voucher?: number; delivery?: number; outros?: number };
  totalPdv?: number;
  fundoInicial?: number;
  sangria?: number;
  observacao?: string;
  avisos: string[];
  modelo?: string;
}

const sem = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const centavos = (n: number) => Math.round(n * 100) / 100;

/** Lê a mensagem do dono ("Dinheiro: 9,90 / Pix: 794,86 / Ifood: 1.225,87 …"). Funciona sem IA. */
export function lerTextoFechamento(texto: string): LeituraFechamento {
  const r: LeituraFechamento = { valores: {}, avisos: [] };
  const t = String(texto || "");
  const d = t.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (d) r.data = `${d[3]}-${d[2]}-${d[1]}`;
  const apps: Array<{ nome: string; valor: number }> = [];
  const outros: string[] = [];
  let salao: number | undefined;
  for (const linha of t.split(/\r?\n/)) {
    const m = linha.match(/^\s*([^:\d][^:]{0,40}?)\s*[:=\-–]\s*(?:R\$\s*)?(-?\d[\d.,]*)\s*(.*)$/);
    if (!m) continue;
    const rot = sem(m[1]); const v = lerValor(m[2]);
    if (!Number.isFinite(v)) continue;
    const v2 = centavos(v);
    if (/^total( geral| do dia| vendas)?$/.test(rot)) r.totalPdv = v2;
    else if (/^salao|^loja$|^mesa/.test(rot)) salao = v2;
    else if (/^dinheiro|^especie/.test(rot)) r.valores.dinheiro = v2;
    else if (/^pix/.test(rot)) r.valores.pix = v2;
    else if (/^cred/.test(rot)) r.valores.credito = v2;
    else if (/^deb/.test(rot)) r.valores.debito = v2;
    else if (/voucher|^vale|vr\b|alelo|sodexo|ticket|refeicao/.test(rot)) r.valores.voucher = v2;
    else if (/ifood|i food|keeta|rappi|99 ?food|uber ?eats|delivery|aiqfome/.test(rot)) apps.push({ nome: m[1].trim(), valor: v2 });
    else if (/promoc|desconto|cortesia/.test(rot)) { if (v2 > 0) outros.push(`${m[1].trim()}: ${m[2]}`); }
    else if (v2 > 0) outros.push(`${m[1].trim()}: ${m[2]}${m[3] ? " " + m[3].trim() : ""}`);
  }
  if (apps.length) {
    r.valores.delivery = centavos(apps.reduce((s, a) => s + a.valor, 0));
    r.observacao = `Delivery: ${apps.map((a) => `${a.nome} ${a.valor.toFixed(2).replace(".", ",")}`).join(" + ")}`;
  }
  if (outros.length) r.observacao = [r.observacao, ...outros].filter(Boolean).join(" · ").slice(0, 300);
  const soForma = centavos(Object.entries(r.valores).filter(([k]) => k !== "delivery").reduce((s, [, v]) => s + (v || 0), 0));
  if (salao != null && Object.keys(r.valores).some((k) => k !== "delivery") && Math.abs(soForma - salao) > 0.01) r.avisos.push(`Salão informado: R$ ${salao.toFixed(2).replace(".", ",")}, mas dinheiro + Pix + cartões somam R$ ${soForma.toFixed(2).replace(".", ",")}. Confira.`);
  const todas = centavos(Object.values(r.valores).reduce((s, v) => s + (v || 0), 0));
  if (r.totalPdv != null && Object.keys(r.valores).length && Math.abs(todas - r.totalPdv) > 0.01) r.avisos.push(`O total informado (R$ ${r.totalPdv.toFixed(2).replace(".", ",")}) não bate com a soma das formas (R$ ${todas.toFixed(2).replace(".", ",")}).`);
  if (r.totalPdv == null && salao != null && r.valores.delivery) r.totalPdv = centavos(salao + r.valores.delivery);
  return r;
}

/** Campos que os dois agentes de IA leem e que a tela compara. */
export const CAMPOS_LEITURA: Array<{ id: string; nome: string }> = [
  { id: "data", nome: "Dia" }, { id: "dinheiro", nome: "Dinheiro" }, { id: "pix", nome: "PIX" }, { id: "debito", nome: "Débito" },
  { id: "credito", nome: "Crédito" }, { id: "voucher", nome: "Voucher" }, { id: "delivery", nome: "Delivery" }, { id: "outros", nome: "Outros" },
  { id: "totalPdv", nome: "Total do PDV" }, { id: "fundoInicial", nome: "Troco de abertura" }, { id: "sangria", nome: "Sangria" },
];
export interface ComparacaoCampo { id: string; nome: string; primeiro?: number | string; segundo?: number | string; igual: boolean }
const FORA_DE_VALORES = new Set(["totalPdv", "fundoInicial", "sangria"]);
const campoDa = (l: LeituraFechamento, id: string): number | string | undefined =>
  id === "data" ? l.data : FORA_DE_VALORES.has(id) ? (l as any)[id] : (l.valores as any)[id];

/** Compara a leitura do 1º agente com a do 2º, campo a campo (centavos de tolerância). Campos vazios nos dois ficam de fora. */
export function compararLeituras(primeiro: LeituraFechamento, segundo: LeituraFechamento): ComparacaoCampo[] {
  const vazio = (v: unknown) => v == null || v === "" || Number(v) === 0;
  return CAMPOS_LEITURA.map(({ id, nome }) => {
    const a = campoDa(primeiro, id); const b = campoDa(segundo, id);
    const igual = id === "data" ? String(a || "") === String(b || "") : (vazio(a) && vazio(b)) || Math.abs((Number(a) || 0) - (Number(b) || 0)) <= 0.01;
    return { id, nome, primeiro: a, segundo: b, igual };
  }).filter((c) => !(vazio(c.primeiro) && vazio(c.segundo)));
}

/** Leitura com um campo só (para "usar o valor do 2º agente" sem mexer no resto do formulário). */
export function leituraDeUmCampo(id: string, valor: number | string | undefined): LeituraFechamento {
  if (id === "data") return { data: String(valor || "") || undefined, valores: {}, avisos: [] };
  if (FORA_DE_VALORES.has(id)) return { valores: {}, avisos: [], [id]: Number(valor) || 0 } as LeituraFechamento;
  return { valores: { [id]: Number(valor) || 0 }, avisos: [] };
}

/** Junta duas leituras (a mensagem do dono vale mais que a foto quando os dois trazem o mesmo campo). */
export function juntarLeituras(foto: LeituraFechamento | null, texto: LeituraFechamento | null): LeituraFechamento {
  const a = foto || { valores: {}, avisos: [] }; const b = texto || { valores: {}, avisos: [] };
  const valores: LeituraFechamento["valores"] = { ...a.valores };
  const divergencias: string[] = [];
  for (const [k, v] of Object.entries(b.valores)) {
    const antes = (a.valores as any)[k];
    if (antes != null && antes > 0 && v != null && Math.abs(antes - v) > 0.01) divergencias.push(`${k}: a foto mostra ${antes.toFixed(2).replace(".", ",")} e a mensagem ${v.toFixed(2).replace(".", ",")} (usei a mensagem)`);
    (valores as any)[k] = v;
  }
  return {
    data: b.data || a.data, valores, totalPdv: b.totalPdv ?? a.totalPdv, fundoInicial: a.fundoInicial ?? b.fundoInicial, sangria: a.sangria ?? b.sangria,
    observacao: [a.observacao, b.observacao].filter(Boolean).join(" · ").slice(0, 300) || undefined,
    avisos: [...a.avisos, ...b.avisos, ...(divergencias.length ? [`Diferenças entre a foto e a mensagem — ${divergencias.join("; ")}.`] : [])],
    modelo: a.modelo,
  };
}
