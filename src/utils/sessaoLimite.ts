/**
 * Tempo limite de uso: depois de 30 minutos sem mexer na ferramenta (mesmo com a aba fechada),
 * ou 8 horas depois do login, a pessoa precisa entrar de novo. O servidor também recusa a sessão
 * depois das 8 horas (o token assinado expira).
 */
export const LIMITE_INATIVIDADE_MS = 30 * 60 * 1000;
export const LIMITE_SESSAO_MS = 8 * 60 * 60 * 1000;
export const CHAVE_ULTIMA_ATIVIDADE = "gestao_ultima_atividade";

/** A sessão guardada no aparelho ainda pode ser usada ao reabrir a página? */
export function sessaoGuardadaValida(
  sessao: { expiresAt?: number } | null | undefined,
  ultimaAtividade: number | null,
  agora = Date.now(),
): boolean {
  if (!sessao) return false;
  if (sessao.expiresAt && sessao.expiresAt <= agora) return false;
  // Sem registro de atividade (versão antiga): vale só o limite das 8 horas.
  if (ultimaAtividade && agora - ultimaAtividade >= LIMITE_INATIVIDADE_MS) return false;
  return true;
}

export function lerUltimaAtividade(): number | null {
  try {
    const v = Number(localStorage.getItem(CHAVE_ULTIMA_ATIVIDADE));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch { return null; }
}

export function gravarUltimaAtividade(quando = Date.now()): void {
  try { localStorage.setItem(CHAVE_ULTIMA_ATIVIDADE, String(quando)); } catch { /* aparelho sem armazenamento: vale o limite da aba */ }
}
