/**
 * Segmentos de negócio que a marca pode ter (Configurações › Modelos & Marcas e Rede e Unidades).
 * O segmento decide quais indicadores aparecem no Analítico e se CMO/CMV são mostrados.
 * Os valores antigos (restaurante, varejo, servicos, self-service, outro) continuam iguais: nada gravado muda.
 */
export const SEGMENTO_IDS = ["restaurante", "lavanderia", "varejo", "servicos", "academia", "beleza", "educacao", "saude", "self-service", "outro"] as const;
export type SegmentoId = (typeof SEGMENTO_IDS)[number];

export interface SegmentoInfo {
  v: SegmentoId;
  rotulo: string;
  /** Exemplos para a pessoa reconhecer o seu negócio na lista. */
  exemplos: string;
  /** Esconde os blocos de CMO/CMV do DRE e do Analítico. */
  ocultaCmvCmo?: boolean;
  /**
   * Medida de tamanho da unidade, usada no indicador “faturamento por …”.
   * Ex.: lavanderia → máquinas; academia → alunos ativos.
   */
  capacidade?: { rotulo: string; ajuda: string; indicador: string; por: "dia" | "mes" };
}

export const SEGMENTOS: SegmentoInfo[] = [
  { v: "restaurante", rotulo: "Restaurante / alimentação", exemplos: "restaurante, lanchonete, pizzaria, cafeteria, delivery",
    capacidade: { rotulo: "Lugares (assentos)", ajuda: "Quantos clientes cabem sentados ao mesmo tempo.", indicador: "Faturamento por lugar por dia", por: "dia" } },
  { v: "lavanderia", rotulo: "Lavanderia", exemplos: "lavanderia self-service, lavanderia com atendimento", ocultaCmvCmo: true,
    capacidade: { rotulo: "Máquinas (lavadoras + secadoras)", ajuda: "Total de lavadoras e secadoras em funcionamento na loja.", indicador: "Faturamento por máquina por dia", por: "dia" } },
  { v: "varejo", rotulo: "Varejo / loja", exemplos: "loja de roupas, calçados, cosméticos, conveniência",
    capacidade: { rotulo: "Área de vendas (m²)", ajuda: "Metros quadrados da área de vendas.", indicador: "Faturamento por m² no mês", por: "mes" } },
  { v: "servicos", rotulo: "Serviços", exemplos: "consultoria, manutenção, limpeza, assistência técnica",
    capacidade: { rotulo: "Profissionais que atendem", ajuda: "Quantas pessoas prestam o serviço.", indicador: "Faturamento por profissional no mês", por: "mes" } },
  { v: "academia", rotulo: "Academia / fitness", exemplos: "academia, estúdio de pilates, crossfit",
    capacidade: { rotulo: "Alunos ativos", ajuda: "Alunos com plano em dia.", indicador: "Receita por aluno no mês (ticket)", por: "mes" } },
  { v: "beleza", rotulo: "Beleza e estética", exemplos: "salão, barbearia, clínica de estética, depilação",
    capacidade: { rotulo: "Cadeiras / salas de atendimento", ajuda: "Postos de atendimento em uso.", indicador: "Faturamento por cadeira por dia", por: "dia" } },
  { v: "educacao", rotulo: "Educação / escola", exemplos: "escola de idiomas, cursos, reforço escolar",
    capacidade: { rotulo: "Alunos matriculados", ajuda: "Alunos com matrícula ativa.", indicador: "Receita por aluno no mês (ticket)", por: "mes" } },
  { v: "saude", rotulo: "Saúde / clínica", exemplos: "clínica, odontologia, fisioterapia, laboratório",
    capacidade: { rotulo: "Consultórios / salas", ajuda: "Salas de atendimento em uso.", indicador: "Faturamento por sala por dia", por: "dia" } },
  { v: "self-service", rotulo: "Self-service / autoatendimento", exemplos: "autoatendimento, vending, lavanderia sem atendente", ocultaCmvCmo: true,
    capacidade: { rotulo: "Máquinas / pontos de atendimento", ajuda: "Equipamentos de autoatendimento em uso.", indicador: "Faturamento por máquina por dia", por: "dia" } },
  { v: "outro", rotulo: "Outro (com equipe)", exemplos: "qualquer outro negócio" },
];

export const infoSegmento = (v?: string | null): SegmentoInfo | undefined => SEGMENTOS.find((s) => s.v === v);
export const segmentoValido = (v: unknown): v is SegmentoId => SEGMENTO_IDS.includes(String(v) as SegmentoId);
/** Texto curto para o seletor: “Lavanderia — lavanderia self-service, …”. */
export const rotuloSeletorSegmento = (s: SegmentoInfo) => `${s.rotulo}${s.ocultaCmvCmo ? " (sem CMO/CMV)" : ""}`;
