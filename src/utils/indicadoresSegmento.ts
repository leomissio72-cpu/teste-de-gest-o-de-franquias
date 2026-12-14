import type { Business, FranchiseUnit, ManualEntry } from "../types";
import { explicarClassificacao } from "./calculations";
import { isIntercompanyEntry } from "./intercompany";
import { farolDoMes, FAROL_INFO, type VendaDiaria } from "./vendas";

/**
 * Indicadores que fazem sentido para cada tipo de negócio, com faixa de referência e ações sugeridas.
 * - Lavanderia (marca self-service ou nome de lavanderia): energia, água, gás, produtos, manutenção das máquinas,
 *   aluguel, royalties, taxas, folha, resultado e ponto de equilíbrio.
 * - Restaurante: CMV, CMO, prime cost (CMV + CMO), aluguel, comissões de delivery, taxas, utilidades,
 *   resultado, ponto de equilíbrio e quebra de caixa (farol).
 * Tudo calculado pelo realizado (lançamentos e extrato conciliado), sem alterar nada gravado.
 */
export type TipoNegocio = "lavanderia" | "restaurante" | "varejo" | "servicos" | "academia" | "beleza" | "educacao" | "saude" | "outro";
/** Tipos com conjunto próprio de indicadores além de lavanderia e restaurante. */
const TIPOS_CONFIG = ["varejo", "servicos", "academia", "beleza", "educacao", "saude", "outro"] as const;
type TipoConfig = (typeof TIPOS_CONFIG)[number];
const ehConfig = (t: TipoNegocio): t is TipoConfig => (TIPOS_CONFIG as readonly string[]).includes(t);

const LAVANDERIA_RE = /lavand|\blavo\b|laundry|lavagem|lavateria/i;
const RESTAURANTE_RE = /restaurante|mexican|burger|hamburg|pizz|lanchonete|cozinha|sushi|churrasc|bistr|cantina|\bfood|padaria|cafeteria|bar\b/i;

/**
 * Tipo de negócio da marca. As categorias novas (lavanderia, academia, beleza, educação, saúde) mandam;
 * para os valores antigos (varejo, serviços, outro ou vazio) o nome da marca ainda reconhece lavanderia e
 * restaurante, como antes, para nada mudar em marcas já cadastradas.
 */
export function tipoDoNegocio(b?: Pick<Business, "name" | "segmento"> | null): TipoNegocio {
  if (!b) return "outro";
  const seg = String(b.segmento || "");
  if (seg === "lavanderia" || seg === "self-service") return "lavanderia";
  if (seg === "restaurante") return "restaurante";
  if (seg === "academia" || seg === "beleza" || seg === "educacao" || seg === "saude") return seg;
  if (LAVANDERIA_RE.test(b.name || "")) return "lavanderia";
  if (RESTAURANTE_RE.test(b.name || "")) return "restaurante";
  if (seg === "varejo" || seg === "servicos") return seg;
  return "outro";
}

/**
 * Categoria para mostrar/sugerir na marca: a gravada, se houver; sem categoria gravada, a sugerida pelo
 * nome (lavanderia ou restaurante). Só sugere — nada é gravado até a pessoa salvar.
 */
export function categoriaDaMarca(b?: Pick<Business, "name" | "segmento"> | null): { v: string; salva: boolean } {
  const seg = String(b?.segmento || "");
  if (seg) return { v: seg, salva: true };
  const t = tipoDoNegocio({ name: b?.name || "" });
  return { v: t === "lavanderia" || t === "restaurante" ? t : "outro", salva: false };
}

export type Avaliacao = "ok" | "atencao" | "bom" | "sem";
export interface Faixa { min: number; max: number }
export interface IndicadorSegmento {
  id: string;
  nome: string;
  valor: number;
  /** % do faturamento (null sem faturamento). */
  pct: number | null;
  faixa?: Faixa;
  /** “maior é melhor” (resultado); nos custos, acima da faixa é ruim. */
  maiorMelhor?: boolean;
  avaliacao: Avaliacao;
  ajuda: string;
}
export interface AcaoSugerida { prioridade: "alta" | "media" | "baixa"; titulo: string; texto: string; indicador?: string }

export interface ResultadoSegmento {
  tipo: TipoNegocio;
  faturamento: number;
  despesas: number;
  indicadores: IndicadorSegmento[];
  pontoEquilibrio: { fixos: number; variaveisPct: number; necessario: number | null; folgaPct: number | null };
  /** Faturamento pela medida de tamanho das unidades (máquinas, lugares, m², alunos…), quando informada. */
  capacidade?: { rotulo: string; indicador: string; quantidade: number; valor: number; por: "dia" | "mes"; nota?: string };
  diaSemana: { melhor?: { nome: string; media: number }; pior?: { nome: string; media: number }; dias: number };
  delivery?: { total: number; pct: number };
  farol?: { nivel: string; nome: string; total: number; semJustificativa: number; mes: string };
  acoes: AcaoSugerida[];
}

/** Faixas de referência (% do faturamento). Pontos de partida de mercado: a rede pode ter números próprios. */
export const FAIXAS_LAVANDERIA: Record<string, Faixa> = {
  utilidades: { min: 15, max: 25 },
  energia: { min: 8, max: 14 },
  agua: { min: 3, max: 7 },
  gas: { min: 3, max: 9 },
  produtos: { min: 3, max: 8 },
  manutencao: { min: 1, max: 4 },
  ocupacao: { min: 8, max: 15 },
  royalties: { min: 4, max: 9 },
  taxas: { min: 1, max: 4 },
  folha: { min: 0, max: 15 },
  impostos: { min: 4, max: 10 },
  resultado: { min: 15, max: 30 },
};
export const FAIXAS_RESTAURANTE: Record<string, Faixa> = {
  cmv: { min: 28, max: 35 },
  cmo: { min: 20, max: 30 },
  prime: { min: 50, max: 65 },
  ocupacao: { min: 6, max: 10 },
  delivery: { min: 0, max: 6 },
  taxas: { min: 1, max: 4 },
  utilidades: { min: 3, max: 7 },
  royalties: { min: 0, max: 8 },
  impostos: { min: 6, max: 12 },
  resultado: { min: 8, max: 15 },
};

const sem = (t: unknown) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const r2 = (n: number) => Math.round(n * 100) / 100;

// Ordem importa: royalties e aluguel antes de “taxa”; energia/água/gás antes de “tarifa”.
const BALDES: Array<[string, RegExp]> = [
  ["royalties", /royalt|fundo de (propaganda|marketing)|taxa de franquia|marketing da rede/],
  ["ocupacao", /aluguel|condominio|iptu|ocupacao/],
  ["delivery", /ifood|rappi|aiqfome|99 ?food|uber ?eats|keeta|comissao (de )?(app|delivery|plataforma)/],
  ["energia", /energia|eletric|\bluz\b|\benel\b|eletropaulo|cpfl|\blight\b|cemig|copel|celesc|coelba|equatorial|neoenergia|elektro|energisa/],
  ["agua", /\bagua\b|sabesp|esgoto|cedae|copasa|sanepar|embasa|compesa|caesb|corsan|saneamento/],
  ["gas", /\bgas\b|comgas|ultragaz|liquigas|supergasbras|copagaz|naturgy|\bglp\b/],
  ["taxas", /taxa (de |do )?(cart|maquin|antecip)|maquininha|\bstone\b|cielo|getnet|pagseguro|sumup|mercado ?pago|tarifa/],
  ["produtos", /sabao|amaciante|detergente|quimic|alvejante|produtos? de limpeza|tira[- ]?manchas|lavagem/],
  ["manutencao", /manuten|conserto|reparo|\bpecas?\b|tecnico|assistencia/],
];
const UTIL = ["energia", "agua", "gas"];
// Só para as categorias novas (lavanderia e restaurante continuam como antes).
const BALDES_EXTRA: Array<[string, RegExp]> = [
  ["marketing", /marketing|publicidade|propaganda|anuncio|\bads\b|google ads|facebook|instagram|meta ads|panfleto|impulsion/],
  ["sistemas", /sistema|software|licenca|assinatura|\bsaas\b|\berp\b|totvs|omie|conta azul|tecnologia|internet|telefon/],
];

/**
 * Indicadores de cada categoria nova: quais aparecem, faixa de referência (% do faturamento), nome e
 * o que medem. `soma` diz quais baldes entram; "resultado" e "margem" são calculados.
 */
interface IndConfig { id: string; soma?: string[]; faixa?: Faixa; maiorMelhor?: boolean; nome?: string; ajuda?: string }
interface CategoriaConfig { indicadores: IndConfig[]; variaveis: string[]; comoLer: string; comparar: string[] }
const UTILS = ["energia", "agua", "gas", "utilidades"];
export const CONFIG_CATEGORIA: Record<TipoConfig, CategoriaConfig> = {
  varejo: {
    indicadores: [
      { id: "cmv", soma: ["cmv", "produtos"], faixa: { min: 45, max: 60 }, nome: "CMV (custo da mercadoria)", ajuda: "Quanto custou a mercadoria vendida, com frete de compra." },
      { id: "margem", faixa: { min: 40, max: 55 }, maiorMelhor: true, nome: "Margem bruta", ajuda: "Faturamento menos o custo da mercadoria: o que sobra para pagar a loja." },
      { id: "folha", soma: ["folha"], faixa: { min: 8, max: 15 }, nome: "Folha / vendedores", ajuda: "Salários, comissões e encargos da equipe de vendas." },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 5, max: 10 } },
      { id: "marketing", soma: ["marketing"], faixa: { min: 1, max: 4 } },
      { id: "taxas", soma: ["taxas", "delivery"], faixa: { min: 1, max: 4 }, nome: "Taxas de cartão e marketplace" },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 4, max: 12 } },
      { id: "resultado", faixa: { min: 5, max: 15 }, maiorMelhor: true },
    ],
    variaveis: ["cmv", "produtos", "taxas", "delivery", "royalties", "impostos"],
    comoLer: "No varejo, a margem bruta (venda menos o custo da mercadoria) paga a loja; acompanhe o CMV junto com o giro do estoque e o faturamento por m².",
    comparar: ["cmv", "margem", "folha", "ocupacao", "resultado"],
  },
  servicos: {
    indicadores: [
      { id: "folha", soma: ["folha"], faixa: { min: 30, max: 50 }, nome: "Folha / equipe técnica", ajuda: "Quem presta o serviço: o maior custo em serviços." },
      { id: "cmv", soma: ["cmv", "produtos"], nome: "Materiais e insumos", ajuda: "Material usado na execução do serviço." },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 3, max: 10 } },
      { id: "marketing", soma: ["marketing"], faixa: { min: 2, max: 6 } },
      { id: "sistemas", soma: ["sistemas"], faixa: { min: 1, max: 5 } },
      { id: "taxas", soma: ["taxas"], faixa: { min: 1, max: 3 } },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 6, max: 16 } },
      { id: "resultado", faixa: { min: 10, max: 25 }, maiorMelhor: true },
    ],
    variaveis: ["cmv", "produtos", "taxas", "royalties", "impostos"],
    comoLer: "Em serviços, a equipe é o principal custo: acompanhe a folha junto com o faturamento por profissional.",
    comparar: ["folha", "ocupacao", "marketing", "resultado"],
  },
  academia: {
    indicadores: [
      { id: "folha", soma: ["folha"], faixa: { min: 25, max: 40 }, nome: "Folha / professores", ajuda: "Professores, recepção e limpeza, com encargos." },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 15, max: 25 }, ajuda: "Academia precisa de área grande: o aluguel pesa." },
      { id: "utilidades", soma: UTILS, faixa: { min: 5, max: 10 }, nome: "Energia + água", ajuda: "Ar-condicionado, esteiras, chuveiros e iluminação." },
      { id: "manutencao", soma: ["manutencao"], faixa: { min: 2, max: 5 }, nome: "Manutenção dos aparelhos", ajuda: "Conserto e peças de aparelhos: aparelho parado afasta aluno." },
      { id: "marketing", soma: ["marketing"], faixa: { min: 2, max: 6 }, ajuda: "Captação de alunos novos." },
      { id: "sistemas", soma: ["sistemas"], faixa: { min: 1, max: 3 }, nome: "Sistemas e catraca" },
      { id: "taxas", soma: ["taxas"], faixa: { min: 1, max: 3 }, nome: "Taxas de cartão e recorrência" },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 4, max: 10 } },
      { id: "resultado", faixa: { min: 10, max: 25 }, maiorMelhor: true },
    ],
    variaveis: ["taxas", "royalties", "impostos"],
    comoLer: "Na academia, quase todo custo é fixo: o que decide o lucro é o número de alunos ativos e o ticket médio. Acompanhe a receita por aluno e a manutenção dos aparelhos.",
    comparar: ["folha", "ocupacao", "utilidades", "marketing", "resultado"],
  },
  beleza: {
    indicadores: [
      { id: "cmv", soma: ["cmv", "produtos"], faixa: { min: 8, max: 15 }, nome: "Produtos usados", ajuda: "Tintas, cremes, descartáveis e produtos de revenda." },
      { id: "folha", soma: ["folha"], faixa: { min: 35, max: 50 }, nome: "Folha e comissões", ajuda: "Comissão dos profissionais, salários e encargos." },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 8, max: 15 } },
      { id: "utilidades", soma: UTILS, nome: "Energia + água", ajuda: "Secadores, chapinhas, ar-condicionado e lavatórios." },
      { id: "marketing", soma: ["marketing"], faixa: { min: 2, max: 6 } },
      { id: "taxas", soma: ["taxas"], faixa: { min: 1, max: 4 } },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 4, max: 10 } },
      { id: "resultado", faixa: { min: 10, max: 20 }, maiorMelhor: true },
    ],
    variaveis: ["cmv", "produtos", "taxas", "royalties", "impostos"],
    comoLer: "Em beleza e estética, comissões e produtos andam com cada atendimento: acompanhe os dois junto com o faturamento por cadeira e a taxa de retorno dos clientes.",
    comparar: ["cmv", "folha", "ocupacao", "resultado"],
  },
  educacao: {
    indicadores: [
      { id: "folha", soma: ["folha"], faixa: { min: 35, max: 50 }, nome: "Professores e equipe", ajuda: "Professores, coordenação e secretaria, com encargos." },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 10, max: 18 } },
      { id: "cmv", soma: ["cmv", "produtos"], faixa: { min: 3, max: 8 }, nome: "Material didático", ajuda: "Apostilas, livros e licenças de conteúdo." },
      { id: "marketing", soma: ["marketing"], faixa: { min: 3, max: 8 }, ajuda: "Captação de matrículas." },
      { id: "sistemas", soma: ["sistemas"], faixa: { min: 1, max: 4 }, nome: "Sistemas e plataforma" },
      { id: "taxas", soma: ["taxas"], faixa: { min: 1, max: 3 }, nome: "Taxas de cartão e boleto" },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 4, max: 10 } },
      { id: "resultado", faixa: { min: 10, max: 20 }, maiorMelhor: true },
    ],
    variaveis: ["cmv", "produtos", "taxas", "royalties", "impostos"],
    comoLer: "Na escola, o lucro depende de turmas cheias: acompanhe a receita por aluno, a inadimplência e a folha dos professores.",
    comparar: ["folha", "ocupacao", "cmv", "marketing", "resultado"],
  },
  saude: {
    indicadores: [
      { id: "folha", soma: ["folha"], faixa: { min: 30, max: 45 }, nome: "Profissionais e equipe", ajuda: "Repasse aos profissionais, recepção e encargos." },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 8, max: 15 } },
      { id: "cmv", soma: ["cmv", "produtos"], faixa: { min: 5, max: 12 }, nome: "Insumos e materiais", ajuda: "Material de consumo, descartáveis e medicamentos." },
      { id: "manutencao", soma: ["manutencao"], nome: "Manutenção de equipamentos" },
      { id: "marketing", soma: ["marketing"], faixa: { min: 2, max: 5 } },
      { id: "sistemas", soma: ["sistemas"], faixa: { min: 1, max: 4 }, nome: "Sistemas e prontuário" },
      { id: "taxas", soma: ["taxas"], faixa: { min: 1, max: 4 } },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 6, max: 14 } },
      { id: "resultado", faixa: { min: 12, max: 25 }, maiorMelhor: true },
    ],
    variaveis: ["cmv", "produtos", "taxas", "royalties", "impostos"],
    comoLer: "Na clínica, a agenda cheia decide o resultado: acompanhe o faturamento por sala, o repasse aos profissionais e os insumos por atendimento.",
    comparar: ["folha", "ocupacao", "cmv", "resultado"],
  },
  outro: {
    indicadores: [
      { id: "cmv", soma: ["cmv", "produtos"], nome: "Custo do que é vendido", ajuda: "Mercadoria, materiais e insumos." },
      { id: "folha", soma: ["folha"], faixa: { min: 20, max: 40 }, nome: "Folha / equipe" },
      { id: "ocupacao", soma: ["ocupacao"], faixa: { min: 5, max: 12 } },
      { id: "marketing", soma: ["marketing"], faixa: { min: 1, max: 5 } },
      { id: "taxas", soma: ["taxas", "delivery"], faixa: { min: 1, max: 4 } },
      { id: "royalties", soma: ["royalties"], faixa: { min: 0, max: 9 } },
      { id: "impostos", soma: ["impostos"], faixa: { min: 4, max: 12 } },
      { id: "resultado", faixa: { min: 10, max: 20 }, maiorMelhor: true },
    ],
    variaveis: ["cmv", "produtos", "taxas", "delivery", "royalties", "impostos"],
    comoLer: "Indicadores gerais. Escolha a categoria da marca em Configurações › Modelos & Marcas para ver os indicadores do seu tipo de negócio.",
    comparar: ["folha", "ocupacao", "resultado"],
  },
};
/** Indicadores comparados entre as unidades da mesma marca. */
export const COMPARAR_POR_TIPO: Record<TipoNegocio, string[]> = {
  lavanderia: ["utilidades", "produtos", "manutencao", "ocupacao", "resultado"],
  restaurante: ["cmv", "cmo", "prime", "ocupacao", "resultado"],
  ...Object.fromEntries(TIPOS_CONFIG.map((t) => [t, CONFIG_CATEGORIA[t].comparar])),
} as Record<TipoNegocio, string[]>;
export const COMO_LER_POR_TIPO: Record<TipoNegocio, string> = {
  lavanderia: "Na lavanderia, energia + água + gás é o custo que mais pesa e cresce a cada ciclo; acompanhe junto com a manutenção das máquinas.",
  restaurante: "No restaurante, CMV + CMO (prime cost) é o principal indicador de custo.",
  ...Object.fromEntries(TIPOS_CONFIG.map((t) => [t, CONFIG_CATEGORIA[t].comoLer])),
} as Record<TipoNegocio, string>;

/** Em qual balde a despesa cai (descrição primeiro; depois a categoria). */
export function baldeDaDespesa(e: Pick<ManualEntry, "catId" | "catName" | "desc"> & { dreGrupo?: string }, tipo: TipoNegocio): string {
  const desc = sem(e.desc);
  const cat = sem(e.catName);
  const classe = explicarClassificacao({ catId: e.catId, catName: e.catName, desc: e.desc, dreGrupo: e.dreGrupo });
  // Escolha feita na despesa (CMV/CMO/imposto) manda.
  const escolhido = e.dreGrupo === "cmv" || e.dreGrupo === "cmo" || e.dreGrupo === "imposto" ? e.dreGrupo : "";
  if (!escolhido) {
    for (const [id, re] of BALDES) if (re.test(desc)) return id;
    if (ehConfig(tipo)) for (const [id, re] of BALDES_EXTRA) if (re.test(desc)) return id;
    // Plano de Contas ou palavra da descrição (ex.: “motoboy” → CMO, “frete” → CMV) vale mais que o nome
    // genérico da categoria (“Outros / Tarifas bancárias”), igual ao DRE.
    const pelaDescricaoOuPlano = (classe.origem === "descricao" || classe.origem === "plano") && classe.grupo !== "outra";
    if (!pelaDescricaoOuPlano) {
      const naCategoria = BALDES.filter(([, re]) => re.test(cat)).map(([id]) => id);
      // “Utilidades (Água, Luz, Net)”: várias contas de consumo juntas.
      if (naCategoria.length > 1 && naCategoria.every((id) => UTIL.includes(id))) return "utilidades";
      if (naCategoria.length) return naCategoria[0];
      if (ehConfig(tipo)) for (const [id, re] of BALDES_EXTRA) if (re.test(cat)) return id;
    }
  }
  const g = classe.grupo;
  if (g === "imposto") return "impostos";
  if (g === "cmo") return tipo === "restaurante" ? "cmo" : "folha";
  if (g === "cmv") return tipo === "lavanderia" ? "produtos" : "cmv";
  // (nas categorias novas, “cmv” vira mercadoria, produtos, material didático ou insumos, conforme o tipo)
  if (/utilidade/.test(cat)) return "utilidades";
  return "outras";
}

const NOMES: Record<string, string> = {
  utilidades: "Energia + água + gás",
  energia: "Energia elétrica",
  agua: "Água e esgoto",
  gas: "Gás",
  produtos: "Produtos de lavagem",
  manutencao: "Manutenção das máquinas",
  ocupacao: "Aluguel, condomínio e IPTU",
  royalties: "Royalties e fundo de marketing",
  taxas: "Taxas de cartão e bancárias",
  folha: "Folha / atendentes",
  impostos: "Impostos",
  resultado: "Resultado (lucro)",
  cmv: "CMV (mercadoria e insumos)",
  cmo: "CMO (mão de obra)",
  prime: "Prime cost (CMV + CMO)",
  delivery: "Comissões de delivery",
  marketing: "Marketing e anúncios",
  sistemas: "Sistemas e tecnologia",
  margem: "Margem bruta",
};
const AJUDA: Record<string, string> = {
  utilidades: "O maior custo de uma lavanderia: cada ciclo gasta energia, água e gás.",
  energia: "Secadoras e lavadoras. Sobe com filtro sujo, resistência ruim e tarifa de ponta.",
  agua: "Lavadoras. Sobe com vazamento e ciclos de enxágue a mais.",
  gas: "Secadoras a gás. Sobe com duto/filtro entupido e queimador desregulado.",
  produtos: "Sabão, amaciante e químicos. Sobe com dosagem errada e desperdício.",
  manutencao: "Conserto e peças. Máquina parada é venda perdida.",
  ocupacao: "Custo fixo do ponto.",
  royalties: "Pago à franqueadora sobre o faturamento.",
  taxas: "Maquininha, antecipação e tarifas do banco.",
  folha: "Atendentes e diaristas da loja.",
  impostos: "DAS / tributos sobre o faturamento.",
  resultado: "O que sobra depois de todas as despesas.",
  cmv: "Mercadoria, insumos e frete de compra.",
  cmo: "Salários, encargos, freelancers, vale-transporte e motoboys.",
  prime: "CMV + CMO: o principal indicador de custo de restaurante (ideal até 60–65%).",
  delivery: "Comissões e taxas de iFood, 99, Keeta etc.",
  marketing: "Anúncios, redes sociais, panfletos e agência.",
  sistemas: "Sistemas, licenças, internet e telefone.",
  margem: "Faturamento menos o custo da mercadoria.",
};

function avaliar(pct: number | null, f: Faixa | undefined, maiorMelhor = false): Avaliacao {
  if (pct == null || !f) return "sem";
  if (maiorMelhor) return pct < f.min ? "atencao" : pct > f.max ? "bom" : "ok";
  return pct > f.max ? "atencao" : pct < f.min ? "bom" : "ok";
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const p1 = (v: number | null) => (v == null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);

/**
 * Indicadores do tipo de negócio no período [ini, fim] (AAAA-MM-DD), para as unidades informadas.
 * `lancamentos` e `vendas` já podem vir de toda a rede: o filtro por unidade e data é feito aqui.
 */
export function indicadoresDoSegmento(
  tipo: TipoNegocio,
  lancamentos: ManualEntry[],
  vendas: VendaDiaria[],
  unidades: string[],
  ini: string,
  fim: string,
  mesFarol?: string,
  /** Soma da medida de tamanho das unidades (máquinas, lugares, m², alunos…), para “faturamento por …”. */
  capacidade?: { quantidade: number; rotulo: string; indicador: string; por: "dia" | "mes" },
): ResultadoSegmento {
  const doEscopo = (t: string | undefined) => unidades.includes(String(t || ""));
  const noPeriodo = (d: string | undefined) => { const x = String(d || "").slice(0, 10); return x >= ini && x <= fim; };
  const somas: Record<string, number> = {};
  let fat = 0;
  let despesas = 0;
  for (const e of lancamentos || []) {
    if (!doEscopo(e.tenant) || !noPeriodo(e.date) || isIntercompanyEntry(e) || (e as any).isIntercompany) continue;
    const v = Math.abs(Number(e.value) || 0);
    if (!v) continue;
    if (e.type === "entrada") { fat += v; continue; }
    if (e.type !== "despesa") continue;
    despesas += v;
    const b = baldeDaDespesa(e, tipo);
    somas[b] = (somas[b] || 0) + v;
  }
  const s = (k: string) => somas[k] || 0;
  const pct = (v: number) => (fat > 0 ? Math.round((v / fat) * 1000) / 10 : null);
  const faixas = tipo === "lavanderia" ? FAIXAS_LAVANDERIA : FAIXAS_RESTAURANTE;
  const ind = (id: string, valor: number, maiorMelhor = false): IndicadorSegmento => {
    const p = pct(valor);
    return { id, nome: NOMES[id] || id, valor: r2(valor), pct: p, faixa: faixas[id], maiorMelhor, avaliacao: avaliar(p, faixas[id], maiorMelhor), ajuda: AJUDA[id] || "" };
  };
  const soma = (ids: string[]) => ids.reduce((t, k) => t + s(k), 0);
  const resultado = fat - despesas;
  const utilidades = s("energia") + s("agua") + s("gas") + s("utilidades");

  let indicadores: IndicadorSegmento[];
  // Custos que andam junto com a venda (variáveis) e os que não andam (fixos), para o ponto de equilíbrio.
  let variaveis: number;
  if (ehConfig(tipo)) {
    const cfg = CONFIG_CATEGORIA[tipo];
    const custoMercadoria = soma(cfg.indicadores.find((i) => i.id === "cmv")?.soma || []);
    indicadores = cfg.indicadores.map((c) => {
      const valor = c.id === "resultado" ? fat - despesas : c.id === "margem" ? fat - custoMercadoria : soma(c.soma || []);
      const p = pct(valor);
      return { id: c.id, nome: c.nome || NOMES[c.id] || c.id, valor: r2(valor), pct: p, faixa: c.faixa, maiorMelhor: Boolean(c.maiorMelhor),
        avaliacao: avaliar(p, c.faixa, Boolean(c.maiorMelhor)), ajuda: c.ajuda || AJUDA[c.id] || "" };
    });
    variaveis = soma(cfg.variaveis);
  } else if (tipo === "lavanderia") {
    indicadores = [
      ind("utilidades", utilidades), ind("energia", s("energia")), ind("agua", s("agua")), ind("gas", s("gas")),
      ind("produtos", s("produtos")), ind("manutencao", s("manutencao")), ind("ocupacao", s("ocupacao")),
      ind("royalties", s("royalties")), ind("taxas", s("taxas")), ind("folha", s("folha")), ind("impostos", s("impostos")),
      ind("resultado", resultado, true),
    ];
    variaveis = utilidades + s("produtos") + s("royalties") + s("taxas") + s("impostos");
  } else {
    const cmv = s("cmv") + s("produtos");
    const cmo = s("cmo") + s("folha");
    indicadores = [
      ind("cmv", cmv), ind("cmo", cmo), ind("prime", cmv + cmo), ind("ocupacao", s("ocupacao")), ind("delivery", s("delivery")),
      ind("taxas", s("taxas")), ind("utilidades", utilidades), ind("royalties", s("royalties")), ind("impostos", s("impostos")),
      ind("resultado", resultado, true),
    ];
    variaveis = cmv + s("delivery") + s("taxas") + s("royalties") + s("impostos");
  }
  const fixos = Math.max(0, despesas - variaveis);
  const variaveisPct = fat > 0 ? variaveis / fat : 0;
  const necessario = fat > 0 && variaveisPct < 1 ? r2(fixos / (1 - variaveisPct)) : null;
  const folgaPct = necessario && necessario > 0 ? Math.round(((fat - necessario) / necessario) * 1000) / 10 : null;

  // Vendas digitadas (fechamento do dia): dia da semana e delivery.
  const vendasPer = (vendas || []).filter((v) => doEscopo(v.tenantId) && noPeriodo(v.data) && !v.semVenda);
  const porData = new Map<string, number>();
  let totalVendas = 0;
  let delivery = 0;
  for (const v of vendasPer) {
    const t = Number(v.total) || 0;
    porData.set(v.data, (porData.get(v.data) || 0) + t);
    totalVendas += t;
    delivery += Number(v.valores?.delivery) || 0;
  }
  const semana = DIAS.map((nome, dia) => ({ nome, soma: 0, dias: 0, dia }));
  for (const [data, t] of porData) {
    const [y, m, d] = data.split("-").map(Number);
    if (!y || !m || !d) continue;
    const w = new Date(y, m - 1, d).getDay();
    semana[w].soma += t;
    semana[w].dias += 1;
  }
  const comDados = semana.filter((x) => x.dias > 0).map((x) => ({ nome: x.nome, media: r2(x.soma / x.dias) })).sort((a, b) => b.media - a.media);
  const diaSemana = { melhor: comDados.length >= 2 ? comDados[0] : undefined, pior: comDados.length >= 2 ? comDados[comDados.length - 1] : undefined, dias: porData.size };

  const res: ResultadoSegmento = {
    tipo, faturamento: r2(fat), despesas: r2(despesas), indicadores,
    pontoEquilibrio: { fixos: r2(fixos), variaveisPct: Math.round(variaveisPct * 1000) / 10, necessario, folgaPct },
    diaSemana, acoes: [],
  };
  if (capacidade && capacidade.quantidade > 0 && fat > 0) {
    const [ya, ma, da] = ini.split("-").map(Number);
    const [yb, mb, db] = fim.split("-").map(Number);
    const dias = Math.max(1, Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000) + 1);
    const divisor = capacidade.por === "dia" ? dias : Math.max(1, dias / 30);
    res.capacidade = { rotulo: capacidade.rotulo, indicador: capacidade.indicador, quantidade: capacidade.quantidade, valor: r2(fat / capacidade.quantidade / divisor), por: capacidade.por };
  }
  if (tipo === "restaurante" && totalVendas > 0) res.delivery = { total: r2(delivery), pct: Math.round((delivery / totalVendas) * 1000) / 10 };
  if (tipo === "restaurante" && mesFarol) {
    const f = farolDoMes(vendas || [], mesFarol, unidades);
    res.farol = { nivel: f.nivel, nome: FAROL_INFO[f.nivel].nome, total: f.total, semJustificativa: f.semJustificativa, mes: mesFarol };
  }
  res.acoes = acoesSugeridas(res);
  return res;
}

/** Ações sugeridas, por regra, a partir dos indicadores fora da faixa (as mais urgentes primeiro). */
export function acoesSugeridas(r: ResultadoSegmento): AcaoSugerida[] {
  const a: AcaoSugerida[] = [];
  const get = (id: string) => r.indicadores.find((i) => i.id === id);
  const fora = (id: string) => get(id)?.avaliacao === "atencao";
  const txt = (id: string) => { const i = get(id)!; return `${i.nome} em ${p1(i.pct)} do faturamento (referência ${i.faixa?.min}% a ${i.faixa?.max}%)`; };
  if (r.faturamento <= 0) {
    return [{ prioridade: "media", titulo: "Lançar o faturamento do período", texto: "Sem entradas no período não dá para medir os indicadores. Importe o extrato ou lance as vendas." }];
  }
  const pe = r.pontoEquilibrio;
  if (pe.necessario != null && pe.folgaPct != null && pe.folgaPct < 0) {
    const falta = pe.necessario - r.faturamento;
    a.push({ prioridade: "alta", titulo: "Faturamento abaixo do ponto de equilíbrio", indicador: "resultado",
      texto: `Faltam ${brl(falta)} no período para empatar (precisa de ${brl(pe.necessario)}). ${r.diaSemana.pior ? `Foque no dia mais fraco (${r.diaSemana.pior.nome}, média ${brl(r.diaSemana.pior.media)}) com promoção ou parceria. ` : ""}Revise os custos fixos (${brl(pe.fixos)}).` });
  }
  if (r.tipo === "lavanderia") {
    if (fora("utilidades")) a.push({ prioridade: "alta", titulo: "Reduzir energia, água e gás", indicador: "utilidades", texto: `${txt("utilidades")}. Limpe o filtro de fiapos das secadoras todo dia, confira vazamentos e o hidrômetro toda semana, regule os ciclos e veja com a distribuidora a tarifa fora de ponta.` });
    if (fora("energia")) a.push({ prioridade: "media", titulo: "Energia acima da referência", indicador: "energia", texto: `${txt("energia")}. Revise resistências e filtros, troque lâmpadas por LED e evite secagem com a máquina pela metade.` });
    if (fora("agua")) a.push({ prioridade: "media", titulo: "Água acima da referência", indicador: "agua", texto: `${txt("agua")}. Procure vazamento (válvulas e mangueiras), confira o nível de água dos ciclos e leia o hidrômetro com a loja fechada.` });
    if (fora("gas")) a.push({ prioridade: "media", titulo: "Gás acima da referência", indicador: "gas", texto: `${txt("gas")}. Limpe dutos e filtros das secadoras, regule os queimadores e negocie o contrato do gás.` });
    if (fora("produtos")) a.push({ prioridade: "media", titulo: "Produtos de lavagem acima da referência", indicador: "produtos", texto: `${txt("produtos")}. Confira a dosagem automática das bombas, o estoque e o preço do fornecedor.` });
    if (fora("manutencao")) a.push({ prioridade: "media", titulo: "Manutenção alta", indicador: "manutencao", texto: `${txt("manutencao")}. Faça um plano de manutenção preventiva por máquina: quebra repetida custa conserto e venda perdida.` });
    if (fora("ocupacao")) a.push({ prioridade: "baixa", titulo: "Aluguel pesando", indicador: "ocupacao", texto: `${txt("ocupacao")}. Renegocie o aluguel/condomínio ou aumente o uso da loja nos horários vazios.` });
    if (fora("taxas")) a.push({ prioridade: "baixa", titulo: "Taxas de cartão altas", indicador: "taxas", texto: `${txt("taxas")}. Compare as taxas da maquininha, evite antecipação e incentive o PIX.` });
    if (r.diaSemana.pior && r.diaSemana.melhor && r.diaSemana.pior.media < r.diaSemana.melhor.media * 0.6) {
      a.push({ prioridade: "baixa", titulo: `Movimentar a ${r.diaSemana.pior.nome}`, texto: `A ${r.diaSemana.pior.nome} vende ${brl(r.diaSemana.pior.media)} em média, contra ${brl(r.diaSemana.melhor.media)} na ${r.diaSemana.melhor.nome}. Ofereça desconto ou combo lavar + secar nesse dia e parcerias com condomínios próximos.` });
    }
  } else if (ehConfig(r.tipo)) {
    a.push(...acoesCategoria(r.tipo, fora, txt));
    if (r.diaSemana.pior && r.diaSemana.melhor && r.diaSemana.pior.media < r.diaSemana.melhor.media * 0.6) {
      a.push({ prioridade: "baixa", titulo: `Movimentar a ${r.diaSemana.pior.nome}`, texto: `A ${r.diaSemana.pior.nome} vende ${brl(r.diaSemana.pior.media)} em média, contra ${brl(r.diaSemana.melhor.media)} na ${r.diaSemana.melhor.nome}. Faça uma oferta ou agenda especial nesse dia.` });
    }
  } else {
    if (fora("prime")) a.push({ prioridade: "alta", titulo: "Prime cost acima de 65%", indicador: "prime", texto: `${txt("prime")}. CMV + mão de obra altos apertam o caixa: ataque primeiro o maior dos dois.` });
    if (fora("cmv")) a.push({ prioridade: "alta", titulo: "Baixar o CMV", indicador: "cmv", texto: `${txt("cmv")}. Revise ficha técnica e porcionamento, faça inventário semanal, controle o desperdício, cote fornecedores e reveja o preço dos pratos com menor margem.` });
    if (fora("cmo")) a.push({ prioridade: "alta", titulo: "Ajustar a mão de obra", indicador: "cmo", texto: `${txt("cmo")}. Monte a escala pelo movimento de cada dia e horário, controle horas extras e use freelancer só nos picos.` });
    if (fora("delivery")) a.push({ prioridade: "media", titulo: "Comissões de delivery altas", indicador: "delivery", texto: `${txt("delivery")}. Incentive o pedido direto (WhatsApp/site), reveja os preços no app e as promoções pagas.` });
    if (fora("ocupacao")) a.push({ prioridade: "baixa", titulo: "Aluguel pesando", indicador: "ocupacao", texto: `${txt("ocupacao")}. Renegocie ou aumente as vendas nos horários vazios.` });
    if (fora("taxas")) a.push({ prioridade: "baixa", titulo: "Taxas de cartão altas", indicador: "taxas", texto: `${txt("taxas")}. Compare as taxas da maquininha, evite antecipação e incentive o PIX.` });
    if (fora("utilidades")) a.push({ prioridade: "baixa", titulo: "Energia, água e gás altos", indicador: "utilidades", texto: `${txt("utilidades")}. Confira vedação de câmaras frias, vazamentos e o desligamento de equipamentos fora do horário.` });
    if (r.farol && (r.farol.nivel === "vermelho" || r.farol.nivel === "critico")) {
      a.push({ prioridade: "alta", titulo: `Farol do caixa: ${r.farol.nome}`, texto: `${brl(r.farol.total)} não entraram no caixa neste mês${r.farol.semJustificativa > 0 ? ` (${brl(r.farol.semJustificativa)} sem justificativa)` : ""}. Confira o caixa na troca de turno, exija motivo em toda retirada e revise cortesias e cancelamentos.` });
    } else if (r.farol && r.farol.nivel === "amarelo") {
      a.push({ prioridade: "media", titulo: "Farol do caixa em atenção", texto: `${brl(r.farol.total)} não entraram no caixa neste mês. Acompanhe para não passar de R$ 200.` });
    }
    if (r.diaSemana.pior && r.diaSemana.melhor && r.diaSemana.pior.media < r.diaSemana.melhor.media * 0.6) {
      a.push({ prioridade: "baixa", titulo: `Movimentar a ${r.diaSemana.pior.nome}`, texto: `A ${r.diaSemana.pior.nome} vende ${brl(r.diaSemana.pior.media)} em média, contra ${brl(r.diaSemana.melhor.media)} na ${r.diaSemana.melhor.nome}. Teste um prato do dia, happy hour ou promoção no delivery nesse dia.` });
    }
  }
  const res = get("resultado");
  if (res && res.avaliacao === "atencao" && !a.some((x) => x.indicador === "resultado")) {
    a.push({ prioridade: "alta", titulo: "Resultado abaixo da referência", indicador: "resultado", texto: `${txt("resultado")}. Veja acima quais custos estão fora da faixa.` });
  }
  if (!a.length) a.push({ prioridade: "baixa", titulo: "Indicadores dentro da faixa", texto: "Nada fora da referência no período. Mantenha o acompanhamento semanal." });
  const peso = { alta: 0, media: 1, baixa: 2 } as const;
  return a.sort((x, y) => peso[x.prioridade] - peso[y.prioridade]);
}

/** Ações por indicador fora da faixa nas categorias novas. */
function acoesCategoria(tipo: TipoConfig, fora: (id: string) => boolean, txt: (id: string) => string): AcaoSugerida[] {
  const a: AcaoSugerida[] = [];
  const add = (id: string, prioridade: AcaoSugerida["prioridade"], titulo: string, dica: string) => { if (fora(id)) a.push({ prioridade, titulo, indicador: id, texto: `${txt(id)}. ${dica}` }); };
  const DICAS: Record<TipoConfig, Array<[string, AcaoSugerida["prioridade"], string, string]>> = {
    varejo: [
      ["cmv", "alta", "Baixar o custo da mercadoria", "Negocie prazo e preço com fornecedores, compre pelo giro (curva ABC), reduza a quebra e reveja o preço dos itens com menor margem."],
      ["margem", "alta", "Margem bruta baixa", "Reveja a precificação (markup), limite descontos e promova os itens de maior margem."],
      ["folha", "media", "Equipe de vendas pesando", "Ajuste a escala ao movimento da loja e ligue a comissão à meta de vendas."],
      ["ocupacao", "baixa", "Aluguel pesando", "Renegocie o aluguel ou aumente o faturamento por m² com vitrine e exposição melhores."],
      ["marketing", "baixa", "Marketing alto", "Meça o retorno de cada campanha e corte o que não traz venda."],
      ["taxas", "baixa", "Taxas de cartão e marketplace altas", "Compare as taxas da maquininha e dos marketplaces e incentive o PIX."],
    ],
    servicos: [
      ["folha", "alta", "Equipe técnica pesando", "Meça as horas faturadas por profissional, reduza o tempo ocioso e reveja o preço da hora."],
      ["ocupacao", "baixa", "Aluguel pesando", "Avalie espaço menor ou trabalho remoto para parte da equipe."],
      ["marketing", "media", "Marketing alto", "Meça o custo por cliente novo e invista nos canais que mais trazem contrato."],
      ["sistemas", "baixa", "Sistemas caros", "Cancele licenças sem uso e junte ferramentas repetidas."],
      ["taxas", "baixa", "Taxas altas", "Prefira PIX e boleto para contratos recorrentes."],
    ],
    academia: [
      ["folha", "alta", "Folha acima da referência", "Ajuste a grade de aulas ao horário de pico e reveja aulas com pouca presença."],
      ["ocupacao", "alta", "Aluguel pesando", "Aumente o número de alunos ativos ou renegocie o aluguel: na academia o espaço é o custo fixo mais alto."],
      ["utilidades", "media", "Energia e água altas", "Programe o ar-condicionado, troque lâmpadas por LED e controle o tempo de banho."],
      ["manutencao", "media", "Manutenção dos aparelhos alta", "Faça manutenção preventiva por aparelho e avalie contrato com a assistência técnica."],
      ["marketing", "media", "Marketing alto", "Meça o custo por matrícula e reforce indicação de alunos e reativação de ex-alunos."],
    ],
    beleza: [
      ["cmv", "alta", "Produtos acima da referência", "Controle a dosagem por serviço, faça inventário e negocie com distribuidores."],
      ["folha", "alta", "Comissões e folha altas", "Reveja a tabela de comissões por serviço e ajuste a escala à agenda."],
      ["ocupacao", "media", "Aluguel pesando", "Aumente a ocupação das cadeiras nos horários vazios com pacotes e agenda online."],
      ["marketing", "baixa", "Marketing alto", "Invista em retorno de clientes (lembrete por WhatsApp) antes de buscar clientes novos."],
      ["taxas", "baixa", "Taxas de cartão altas", "Compare as taxas da maquininha e incentive o PIX."],
    ],
    educacao: [
      ["folha", "alta", "Folha dos professores alta", "Junte turmas pequenas, reveja a grade e o número de alunos por turma."],
      ["ocupacao", "media", "Aluguel pesando", "Use as salas em mais horários (manhã, tarde, noite e sábado)."],
      ["cmv", "media", "Material didático caro", "Negocie o material com a editora ou inclua o custo na mensalidade."],
      ["marketing", "media", "Marketing alto", "Meça o custo por matrícula e reforce rematrícula e indicação."],
      ["taxas", "baixa", "Taxas altas", "Use cobrança recorrente no PIX ou boleto e acompanhe a inadimplência."],
    ],
    saude: [
      ["folha", "alta", "Repasse e equipe altos", "Reveja os repasses por procedimento e encaixe a agenda para reduzir horários vazios."],
      ["ocupacao", "media", "Aluguel pesando", "Aumente a ocupação das salas (mais turnos ou sublocação de horários)."],
      ["cmv", "media", "Insumos acima da referência", "Padronize o kit por procedimento, controle o estoque e a validade."],
      ["marketing", "baixa", "Marketing alto", "Meça o custo por paciente novo e reforce o retorno e a indicação."],
      ["taxas", "baixa", "Taxas altas", "Compare as taxas de cartão e acompanhe as glosas de convênio."],
    ],
    outro: [
      ["folha", "alta", "Folha acima da referência", "Ajuste a escala ao movimento e reveja horas extras."],
      ["ocupacao", "media", "Aluguel pesando", "Renegocie o aluguel ou aumente as vendas nos horários vazios."],
      ["marketing", "baixa", "Marketing alto", "Meça o retorno de cada campanha."],
      ["taxas", "baixa", "Taxas de cartão altas", "Compare as taxas da maquininha e incentive o PIX."],
    ],
  };
  for (const [id, p, t, d] of DICAS[tipo]) add(id, p, t, d);
  return a;
}

/** Grupos para mostrar: uma marca (ou unidade) só, ou cada marca da rede com seu tipo. */
export function gruposPorMarca(businesses: Business[], franchises: FranchiseUnit[], unidadesNoEscopo: FranchiseUnit[]) {
  const porMarca = new Map<string, FranchiseUnit[]>();
  for (const u of unidadesNoEscopo) {
    const k = u.businessId || "";
    porMarca.set(k, [...(porMarca.get(k) || []), u]);
  }
  void franchises;
  return [...porMarca.entries()].map(([marcaId, unidades]) => {
    const marca = businesses.find((b) => b.id === marcaId) || null;
    return { marcaId, marca, nome: marca?.name || marcaId || "Sem marca", tipo: tipoDoNegocio(marca), unidades };
  });
}
