export const CHAVE_ESPERA_LOGIN = "gestao_login_espera_ate";

export function lerEsperaLogin(): number {
  try {
    const ate = Number(window.localStorage.getItem(CHAVE_ESPERA_LOGIN));
    return Number.isFinite(ate) && ate > Date.now() ? ate : 0;
  } catch {
    return 0;
  }
}

export function guardarEsperaLogin(ate: number): number {
  const prazo = Math.max(ate, lerEsperaLogin());
  try {
    window.localStorage.setItem(CHAVE_ESPERA_LOGIN, String(prazo));
  } catch {
    // Sem armazenamento, a tela mantém o prazo enquanto estiver aberta.
  }
  return prazo;
}

export function segundosEsperaLogin(status?: number, retryAfter?: string | null): number {
  if (status === 401) return 30;
  if (status !== 429) return 0;
  const prazo = Number(retryAfter);
  return Number.isFinite(prazo) && prazo > 0 ? Math.ceil(prazo) : 60;
}
