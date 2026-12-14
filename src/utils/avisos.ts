import type { BillItem } from "../types";
import type { ContaReceber } from "./contasReceber";

/** Tipos de notificação push que cada pessoa escolhe receber neste aparelho. */
export type TipoAviso = "vencimentos" | "aprovacoes" | "caixa" | "erros";
export const TIPOS_AVISO: Array<{ id: TipoAviso; nome: string; descricao: string; perfis: string[] }> = [
  { id: "vencimentos", nome: "Contas vencendo e atrasadas", descricao: "Todo dia de manhã: contas a pagar que vencem hoje ou já venceram e contas a receber atrasadas.", perfis: ["dono", "equipe", "admin", "franqueado", "operador"] },
  { id: "aprovacoes", nome: "Aprovações e pagamentos", descricao: "Pedido de freelancer/reembolso para aprovar, aprovado para pagar, recusado.", perfis: ["dono", "equipe", "admin", "franqueado", "operador"] },
  { id: "caixa", nome: "Quebra de caixa", descricao: "Quando um fechamento de caixa é salvo com diferença.", perfis: ["dono", "equipe", "admin", "franqueado"] },
  { id: "erros", nome: "Erros do sistema", descricao: "Quando o sistema registra um erro (com o código para achar no Log de Erros).", perfis: ["dono", "equipe"] },
];
export const tiposPadrao = (perfil: string): TipoAviso[] => TIPOS_AVISO.filter((t) => t.perfis.includes(String(perfil || "").toLowerCase())).map((t) => t.id);

export interface Aviso { titulo: string; corpo: string; tela?: string; tag?: string }

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Resumo do dia para uma pessoa (só o que ela enxerga). Nada a avisar = null. */
export function resumoDoDia(contas: BillItem[], receber: ContaReceber[], enxerga: (tenantId?: string) => boolean, hoje: string): Aviso | null {
  const minhas = contas.filter((b) => b.status !== "paid" && enxerga(b.tenantId));
  const hojeV = minhas.filter((b) => String(b.vencimento).slice(0, 10) === hoje);
  const vencidas = minhas.filter((b) => String(b.vencimento).slice(0, 10) < hoje);
  const atrasadas = receber.filter((c) => c.status === "aberta" && c.vencimento < hoje && enxerga(c.tenantId));
  const partes: string[] = [];
  const soma = (xs: Array<{ value?: number; valor?: number }>) => brl(xs.reduce((t, x) => t + (Number(x.value ?? x.valor) || 0), 0));
  if (hojeV.length) partes.push(`${hojeV.length} conta(s) vencem hoje (${soma(hojeV)})`);
  if (vencidas.length) partes.push(`${vencidas.length} vencida(s) em aberto (${soma(vencidas)})`);
  if (atrasadas.length) partes.push(`${atrasadas.length} conta(s) a receber atrasada(s) (${soma(atrasadas)})`);
  if (!partes.length) return null;
  return { titulo: "Contas do dia", corpo: partes.join(" · "), tela: hojeV.length || vencidas.length ? "rp" : "contas_receber", tag: `resumo-${hoje}` };
}
