/** Marcas originais do cadastro (usadas para recriar com o nome certo se sumirem). */
const MARCAS_ORIGINAIS: Record<string, { name: string; brand: string }> = {
  lavo: { name: "LAVO", brand: "LAVO" },
  mexicano: { name: "MEXICANISSIMO", brand: "MEXICANISSIMO" },
};

/**
 * Toda unidade precisa da sua marca: se a marca sumiu do cadastro (e as unidades continuam), ela volta sozinha.
 * Retorna os ids das marcas recriadas (vazio = nada mudou).
 */
export function garantirMarcasDasUnidades(data: Record<string, any>): string[] {
  const marcas: any[] = Array.isArray(data.businesses) ? data.businesses : [];
  const unidades: any[] = Array.isArray(data.franchises) ? data.franchises : [];
  const existentes = new Set(marcas.map((b) => String(b?.id)));
  const faltam = [...new Set(unidades.map((f) => String(f?.businessId || "")).filter((id) => id && !existentes.has(id)))];
  if (!faltam.length) return [];
  const novas = faltam.map((id) => {
    const original = MARCAS_ORIGINAIS[id] || { name: id.replace(/^slug_/, "").replace(/_[a-z0-9]{6,}$/, "").replace(/_/g, " ").toUpperCase() || id.toUpperCase(), brand: "" };
    const royalty = Number(data.royalties?.[id]);
    return { id, name: original.name, brand: original.brand || original.name, color: "#3c63da", royaltyType: "pct", royalty: Number.isFinite(royalty) ? royalty : 0 };
  });
  data.businesses = [...marcas, ...novas];
  if (data.removidos && typeof data.removidos === "object") {
    const r = { ...data.removidos };
    for (const id of faltam) delete r[`businesses:${id}`];
    data.removidos = r;
  }
  return faltam;
}
