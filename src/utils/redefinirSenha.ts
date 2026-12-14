import crypto from "crypto";

/** Pedido de redefinição: o servidor guarda só o resumo (SHA-256) do código, nunca o código. */
export interface PedidoRedefinicao { hash: string; exp: number; criadoEm: string }

export const VALIDADE_MINUTOS = 30;
export const SENHA_MINIMA = 8;

const resumo = (token: string) => crypto.createHash("sha256").update(token, "utf8").digest("hex");

export function criarPedido(agora = Date.now()): { token: string; pedido: PedidoRedefinicao } {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, pedido: { hash: resumo(token), exp: agora + VALIDADE_MINUTOS * 60 * 1000, criadoEm: new Date(agora).toISOString() } };
}

/** O código confere com o pedido guardado e ainda está no prazo? */
export function conferirPedido(pedido: PedidoRedefinicao | undefined | null, token: unknown, agora = Date.now()): boolean {
  if (!pedido || typeof token !== "string" || !token || token.length > 200) return false;
  if (!(pedido.exp > agora)) return false;
  const a = Buffer.from(resumo(token), "hex");
  const b = Buffer.from(String(pedido.hash || ""), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Regras da nova senha. Devolve a mensagem do problema, ou null se estiver boa. */
export function problemaNaSenha(senha: unknown): string | null {
  if (typeof senha !== "string" || senha.length < SENHA_MINIMA) return `A nova senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (senha.length > 256) return "Senha longa demais.";
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na nova senha.";
  return null;
}

/** Remove pedidos vencidos (para não acumular). */
export function limparVencidos(pedidos: Record<string, PedidoRedefinicao> | undefined, agora = Date.now()): Record<string, PedidoRedefinicao> {
  return Object.fromEntries(Object.entries(pedidos || {}).filter(([, p]) => p && p.exp > agora));
}
