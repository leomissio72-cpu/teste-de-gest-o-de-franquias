import type { Business, FranchiseUnit, ScreenType } from "../types";

/**
 * Fonte única das regras de acesso por perfil. O menu lateral e o mapa de
 * acessos leem daqui, para o que aparece no mapa ser o que de fato acontece.
 */

export type Nivel = "altera" | "ve" | "nenhum";

export const PERFIS: Record<string, { label: string; descricao: string }> = {
  dono: { label: "Administrador Geral", descricao: "Acesso total: todas as marcas e lojas, royalties, preferências e limpeza de dados." },
  equipe: { label: "Equipe matriz", descricao: "Toda a rede. Não altera royalties nem apaga dados." },
  admin: { label: "Administrador de Marca", descricao: "Só a marca vinculada. Não altera royalties." },
  franqueado: { label: "Franqueado", descricao: "Só a própria loja; cria acessos de operador da loja." },
  operador: { label: "Operador", descricao: "Só a própria loja: lança e consulta, não exclui nem cria acessos." },
};

export const MODULOS: Array<{ id: ScreenType; label: string }> = [
  { id: "home", label: "Início" },
  { id: "dashboard", label: "Analítico" },
  { id: "pagamentos_despesas", label: "Pagamentos e Despesas" },
  { id: "notas_fiscais", label: "Notas Fiscais" },
  { id: "fees", label: "Taxas e Recebimentos" },
  { id: "network", label: "Rede e Unidades" },
  { id: "produtos", label: "Fornecedores e Produtos" },
  { id: "configuracao", label: "Configurações" },
  { id: "employees", label: "Funcionários" },
  { id: "users", label: "Acessos e Logins" },
];

const TELAS_DA_LOJA: ScreenType[] = ["rh", "pdv", "segmentacao_pdv", "home", "dashboard", "analise_ia", "instrucoes", "fees", "pagamentos_despesas", "lancamentos", "import_base", "network", "produtos", "employees", "users", "notas_fiscais", "freelancers", "reembolsos", "aprovacoes", "vendas_dia", "relatorios", "contas_receber", "historico", "primeiros_passos", "notificacoes"];

/** Mesma regra do menu lateral: a tela aparece para este perfil? */
export function podeAcessarTela(perfil: string, tela: ScreenType, permissions: Record<string, any> = {}): boolean {
  const p = String(perfil || "franqueado").toLowerCase();
  const perms = permissions[p] || {};
  const exclusivasAdministradorGeral: ScreenType[] = ["configuracao", "settings", "seguranca_2fa", "backup", "perfis_paginas"];
  if (exclusivasAdministradorGeral.includes(tela)) return p === "dono";
  if (p === "franqueado" || p === "operador") return TELAS_DA_LOJA.includes(tela);
  if (tela === "home" || tela === "instrucoes" || tela === "primeiros_passos" || tela === "notificacoes") return true;
  if (tela === "log_erros" || tela === "ia_config") return p === "dono" || p === "equipe";
  if (p === "dono" || p === "equipe") return true;
  if (tela === "pagamentos_despesas") {
    return perms.pagamentos_despesas !== false && (perms.lancamentos !== false || perms.rp !== false || perms.vt !== false || perms.conciliation !== false);
  }
  return perms[tela] !== false;
}

/** O que o perfil consegue fazer dentro da tela (as travas do servidor seguem esta mesma divisão). */
const SO_CONSULTA: Record<string, ScreenType[]> = {
  franqueado: ["home", "dashboard", "network", "produtos"],
  operador: ["home", "dashboard", "network", "produtos", "employees", "users", "fees"],
};

export function nivelNaTela(perfil: string, tela: ScreenType, permissions: Record<string, any> = {}): Nivel {
  if (!podeAcessarTela(perfil, tela, permissions)) return "nenhum";
  const p = String(perfil || "").toLowerCase();
  if (tela === "home" || tela === "dashboard") return "ve";
  return (SO_CONSULTA[p] || []).includes(tela) ? "ve" : "altera";
}

/** Observações que o mapa mostra ao lado do nível (limites que valem dentro da tela). */
export function observacoes(perfil: string, tela: ScreenType): string {
  const p = String(perfil || "").toLowerCase();
  if (tela === "configuracao" && p !== "dono") return "exclusivo do Administrador Geral";
  if (tela === "users" && p === "franqueado") return "só acessos de operador da loja";
  if (tela === "notas_fiscais" && p === "franqueado") return "CNPJ e certificado da própria loja";
  if (tela === "pagamentos_despesas" && p === "operador") return "lança, mas não exclui";
  if (tela === "notas_fiscais" && p === "operador") return "lança e valida";
  return "";
}

/** Lojas que o usuário enxerga, em texto. */
export function escopoDoUsuario(user: { perfil?: string; unidade?: string }, franchises: FranchiseUnit[], businesses: Business[]): { texto: string; lojas: string[] } {
  const p = String(user.perfil || "").toLowerCase();
  const unidade = String(user.unidade || "").trim();
  if (p === "dono" || p === "equipe" || !unidade || unidade === "dono" || unidade === "equipe") {
    return { texto: "Toda a rede", lojas: franchises.map((f) => f.id) };
  }
  const biz = businesses.find((b) => b.id === unidade);
  if (biz) {
    const lojas = franchises.filter((f) => f.businessId === biz.id).map((f) => f.id);
    return { texto: `Marca ${biz.name} (${lojas.length} loja${lojas.length === 1 ? "" : "s"})`, lojas };
  }
  const ids = unidade.split(",").map((v) => v.trim()).filter(Boolean);
  const nomes = ids.map((id) => franchises.find((f) => f.id === id)?.name || id);
  return { texto: nomes.join(", "), lojas: ids };
}
