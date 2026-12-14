/**
 * Nome do sistema. Nome exibido em todo o sistema: "Teste de Gestão de Franquias".
 *
 * Textos que já estavam gravados (nome do aplicativo e da empresa nas Configurações, "Nome da Plataforma",
 * marca d'água dos relatórios, remetente do e-mail) podem continuar com o nome antigo. Eles aparecem com o
 * nome novo, mas o que está salvo NÃO é alterado aqui: só passa a ser gravado com o nome novo quando alguém
 * clicar em Salvar na tela.
 */
export const NOME_SISTEMA = "Teste de Gestão de Franquias";
export const NOME_ANTIGO = "Gestão de Franquias";

/** Troca o nome antigo pelo novo dentro de um texto, sem mexer no resto. Outros valores voltam iguais. */
export function comNomeNovo<T>(texto: T): T {
  if (typeof texto !== "string" || !texto.includes(NOME_ANTIGO)) return texto;
  return texto.split(NOME_ANTIGO).join(NOME_SISTEMA) as unknown as T;
}

/** Preferências gerais com o nome novo no nome do aplicativo e da empresa (o resto fica igual). */
export function preferenciasComNomeNovo<T extends { appName?: string; companyName?: string } | null | undefined>(s: T): T {
  if (!s) return s;
  const appName = comNomeNovo(s.appName);
  const companyName = comNomeNovo(s.companyName);
  if (appName === s.appName && companyName === s.companyName) return s;
  return { ...s, appName, companyName };
}
