/**
 * Nome do sistema. Nome exibido em todo o sistema: "Teste de Gestão de Franquias".
 *
 * Textos que já estavam gravados (nome do aplicativo e da empresa nas Configurações, "Nome da Plataforma",
 * marca d'água dos relatórios, remetente do e-mail) podem continuar com o nome antigo. Eles aparecem com o
 * nome novo, mas o que está salvo NÃO é alterado aqui: só passa a ser gravado com o nome novo quando alguém
 * clicar em Salvar na tela.
 */
export const NOME_SISTEMA = "Teste de Gestão de Franquias";
/** Nomes antigos que podem estar gravados no banco (Configurações, e-mail, marca d'água). */
export const NOMES_ANTIGOS = ["Red Cow Enterprise S.A.", "Red Cow Enterprise", "RedCow IA", "Red Cow", "RedCow"];
export const NOME_ANTIGO = NOMES_ANTIGOS[1];

const RE_ANTIGOS = new RegExp(NOMES_ANTIGOS.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
// "Gestão de Franquias" solto (nome mais antigo), mas sem tocar no que já é "Teste de Gestão de Franquias"
const RE_GESTAO = /(?<!Teste de )Gestão de Franquias/g;

/** Troca os nomes antigos pelo novo dentro de um texto, sem mexer no resto. Outros valores voltam iguais. */
export function comNomeNovo<T>(texto: T): T {
  if (typeof texto !== "string") return texto;
  const novo = texto
    .replace(/\b([NnDd])a (?=Red ?Cow)/g, (_, l: string) => `${l}o `) // "na/da Red Cow" → "no/do Teste…"
    .replace(/(à|a) RedCow IA/g, "$1 IA " + NOME_SISTEMA)
    .replace(/RedCow IA/g, "IA " + NOME_SISTEMA)
    .replace(RE_ANTIGOS, NOME_SISTEMA)
    .replace(RE_GESTAO, NOME_SISTEMA);
  return novo as unknown as T;
}

/** Preferências gerais com o nome novo no nome do aplicativo e da empresa (o resto fica igual). */
export function preferenciasComNomeNovo<T extends { appName?: string; companyName?: string } | null | undefined>(s: T): T {
  if (!s) return s;
  const appName = comNomeNovo(s.appName);
  const companyName = comNomeNovo(s.companyName);
  if (appName === s.appName && companyName === s.companyName) return s;
  return { ...s, appName, companyName };
}
