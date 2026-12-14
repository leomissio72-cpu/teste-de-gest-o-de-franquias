import type { FranchiseUnit } from "../types";

/**
 * O que o menu da esquerda está mostrando:
 * - uma unidade (loja)               → só ela;
 * - uma franquia/marca ("Todas as unidades (Lavo)") → as unidades dela;
 * - a rede toda                     → tudo.
 * No menu, "Todas as unidades (Marca)" grava o código da MARCA no lugar da unidade; por isso a marca
 * vem tanto de currentBusinessId quanto de um currentTenantId que não é loja.
 */
export interface Escopo {
  unidade: FranchiseUnit | null;
  marcaId: string | null;
  unidades: FranchiseUnit[];
  redeToda: boolean;
  rotulo: string;
}

export function escopoAtual(currentTenantId: string | undefined, currentBusinessId: string | undefined, franchises: FranchiseUnit[], nomeMarca?: (id: string) => string | undefined): Escopo {
  const unidade = franchises.find((f) => f.id === currentTenantId) || null;
  if (unidade) return { unidade, marcaId: unidade.businessId || null, unidades: [unidade], redeToda: false, rotulo: unidade.name };
  const marcaDoTenant = currentTenantId && !["dono", "equipe", "all"].includes(currentTenantId) && franchises.some((f) => f.businessId === currentTenantId) ? currentTenantId : null;
  const marcaId = marcaDoTenant || (currentBusinessId && currentBusinessId !== "all" ? currentBusinessId : null);
  if (marcaId) {
    const unidades = franchises.filter((f) => f.businessId === marcaId);
    return { unidade: null, marcaId, unidades, redeToda: false, rotulo: `${nomeMarca?.(marcaId) || marcaId} — todas as unidades` };
  }
  return { unidade: null, marcaId: null, unidades: franchises, redeToda: true, rotulo: "Rede toda" };
}

/** O item (conta, nota, lançamento) pertence ao que está sendo visto? */
export function noEscopo(tenantDoItem: string | undefined, escopo: Escopo, franchises: FranchiseUnit[]): boolean {
  if (escopo.redeToda) return true;
  const t = String(tenantDoItem || "");
  if (escopo.unidades.some((u) => u.id === t)) return true;
  // Item gravado com o código da marca (sem unidade definida): aparece na visão da marca para ser corrigido.
  if (!escopo.unidade && escopo.marcaId && t === escopo.marcaId) return true;
  void franchises;
  return false;
}

/** O item tem uma unidade (loja) de verdade? Se não, a tela pede para corrigir. */
export function temUnidade(tenantDoItem: string | undefined, franchises: FranchiseUnit[]): boolean {
  return franchises.some((f) => f.id === tenantDoItem);
}
