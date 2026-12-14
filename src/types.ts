export type ScreenType =
  | "home"
  | "rh"
  | "pdv"
  | "segmentacao_pdv"
  | "network"
  | "map"
  | "dashboard"
  | "dre"
  | "fees"
  | "dreparams"
  | "lancamentos"
  | "conciliation"
  | "import_base"
  | "vt"
  | "rp"
  | "pagamentos_despesas"
  | "relatorio_despesas"
  | "notas_fiscais"
  | "permissoes"
  | "tenants"
  | "employees"
  | "users"
  | "configuracao"
  | "settings"
  | "produtos"
  | "instrucoes"
  | "fluxo_caixa"
  | "plano_contas"
  | "pontos_atencao"
  | "atas_reuniao"
  | "chamados"
  | "base_conhecimento"
  | "telegram_config"
  | "relatorios_agendados"
  | "api_webhooks"
  | "seguranca_2fa"
  | "importacao_massa"
  | "cnab"
  | "log_erros"
  | "backup"
  | "freelancers"
  | "reembolsos"
  | "aprovacoes"
  | "vendas_dia"
  | "relatorios"
  | "contas_receber"
  | "historico"
  | "primeiros_passos"
  | "notificacoes"
  | "ia_config"
  | "analise_ia"
  | "perfis_paginas";

export interface ConfigItem {
  key: string;
  name: string;
  value: string;
  type: "string" | "number" | "boolean" | "select";
  category: "Geral" | "Financeiro" | "Regras de Negócio" | "Sincronização" | "Segurança" | "Operação" | string;
  description: string;
  lastModified: string;
  modifiedBy: string;
  options?: string[];
}

export type CloudConfigItem = ConfigItem;

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  key: string;
  oldValue: any;
  newValue: any;
  user: string;
  ip?: string;
}

export type BusinessSegmento = "restaurante" | "lavanderia" | "varejo" | "servicos" | "academia" | "beleza" | "educacao" | "saude" | "self-service" | "outro";

export interface Business {
  id: string;
  name: string;
  brand: string;
  color: string;
  royalty?: number;
  royaltyType?: "pct" | "fixed";
  /** Segmento do negócio — usado para exibir métricas específicas (CMO/CMV só para restaurante) */
  segmento?: BusinessSegmento;
}

export interface FranchiseUnit {
  id: string;
  businessId: string;
  name: string;
  code: string;
  resp: string;
  address: string;
  city: string;
  state?: string;
  region: string;
  lat?: number;
  lng?: number;
  coordinatesVerified?: boolean;
  faturamento: number;
  pendencias: number;
  rpDone: number;
  status: "green" | "amber" | "red" | "yellow";
  /** Define se a unidade participa dos seletores e da operação atual. */
  active?: boolean;
  email?: string;
  phone?: string;
  /** Dados fiscais usados para localizar as NF-e emitidas contra a unidade. */
  fiscal?: FranchiseFiscal;
  /** Tamanho da unidade conforme o segmento da marca (máquinas, lugares, alunos, m²…): base do “faturamento por …”. */
  capacidade?: number;
}

export interface FranchiseFiscal {
  cnpj?: string;
  razaoSocial?: string;
  inscricaoEstadual?: string;
  inscricaoMunicipal?: string;
  regimeTributario?: "simples" | "mei" | "presumido" | "real" | "";
  cep?: string;
  /** E-mail onde os fornecedores enviam o XML das notas. */
  emailXml?: string;
}

export interface DreExpenseDef {
  id: string;
  name: string;
  group: "pessoal" | "ocupacao" | "utilidades" | "franquia" | "operacional";
  pct: number;
  fromConciliation: boolean;
  icon: string;
}

export interface DreParams {
  impostos: number;
  cmv: number;
  fees: number;
  discount: number;
  despesas: Record<string, number>;
}

export interface DreExpenseItem extends DreExpenseDef {
  value: number;
}

export interface DreCalculation {
  fatBruta: number;
  desconto: number;
  receitaAjustada: number;
  impostos: number;
  receitaLiquida: number;
  cmv: number;
  taxasNegocio: number;
  lucroBruto: number;
  despesas: DreExpenseItem[];
  totalDesp: number;
  lucroLiquido: number;
  margemBruta: number;
  margemLiquida: number;
  despRatio: number;
  params: DreParams;
}

export interface PaymentMethod {
  id: string;
  name: string;
  icon: string;
  fee: number;
  prazoDias: number;
  cutoffHour: number;
  parcelas: boolean;
  bandeira: string | null;
}

export interface BusinessRule {
  maxDiscount: number;
  minTicket: number;
  advance: boolean;
}

export interface ManualEntry {
  turno?: import("./utils/vendas").TurnoCaixa | "";
  id: string;
  tenant: string;
  type: "entrada" | "despesa";
  date: string;
  value: number;
  desc: string;
  apelido?: string;
  catId: string;
  catName: string;
  pay: string;
  note?: string;
  sourceFile?: string;
  conciliationStatus?: "review" | "matched" | "rejected";
  /** Mantém a transferência no histórico, mas exclui seu valor do DRE/totais operacionais. */
  isIntercompany?: boolean;
  excludedFromDre?: boolean;
  intercompanyRuleId?: string;
  intercompanyReason?: string;
  counterpartyName?: string;
  counterpartyDocument?: string;
  sourceAccount?: string;
  destinationAccount?: string;
  /** Saída gerada pela baixa (pagamento) desta conta a pagar. */
  billId?: string;
  /** Conciliação automática: a linha do extrato casou sozinha com esta conta a pagar/receber. */
  conciliacaoAuto?: boolean;
  contaConciliadaId?: string;
  receberConciliadaId?: string;
  anexos?: Array<{ id: string; nome: string; tipo: string; tamanho: number }>;
  /** Grupo no DRE escolhido pela pessoa (CMV, CMO, despesa operacional ou imposto). Vazio = pela categoria. */
  dreGrupo?: "cmv" | "cmo" | "outra" | "imposto";
  created: string;
}

export type IntercompanyRuleScope = "rede" | "empresa" | "unidade";

export interface IntercompanyRule {
  id: string;
  name: string;
  active: boolean;
  scope: IntercompanyRuleScope;
  businessId?: string;
  tenantId?: string;
  /** Termos que devem aparecer na descrição/histórico do extrato. */
  terms: string[];
  /** CNPJ/CPF ou conta/PIX de contraparte, quando o arquivo trouxer esses dados. */
  counterpartyDocuments?: string[];
  counterpartyAccounts?: string[];
  /** Vale só para o dinheiro que chega (entrada) ou só para o que sai (saída). Sem valor: os dois. */
  direcao?: "entrada" | "saida";
  createdAt?: string;
  updatedAt?: string;
}

export interface Employee {
  id: string;
  nome: string;
  matricula: string;
  cargo: string;
  unidade: string;
  email: string;
  vt: boolean;
  vtCidade?: string;
  vtConducoes?: Array<{ id: string; nome: string; quantidade: number; tarifa: number }>;
  login?: string;
  phone?: string;
  salary?: number;
  active?: boolean;
  cpf?: string;
  admissionDate?: string;
  paymentMethod?: string;
  bank?: string;
  pixKey?: string;
  notes?: string;
  accessProfile?: "operador" | "franqueado" | "admin" | "equipe" | "dono";
}

export interface UserAccount {
  id: string;
  nome: string;
  email: string;
  login: string;
  perfil: "dono" | "equipe" | "admin" | "franqueado" | "operador" | string;
  unidade: string;
  status: "ativo" | "inativo";
  last?: string;
  /** Data e hora do último login (ISO). */
  lastLoginAt?: string;
  loginCount?: number;
  employeeId?: string;
  /** Perfil personalizado (páginas liberadas); o nível de uso (perfil) continua valendo para o alcance dos dados. */
  perfilCustomId?: string;
  /** Pode aprovar ou recusar pedidos (freelancers e reembolsos). */
  aprovador?: boolean;
}

export interface User {
  id: string;
  name: string;
  username: string;
  role: "admin" | "team" | "franchisee" | "dono" | "equipe" | "franqueado";
  tenantId?: string;
  unitName?: string;
  email?: string;
}

export interface UserSession {
  login: string;
  name: string;
  tenant: string;
  profile: "dono" | "equipe" | "admin" | "franqueado" | "operador";
  token?: string;
  expiresAt?: number;
}

export interface VTPaymentRecord {
  id: string;
  data: string;
  dias: number;
  valor: number;
  periodoRef: string;
  dataInicio?: string;
  dataFim?: string;
  metodo?: string;
  observacao?: string;
  descontoCltAbatido?: number;
  registradoPor?: string;
  /** Parte do valor que é das passagens normais (dias × diária). */
  valorPassagens?: number;
  /** Corridas extras (Uber, 99, táxi…) incluídas neste pagamento. */
  extras?: VTTransporteExtra[];
  valorExtras?: number;
}

export interface VTEmployeeItem {
  id: string;
  /** Funcionário do cadastro (aba Funcionários) a que este VT pertence. */
  employeeId?: string;
  nome: string;
  mat: string;
  setor: string;
  operadora: string;
  cartaoNumero?: string;
  tarifaIda: number;
  tarifaVolta: number;
  diasPrevistos: number;
  faltas: number;
  salarioBase: number;
  uberAdicional?: number;
  statusRecarga?: "pendente" | "processado" | "creditado" | "pago_pix";
  quantoJaFoiPagoNoMes?: number;
  diasPagosNoMes?: number;
  historicoPagamentos?: VTPaymentRecord[];
  /** Transportes usados no dia (ex.: 2 trens e 1 ônibus). Quando existe, substitui tarifaIda/tarifaVolta no cálculo. */
  trechos?: VTTrecho[];
  /** Como a pessoa recebe o VT. */
  formaPagamento?: "cartao" | "pix" | "deposito" | "dinheiro";
  pixTipo?: "cpf" | "celular" | "email" | "aleatoria";
  pixChave?: string;
  banco?: string;
  agencia?: string;
  conta?: string;
  tipoConta?: "corrente" | "poupanca";
  /** De quanto em quanto tempo o VT é pago a esta pessoa. */
  periodicidade?: "semanal" | "quinzenal" | "mensal";
  /** Dias da semana trabalhados (0 = domingo … 6 = sábado). */
  diasSemana?: number[];
  /** Quando verdadeiro, usa diasPrevistos digitado em vez de calcular pela escala. */
  diasManual?: boolean;
  /** Corridas pagas pela empresa fora do VT normal (ex.: Uber na volta para casa). Entram no VT do período da data. */
  transportesExtras?: VTTransporteExtra[];
}

export interface VTTransporteExtra {
  id: string;
  /** Data da corrida (AAAA-MM-DD). */
  data: string;
  tipo: "uber" | "99" | "taxi" | "onibus_extra" | "outro";
  trajeto: "volta" | "ida" | "ida_volta";
  valor: number;
  motivo?: string;
  registradoPor?: string;
  criadoEm?: string;
  /** Data em que a corrida foi paga (fica fora dos próximos pagamentos). */
  pagoEm?: string;
  /** Pagamento de VT que incluiu esta corrida. */
  pagamentoId?: string;
}

export interface VTTrecho {
  id: string;
  tipo: "onibus" | "trem" | "metro" | "brt" | "intermunicipal" | "van" | "barca" | "integracao" | "outro";
  tarifa: number;
  /** Quantas passagens desse transporte na ida. */
  ida: number;
  /** Quantas passagens desse transporte na volta. */
  volta: number;
}

export interface VTConfig {
  title: string;
  period: string;
  rate: number;
  days: number;
  format: "both" | "excel" | "pdf";
  prefix: string;
  pix: boolean;
  notes: boolean;
  tenant: string;
  periodoTipo?: "semanal" | "quinzenal" | "mensal";
  descontoCltPct?: number;
  diasUteisCalculados?: number;
  employees?: VTEmployeeItem[];
}

export interface BillItem {
  id: string;
  /** Nome que está no boleto (quem recebe). Contas antigas podem não ter. */
  favorecido?: string;
  /** O que é a conta (ex.: fornecedor de carnes). */
  desc: string;
  apelido?: string;
  vencimento: string;
  value: number;
  cat: string;
  status: "open" | "paid";
  payMethod: string;
  /** Rede ou unidade à qual o compromisso pertence. */
  tenantId?: string;
  businessId?: string;
  createdAt?: string;
  /** Data em que a baixa (pagamento) foi registrada. */
  paidAt?: string;
  /** Como foi paga: "conciliacao" (achada no extrato, que já é a saída) ou "manual" (baixa à mão). */
  pagoPor?: "conciliacao" | "manual";
  /** Quando a baixa foi registrada no sistema (data e hora) e por quem. */
  baixaEm?: string;
  baixaPor?: string;
  /** Grupo no DRE escolhido pela pessoa (CMV, CMO, despesa operacional ou imposto). Vazio = pela categoria. */
  dreGrupo?: "cmv" | "cmo" | "outra" | "imposto";
  /** Boleto, nota ou comprovante anexado. */
  anexos?: Array<{ id: string; nome: string; tipo: string; tamanho: number }>;
}

export interface SystemSettings {
  appName: string;
  companyName: string;
  cnpjMatriz: string;
  theme?: string;
  currency?: string;
  autoSync?: boolean;
  syncInterval?: number;
  contactEmail?: string;
  /** Token da API do Focus NFe (ou compatível) para buscar/validar NF-e na SEFAZ */
  nfeApiToken?: string;
  /** Ambiente da API NF-e: "homologacao" | "producao" */
  nfeApiAmbiente?: "homologacao" | "producao";
}

export interface HomologatedProduct {
  id: string;
  name: string;
  category: string;
  supplierId: string;
  supplierName: string;
  sku?: string;
  brand?: string;
  unit?: string;
  status: "ativo" | "inativo" | "pendente" | string;
  notes?: string;
}

export interface RegisteredSupplier {
  id: string;
  name: string;
  tradeName?: string;
  document?: string;
  contact?: string;
  city?: string;
  businessId?: string;
  tenantId?: string;
  categories?: string[];
  status: "ativo" | "inativo" | "pendente" | string;
}

export interface RoutineRP {
  id: string;
  name: string;
  desc: string;
  sched: string;
  status: "done" | "sched" | "idle";
}

export interface ConciliationItem {
  entryId?: string;
  /** Linha lida de um arquivo e ainda não confirmada na base. */
  isImportPreview?: boolean;
  sourceFile?: string;
  date: string;
  desc: string;
  apelido?: string;
  value: string;
  numericValue: number;
  categoria: string;
  match: string;
  status: "match" | "review";
  label: string;
  tone: "green" | "amber" | "red";
  toDre?: boolean;
  isIntercompany?: boolean;
  intercompanyRuleId?: string;
  intercompanyReason?: string;
  counterpartyName?: string;
  counterpartyDocument?: string;
  sourceAccount?: string;
  destinationAccount?: string;
  previsao?: string;
  /** Casou sozinha com uma conta a pagar/receber (selo "conciliado automaticamente"). */
  conciliacaoAuto?: boolean;
  contaConciliadaId?: string;
  receberConciliadaId?: string;
  /** Sugestão de baixa (mesmo valor, nome ou vencimento parecidos): só baixa quando a pessoa confirma. */
  sugestaoContaId?: string;
  sugestaoReceberId?: string;
  /** Esta saída do extrato já foi lançada pela baixa manual de uma conta (id desse lançamento): não entra de novo. */
  jaLancadoEntryId?: string;
}

// ─── Notas Fiscais ───────────────────────────────────────────────────────────

export type NfStatus =
  | "pendente"    // importada mas não confirmada
  | "confirmada"  // compra confirmada no sistema
  | "rejeitada"   // NF inválida ou compra não reconhecida
  | "importada";  // enviada para contas a pagar

export interface NotaFiscal {
  id: string;
  /** Chave de acesso da NF-e (44 dígitos). */
  chaveAcesso?: string;
  numero: string;
  serie?: string;
  dataEmissao: string;
  /** CNPJ do emitente. */
  cnpjEmitente: string;
  nomeEmitente: string;
  /** CNPJ do destinatário (unidade). */
  cnpjDestinatario?: string;
  tenantId: string;
  valor: number;
  descricao?: string;
  status: NfStatus;
  /** A NF é válida na Receita Federal? */
  validaNaReceita?: boolean;
  /** Data em que a validação foi feita. */
  validadaEm?: string;
  /** ID do BillItem gerado ao importar para contas a pagar. */
billId?: string;
  /** Classificação escolhida ao dar "de acordo": custo de mercadoria (CMV) ou de mão de obra (CMO). */
  tipoCusto?: "cmv" | "cmo";
  /** A pessoa marcou que NÃO está de acordo (nota/boleto não reconhecido ou falso): não entra na plataforma. */
  recusadaManualmente?: boolean;
  /** Indica se veio de um XML ou foi digitada manualmente. */
  origem: "xml" | "manual" | "receita";
  /** Itens da NF (do XML). */
  itens?: NfItem[];
  createdAt: string;
  createdBy?: string;
  xmlRaw?: string;
  /** Vencimento da duplicata (do XML), usado na conta a pagar. */
  vencimento?: string;
  /** Por que a nota não passou na validação (fica no histórico). */
  motivosInvalida?: string[];
}

export interface NfItem {
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  ncm?: string;
  cfop?: string;
}

export interface CertificadoDigital {
  id: string;
  cnpj: string;
  razaoSocial: string;
  validade: string;
  status: "valido" | "vencido" | "vence_em_breve";
  tenantId?: string;
  registradoEm: string;
  registradoPor?: string;
}

// ─── Métricas Restaurante ────────────────────────────────────────────────────

export interface RestauranteParams {
  /** % do faturamento destinado a mão de obra. */
  cmoMeta: number;
  /** % do faturamento destinado a custo de mercadoria. */
  cmvMeta: number;
}

export interface RestauranteMetrics {
  faturamento: number;
  cmo: number;
  cmoPct: number;
  cmv: number;
  cmvPct: number;
  ebitda: number;
  ebitdaPct: number;
  lucroLiquido: number;
  margemLiquida: number;
}

export interface RoyaltyHistoryEntry {
  id: string;
  businessId: string;
  businessName?: string;
  date: string;
  type: "pct" | "fixed";
  value: number;
  user: string;
}

export interface CloudState {
  version?: number;
  /** RH, PDV e Segmentação PDV (módulos novos da cópia de teste). */
  rhColaboradores?: any[]; rhEscalas?: any[]; rhPontos?: any[]; rhOcorrencias?: any[];
  pdvProdutos?: any[]; pdvComandas?: any[]; pdvConfig?: any[]; segConfig?: any[];
  /** Quando o Dono apagou os dados operacionais (e a marca assinada pelo servidor). */
  operationalClearedAt?: string;
  operationalClearToken?: string;
  businesses: Business[];
  franchises: FranchiseUnit[];
  employees: Employee[];
  users: UserAccount[];
  manualEntries: ManualEntry[];
  /** Compromissos de contas a pagar persistidos. */
  bills?: BillItem[];
  configs: ConfigItem[];
  cloudConfigs?: ConfigItem[];
  auditLogs?: AuditLog[];
  dreParams: Record<string, DreParams>;
  paymentMethods: PaymentMethod[] | Record<string, PaymentMethod[]>;
  businessRules: BusinessRule | Record<string, BusinessRule>;
  royalties: Record<string, number>;
  matrizFunds?: Record<string, number>;
  royaltyHistory?: RoyaltyHistoryEntry[];
  permissions: Record<string, any>;
  vtConfigs: Record<string, VTConfig>;
  systemSettings: SystemSettings;
  products?: HomologatedProduct[];
  suppliers?: RegisteredSupplier[];
  intercompanyRules?: IntercompanyRule[];
  intercompanySeedVersion?: number;
  accessVault?: string;
  notasFiscais?: NotaFiscal[];
  certificadosDigitais?: CertificadoDigital[];
  restauranteParams?: Record<string, RestauranteParams>;
  /** Certificados digitais cifrados pelo servidor (só ele consegue abrir). */
  nfeCertVault?: string;
  lastUpdated: string;
  // ── Novas funcionalidades (additive — nunca quebram dados existentes) ──
  planoContas?: PlanoContaItem[];
  atasReunioes?: AtaReuniao[];
  chamados?: Chamado[];
  baseConhecimento?: ArtigoConhecimento[];
  telegramConfig?: TelegramConfig;
  relatoriosAgendados?: RelatorioAgendado[];
  freelancers?: import("./utils/solicitacoes").Freelancer[];
  solicitacoesPagamento?: import("./utils/solicitacoes").Solicitacao[];
  vendasDiarias?: import("./utils/vendas").VendaDiaria[];
  contasReceber?: import("./utils/contasReceber").ContaReceber[];
  pontosAtencao?: PontoAtencao[];
  webhooks?: WebhookConfig[];
}

// ─── Plano de Contas ─────────────────────────────────────────────────────────
export interface PlanoContaItem {
  id: string;
  codigo: string;
  nome: string;
  tipo: "receita" | "custo" | "despesa" | "ativo" | "passivo";
  dreGrupo?: string;
  businessId?: string;
  pai?: string;
  editavel?: boolean;
  ativo: boolean;
  criadoEm: string;
}

// ─── Atas de Reunião ─────────────────────────────────────────────────────────
export interface AtaReuniao {
  id: string;
  unidadeId: string;
  businessId?: string;
  titulo?: string;
  data: string;
  participantes: string | string[];
  pauta: string;
  decisoes: string;
  acoes?: Array<{ id: string; descricao: string; responsavel?: string; prazo?: string; concluida: boolean }>;
  proximaReuniao?: string;
  criadoPor: string;
  autorNome?: string;
  tenantId?: string;
  criadoEm: string;
}

// ─── Chamados ────────────────────────────────────────────────────────────────
export type ChamadoStatus = "aberto" | "em_andamento" | "aguardando" | "resolvido" | "fechado";
export type ChamadoPrioridade = "baixa" | "media" | "alta" | "critica" | "urgente";

export interface ChamadoMensagem {
  id: string;
  autor?: string;
  autorId?: string;
  autorNome?: string;
  texto: string;
  criadoEm: string;
}

export interface Chamado {
  id: string;
  titulo: string;
  descricao: string;
  unidadeId?: string;
  businessId?: string;
  status: ChamadoStatus;
  prioridade: ChamadoPrioridade;
  categoria: string;
  mensagens: ChamadoMensagem[];
  criadoPor?: string;
  autorId?: string;
  autorNome?: string;
  criadoEm: string;
  atualizadoEm: string;
  resolvidoEm?: string;
}

// ─── Base de Conhecimento ────────────────────────────────────────────────────
export interface ArtigoConhecimento {
  id: string;
  titulo: string;
  conteudo: string;
  categoria: string;
  tags: string[];
  publicado?: boolean;
  criadoPor?: string;
  autorId?: string;
  autorNome?: string;
  curtidas?: number;
  visualizacoes?: number;
  criadoEm: string;
  atualizadoEm: string;
}

// ─── Telegram ────────────────────────────────────────────────────────────────
export interface TelegramSubscriber {
  userId: string;
  chatId: string;
  nome?: string;
  unidades: string[];
  eventos: string[];
  ativo: boolean;
  vinculadoEm: string;
}

export interface TelegramConfig {
  botToken?: string;
  botUsername?: string;
  enabled?: boolean;
  subscribers: TelegramSubscriber[];
  eventosAtivos?: string[];
}

// ─── Relatórios Agendados ────────────────────────────────────────────────────
export interface RelatorioAgendado {
  id: string;
  nome: string;
  tipo: "dre" | "fluxo_caixa" | "lancamentos" | "pontos_atencao" | "resumo_rede" | "financeiro" | "desempenho" | "inadimplencia" | "ranking_unidades" | "personalizado";
  unidadeId?: string;
  businessId?: string;
  frequencia: "diario" | "semanal" | "mensal" | "quinzenal";
  diaSemana?: number;
  diaMes?: number;
  diaDoMes?: number;
  horario: string;
  destino?: "telegram" | "email";
  canais?: string[];
  destinatario?: string;
  destinatarios?: string[];
  ativo: boolean;
  ultimoEnvio?: string;
  criadoEm: string;
}

// ─── Pontos de Atenção ───────────────────────────────────────────────────────
export type PontoAtencaoSeveridade = "info" | "atencao" | "critico";

export interface PontoAtencao {
  id: string;
  tipo: string;
  titulo: string;
  descricao: string;
  unidadeId?: string;
  businessId?: string;
  severidade: PontoAtencaoSeveridade;
  resolvidoEm?: string;
  notificadoTelegram?: boolean;
  criadoEm: string;
}

// ─── Webhooks / API ──────────────────────────────────────────────────────────
export interface WebhookConfig {
  id: string;
  nome: string;
  url: string;
  eventos: string[];
  segredo?: string;
  secret?: string;
  ativo: boolean;
  ultimoDisparo?: string;
  criadoEm: string;
}
