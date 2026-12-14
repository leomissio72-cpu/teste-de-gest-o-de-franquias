/**
 * Onboarding guiado ("Primeiros passos"): o sistema confere sozinho o que já foi configurado
 * e mostra o próximo passo. Não grava nada nos dados — só lê.
 */
export interface Passo { id: string; titulo: string; descricao: string; tela: string; feito: boolean; detalhe?: string }

export interface Situacao {
  perfil: string;
  businesses: Array<{ id: string; segmento?: string }>;
  franchises: Array<{ id: string; name: string; businessId?: string }>;
  usuarios: number;
  planoContas: number;
  taxasCadastradas: boolean;
  certificados: Record<string, unknown>;
  unidadesDaVisao: Array<{ id: string; name: string; businessId?: string }>;
  extratoImportado: boolean;
  contasAgendadas: number;
  fechamentos: number;
  pushAtivo: boolean;
  /** IA ligada (chave na Vercel ou salva no sistema). undefined = não conferido. */
  iaLigada?: boolean;
}

const ADMIN = ["dono", "equipe", "admin"];

export function passosOnboarding(s: Situacao): Passo[] {
  const p = String(s.perfil || "").toLowerCase();
  const adm = ADMIN.includes(p);
  const semCert = s.unidadesDaVisao.filter((u) => !s.certificados[u.id]);
  const temCaixa = s.businesses.some((b) => b.segmento !== "self-service");
  const passos: Array<Passo & { perfis: string[] }> = [
    { id: "marca", perfis: ["dono", "equipe"], titulo: "Cadastre a franquia (marca) e o segmento", descricao: "Nome, logo, royalties e o segmento (restaurante, self-service…). O segmento decide o que aparece no Fechamento de Caixa e na comparação com o setor.", tela: "configuracao", feito: s.businesses.length > 0 && s.businesses.every((b) => Boolean(b.segmento)), detalhe: s.businesses.length ? `${s.businesses.filter((b) => !b.segmento).length} marca(s) sem segmento` : "nenhuma marca" },
    { id: "unidades", perfis: ["dono", "equipe", "admin"], titulo: "Cadastre as unidades (lojas)", descricao: "Cada loja com CNPJ e endereço. Para uma loja nova, use \"Clonar loja modelo\" em Rede e Unidades e copie as configurações de uma que já funciona.", tela: "configuracao", feito: s.franchises.length > 0, detalhe: `${s.franchises.length} unidade(s)` },
    { id: "acessos", perfis: ["dono", "equipe", "admin", "franqueado"], titulo: p === "franqueado" ? "Crie os acessos dos funcionários" : "Crie os acessos da equipe", descricao: p === "franqueado" ? "Quem digita o fechamento de caixa e os lançamentos da loja." : "Quem aprova pagamentos (Administrador de Marca), o analista fiscal (Equipe matriz) e os franqueados de cada loja.", tela: "users", feito: s.usuarios > 1, detalhe: `${s.usuarios} acesso(s)` },
    { id: "plano", perfis: ["dono", "equipe", "admin"], titulo: "Revise o Plano de Contas", descricao: "As categorias de despesa e receita e o grupo de cada uma no DRE (CMV, CMO, despesa, imposto).", tela: "plano_contas", feito: s.planoContas > 0, detalhe: `${s.planoContas} conta(s)` },
    { id: "taxas", perfis: ["dono", "equipe", "admin"], titulo: "Cadastre as taxas das maquininhas e do iFood", descricao: "Taxa e prazo de cada forma (crédito, débito, PIX, vale). Servem para conferir o que cai no banco e a taxa cobrada a mais.", tela: "fees", feito: s.taxasCadastradas },
    { id: "certificado", perfis: ["dono", "equipe", "admin", "franqueado"], titulo: "Envie o certificado digital A1 das unidades", descricao: "Com ele o sistema busca na Receita as notas fiscais emitidas contra cada loja.", tela: "notas_fiscais", feito: s.unidadesDaVisao.length > 0 && semCert.length === 0, detalhe: semCert.length ? `falta em: ${semCert.slice(0, 4).map((u) => u.name).join(", ")}${semCert.length > 4 ? "…" : ""}` : undefined },
    { id: "extrato", perfis: ["dono", "equipe", "admin", "franqueado"], titulo: "Importe o extrato do banco", descricao: "OFX, Excel, CSV ou PDF do banco. A Conciliação casa com as contas e gera o realizado do DRE e do Fluxo de Caixa.", tela: "conciliation", feito: s.extratoImportado },
    { id: "contas", perfis: ["dono", "equipe", "admin", "franqueado"], titulo: "Agende as contas fixas", descricao: "Aluguel, energia, internet, fornecedores. Anexe o boleto em PDF: o sistema lê favorecido, valor e vencimento.", tela: "rp", feito: s.contasAgendadas > 0, detalhe: `${s.contasAgendadas} conta(s)` },
    ...(temCaixa ? [{ id: "caixa", perfis: ["dono", "equipe", "admin", "franqueado", "operador"], titulo: "Faça o primeiro fechamento de caixa", descricao: "Vendas do dia por forma de pagamento, troco, sangria e pagamentos do caixa. O assistente confere a digitação.", tela: "vendas_dia", feito: s.fechamentos > 0, detalhe: `${s.fechamentos} dia(s) lançado(s)` }] : []),
    { id: "ia", perfis: ["dono", "equipe"], titulo: "Ligue a Inteligência Artificial", descricao: "Cole a chave da Mistral, Cohere ou Anthropic em Inteligência Artificial: a IA confere o caixa, lê boletos e responde perguntas.", tela: "ia_config", feito: Boolean(s.iaLigada) },
    { id: "notificacoes", perfis: ["dono", "equipe", "admin", "franqueado", "operador"], titulo: "Ative as notificações no celular", descricao: "Avisos de contas vencendo, pedidos para aprovar e quebra de caixa, mesmo com o sistema fechado.", tela: "notificacoes", feito: s.pushAtivo },
  ];
  void adm;
  return passos.filter((x) => x.perfis.includes(p)).map(({ perfis, ...resto }) => { void perfis; return resto; });
}
