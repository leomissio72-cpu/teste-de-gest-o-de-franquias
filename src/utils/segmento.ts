import type { Business, FranchiseUnit } from "../types";
import { infoSegmento } from "./segmentosNegocio";

/**
 * O segmento escolhido na marca (Configurações › Modelos & Marcas) decide se CMO/CMV aparecem.
 * "Self-Service" e "Lavanderia" ocultam CMO/CMV. Vale para o que está sendo visto:
 * - unidade escolhida → a marca dela;
 * - marca escolhida → essa marca;
 * - rede toda → oculta só se TODAS as marcas forem self-service.
 */
export function marcaEmVista(businesses: Business[], franchises: FranchiseUnit[], businessId?: string, tenantId?: string): Business | null {
  const unidade = franchises.find((f) => f.id === tenantId);
  if (unidade) return businesses.find((b) => b.id === unidade.businessId) || null;
  if (businessId && businessId !== "all") return businesses.find((b) => b.id === businessId) || null;
  return null;
}

export function ocultaCmoCmv(businesses: Business[], franchises: FranchiseUnit[], businessId?: string, tenantId?: string): boolean {
  const marca = marcaEmVista(businesses, franchises, businessId, tenantId);
  if (marca) return Boolean(infoSegmento(marca.segmento)?.ocultaCmvCmo);
  const comUnidades = businesses.filter((b) => franchises.some((f) => f.businessId === b.id));
  const lista = comUnidades.length ? comUnidades : businesses;
  return lista.length > 0 && lista.every((b) => Boolean(infoSegmento(b.segmento)?.ocultaCmvCmo));
}
