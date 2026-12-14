/** Perfis personalizados: o Administrador Geral escolhe quais páginas cada perfil enxerga e se ele aprova pedidos. */
export interface PerfilCustom {
  id: string;
  nome: string;
  descricao?: string;
  /** Nível de uso que vale no servidor (alcance dos dados): quem tem este perfil só enxerga o que esse nível enxerga. */
  base: "operador" | "franqueado" | "equipe" | "admin";
  /** Pode aprovar ou recusar pedidos (freelancers e reembolsos). Vale para todas as pessoas com este perfil. */
  aprovador: boolean;
  /** Pode registrar o pagamento de pedidos aprovados. Vale para todas as pessoas com este perfil. */
  pagador?: boolean;
  /** Páginas liberadas (id da tela → true). O que não está marcado não aparece no menu. */
  paginas: Record<string, boolean>;
  /** O que pode fazer em cada página liberada. Sem nível gravado (perfis antigos) = Total, como era antes. */
  niveis?: Record<string, NivelPagina>;
  criadoEm: string;
}

/** Sem acesso · Ver (só consulta) · Editar (cria e altera, não exclui) · Total (também exclui). */
export type NivelPagina = "sem" | "ver" | "editar" | "total";
export const NIVEIS_PAGINA: Array<{ id: NivelPagina; nome: string; ajuda: string }> = [
  { id: "sem", nome: "Sem acesso", ajuda: "A página não aparece." },
  { id: "ver", nome: "Ver", ajuda: "Só consulta, filtra e baixa relatórios; não altera nada." },
  { id: "editar", nome: "Editar", ajuda: "Cria e altera, mas não exclui." },
  { id: "total", nome: "Total", ajuda: "Cria, altera e exclui." },
];
export function nivelDaPagina(p: Pick<PerfilCustom, "paginas" | "niveis"> | null | undefined, pagina: string): NivelPagina {
  if (!p || !p.paginas?.[pagina]) return "sem";
  const n = p.niveis?.[pagina];
  return n === "ver" || n === "editar" || n === "total" ? n : "total";
}
export function comNivel<T extends Pick<PerfilCustom, "paginas" | "niveis">>(p: T, pagina: string, nivel: NivelPagina): T {
  const paginas = { ...(p.paginas || {}), [pagina]: nivel !== "sem" };
  const niveis = { ...(p.niveis || {}) };
  if (nivel === "sem") delete niveis[pagina]; else niveis[pagina] = nivel;
  return { ...p, paginas, niveis };
}

/** Nível da pessoa numa tela (null = sem perfil personalizado: vale só o nível de uso, como sempre foi). */
export function nivelDoUsuario(user: { perfilCustomId?: string } | null | undefined, permissions: Record<string, any> | null | undefined, tela: string): NivelPagina | null {
  if (!user?.perfilCustomId) return null;
  const p = (permissions as any)?.__perfis?.[user.perfilCustomId] as PerfilCustom | undefined;
  if (!p) return null;
  if (PAGINAS_SEMPRE.includes(tela)) return "total";
  if (tela === "pagamentos_despesas") {
    const ns = ABAS_PAGAMENTOS.map((a) => nivelDaPagina(p, a));
    return (["total", "editar", "ver"] as NivelPagina[]).find((n) => ns.includes(n)) || "sem";
  }
  return nivelDaPagina(p, tela);
}

/**
 * Páginas que gravam cada seção de dados no servidor. A gravação vale se a pessoa puder editar QUALQUER
 * página da lista (ex.: o fechamento de caixa também gera lançamentos). Seção fora da lista: regra de sempre.
 */
export const PAGINAS_DA_SECAO: Record<string, string[]> = {
  bills: ["rp", "vendas_dia", "notas_fiscais", "conciliation", "aprovacoes", "freelancers", "reembolsos", "importacao_massa", "contas_receber", "lancamentos"],
  manualEntries: ["lancamentos", "conciliation", "vendas_dia", "rp", "importacao_massa", "vt", "freelancers", "reembolsos", "aprovacoes", "notas_fiscais", "contas_receber"],
  notasFiscais: ["notas_fiscais"],
  employees: ["employees", "vt", "freelancers"],
  vtConfigs: ["vt"],
  planoContas: ["plano_contas"],
  products: ["produtos", "notas_fiscais"],
  suppliers: ["produtos", "notas_fiscais", "rp"],
  paymentMethods: ["fees", "vendas_dia"],
  businesses: ["network"],
  franchises: ["network"],
  users: ["users"],
};

/** O que a pessoa pode fazer numa seção de dados (perfil personalizado). Sem perfil: tudo, valendo as regras de sempre. */
export function permissaoNaSecao(user: { perfilCustomId?: string } | null | undefined, permissions: Record<string, any> | null | undefined, secao: string): { editar: boolean; excluir: boolean } {
  const p = user?.perfilCustomId ? ((permissions as any)?.__perfis?.[user.perfilCustomId] as PerfilCustom | undefined) : undefined;
  const paginas = PAGINAS_DA_SECAO[secao];
  if (!p || !paginas) return { editar: true, excluir: true };
  const ns = paginas.map((pg) => nivelDaPagina(p, pg));
  return { editar: ns.some((n) => n === "editar" || n === "total"), excluir: ns.includes("total") };
}

export const GRUPOS_PAGINAS: Array<{ grupo: string; paginas: Array<{ id: string; nome: string }> }> = [
  { grupo: "Principal", paginas: [{ id: "dashboard", nome: "Analítico" }] },
  { grupo: "Financeiro", paginas: [
    { id: "vendas_dia", nome: "Fechamento de Caixa" }, { id: "analise_ia", nome: "Análise de IA" }, { id: "rp", nome: "Contas a Pagar" }, { id: "contas_receber", nome: "Contas a Receber" },
    { id: "lancamentos", nome: "Lançamentos" }, { id: "conciliation", nome: "Conciliação Bancária" }, { id: "notas_fiscais", nome: "Notas Fiscais" },
    { id: "relatorio_despesas", nome: "Relatório de Despesas" }, { id: "relatorios", nome: "Central de Relatórios" }, { id: "fees", nome: "Taxas e Recebimentos" }, { id: "vt", nome: "Vale Transporte" },
  ] },
  { grupo: "Operação da loja", paginas: [{ id: "rh", nome: "RH — Escalas e Ponto" }, { id: "pdv", nome: "PDV — Mesas e Comandas" }, { id: "segmentacao_pdv", nome: "Segmentação PDV × RH" }] },
  { grupo: "Pessoas e pagamentos", paginas: [{ id: "freelancers", nome: "Freelancers" }, { id: "reembolsos", nome: "Reembolsos" }, { id: "aprovacoes", nome: "Aprovações e Pagamentos" }] },
  { grupo: "Resultados", paginas: [{ id: "dre", nome: "DRE" }, { id: "fluxo_caixa", nome: "Fluxo de Caixa" }, { id: "plano_contas", nome: "Plano de Contas" }] },
  { grupo: "Rede", paginas: [{ id: "network", nome: "Rede e Unidades" }, { id: "produtos", nome: "Fornecedores e Produtos" }] },
  { grupo: "Operacional", paginas: [{ id: "pontos_atencao", nome: "Pontos de Atenção" }, { id: "historico", nome: "Histórico de Alterações" }, { id: "importacao_massa", nome: "Importação em Massa" }] },
  { grupo: "Configurações e gestão", paginas: [{ id: "configuracao", nome: "Configurações" }, { id: "employees", nome: "Funcionários" }, { id: "users", nome: "Acessos e Logins" }, { id: "ia_config", nome: "Inteligência Artificial" }, { id: "log_erros", nome: "Log de Erros" }, { id: "backup", nome: "Backup" }] },
];
export const TODAS_PAGINAS = GRUPOS_PAGINAS.flatMap((g) => g.paginas);
/** Sempre liberadas (todo mundo precisa delas para usar o sistema). */
export const PAGINAS_SEMPRE = ["home", "primeiros_passos", "instrucoes", "notificacoes"];

export const MODELOS_PERFIL: Array<{ nome: string; descricao: string; base: PerfilCustom["base"]; aprovador: boolean; paginas: string[] }> = [
  { nome: "Somente leitura", descricao: "Só consulta resultados e relatórios.", base: "operador", aprovador: false, paginas: ["dashboard", "relatorio_despesas", "relatorios", "dre", "fluxo_caixa"] },
  { nome: "Operador financeiro", descricao: "Lança vendas, contas e conciliação.", base: "operador", aprovador: false, paginas: ["vendas_dia", "rp", "contas_receber", "lancamentos", "conciliation", "notas_fiscais", "fees"] },
  { nome: "Gestor operacional", descricao: "Acompanha a loja e aprova pedidos.", base: "franqueado", aprovador: true, paginas: ["dashboard", "vendas_dia", "rp", "freelancers", "reembolsos", "aprovacoes", "relatorios", "pontos_atencao", "employees"] },
  { nome: "Sócio de uma marca", descricao: "Vê e altera quase tudo, só dentro da marca dele.", base: "admin", aprovador: true, paginas: TODAS_PAGINAS.map((p) => p.id).filter((id) => !["ia_config", "log_erros", "backup"].includes(id)) },
];

export const perfisDasPermissoes = (permissions?: Record<string, any>): PerfilCustom[] => Object.values((permissions?.__perfis || {}) as Record<string, PerfilCustom>).filter((p) => p && p.id && p.nome);

/** Páginas liberadas para a pessoa (null = sem perfil personalizado: vale a regra normal do nível de uso). */
export function paginasDoUsuario(user: { perfilCustomId?: string } | undefined | null, permissions?: Record<string, any>): Record<string, boolean> | null {
  if (!user?.perfilCustomId) return null;
  const p = (permissions?.__perfis || {})[user.perfilCustomId] as PerfilCustom | undefined;
  return p ? p.paginas || {} : null;
}
/** Antigas abas de "Pagamentos e Despesas": a tela-mãe fica liberada se qualquer uma delas estiver. */
export const ABAS_PAGAMENTOS =["rp", "lancamentos", "conciliation", "vt", "dre", "relatorio_despesas"];
export const paginaLiberada = (paginas: Record<string, boolean> | null, tela: string) =>
  !paginas || PAGINAS_SEMPRE.includes(tela) || paginas[tela] === true || (tela === "pagamentos_despesas" && ABAS_PAGAMENTOS.some((a) => paginas[a] === true));

/**
 * Papéis da pessoa nos pedidos (aprovar / pagar): vêm do PERFIL personalizado dela e valem para todos com o mesmo perfil.
 * Quem não tem perfil personalizado segue o nível de uso (e a marcação antiga, se existir).
 */
export function papeisDoUsuario(u: { perfilCustomId?: string; aprovador?: boolean } | null | undefined, permissions: Record<string, any> | null | undefined): { aprovador: boolean; pagador: boolean } {
  const p = u?.perfilCustomId ? (permissions as any)?.__perfis?.[u.perfilCustomId] : null;
  if (p) return { aprovador: Boolean(p.aprovador), pagador: Boolean(p.pagador) };
  return { aprovador: u?.aprovador === true, pagador: false };
}
