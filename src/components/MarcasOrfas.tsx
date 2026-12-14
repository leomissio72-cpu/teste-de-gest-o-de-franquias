import React from "react";
import toast from "react-hot-toast";
import type { Business, FranchiseUnit } from "../types";

/** Unidades ligadas a uma marca que não existe mais no cadastro: avisa e oferece recriar a marca com o mesmo código (as unidades voltam a aparecer nela). */
export const MarcasOrfas: React.FC<{ franchises: FranchiseUnit[]; businesses: Business[]; onSaveBusinesses?: (b: Business[]) => Promise<void> }> = ({ franchises, businesses, onSaveBusinesses }) => {
  const orfas = [...new Set(franchises.map((f) => String(f.businessId || "")))].filter((id) => id && !businesses.some((b) => b.id === id));
  if (!orfas.length || !onSaveBusinesses) return null;
  const recriar = async (id: string) => {
    const nome = window.prompt(`Nome da marca para recriar (código ${id}):`, id.toUpperCase());
    if (!nome?.trim()) return;
    try { await onSaveBusinesses([...businesses, { id, name: nome.trim(), brand: nome.trim(), color: "#3c63da", royalty: 0.06 } as Business]); toast.success(`Marca "${nome.trim()}" recriada.`); }
    catch (e: any) { toast.error(e?.message || "Não foi possível recriar a marca.", { duration: 9000 }); }
  };
  return (
    <div className="mb-4 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" role="alert" aria-label="Marcas sem cadastro">
      {orfas.map((id) => (
        <div key={id} className="flex flex-wrap items-center justify-between gap-2">
          <span><b>{franchises.filter((f) => f.businessId === id).length} unidade(s)</b> estão ligadas à marca <b>{id.toUpperCase()}</b>, que não existe mais no cadastro. Os dados das unidades estão aqui.</span>
          <button type="button" onClick={() => void recriar(id)} className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-bold">Recriar a marca</button>
        </div>
      ))}
    </div>
  );
};
