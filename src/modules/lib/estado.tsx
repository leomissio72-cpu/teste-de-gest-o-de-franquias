import { createContext, useContext, type ReactNode } from "react";
import type { CloudState, UserSession } from "../../types";

/** Liga os módulos RH/PDV/Segmentação à mesma base do sistema (servidor, backup, permissões). */
export interface EstadoModulos {
  state: CloudState | null;
  setState: (s: CloudState) => void;
  user: UserSession | null;
  unidades: string[];
}
const Ctx = createContext<EstadoModulos | null>(null);
export function ModulosProvider({ value, children }: { value: EstadoModulos; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useEstado(): EstadoModulos {
  const v = useContext(Ctx);
  if (!v) throw new Error("ModulosProvider ausente");
  return v;
}
export function useUnidades(): string[] {
  return useEstado().unidades;
}
