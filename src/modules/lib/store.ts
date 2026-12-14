import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { syncStateSection, getLatestKnownState, mensagemDeErroAmigavel } from "../../api";
import { useEstado } from "./estado";

/**
 * Coleções dos módulos novos, gravadas como seções do próprio sistema (rhEscalas, pdvComandas…).
 * - Lê do estado do servidor (o mesmo que as outras telas usam).
 * - Grava pela mesma rota das outras telas: juntada item a item, cópia de segurança, histórico.
 * - Primeira vez (seção ainda não existe): grava os dados de exemplo.
 */
export interface Doc { id: string }

const filas = new Map<string, Promise<unknown>>();
/** Última lista enviada de cada seção, até o servidor confirmar (cliques seguidos não se perdem). */
const pendentes = new Map<string, unknown[]>();
const contagem = new Map<string, number>();

export function useCollection<T extends Doc>(name: string, seed: () => T[] = () => []) {
  const { state, setState, user } = useEstado();
  const confirmado = (state as any)?.[name] as T[] | undefined;
  const atual = (pendentes.get(name) as T[] | undefined) || confirmado;
  const semeado = useRef(false);
  const actor = { profile: user?.profile || "dono", tenant: user?.tenant || "dono", login: user?.login || "admin" };

  const gravar = (lista: T[]) => {
    pendentes.set(name, lista);
    const base = getLatestKnownState() || state;
    if (base) setState({ ...base, [name]: lista } as any); // aparece na hora
    const n = (contagem.get(name) || 0) + 1;
    contagem.set(name, n);
    const anterior = filas.get(name) || Promise.resolve();
    const prox = anterior
      .then(() => syncStateSection(name, pendentes.get(name) || lista, user?.name || "Administrador", actor))
      .then((novo) => {
        if (contagem.get(name) === n) { pendentes.delete(name); if (novo) setState(novo); }
      })
      .catch((e) => { if (contagem.get(name) === n) pendentes.delete(name); toast.error(mensagemDeErroAmigavel(e)); });
    filas.set(name, prox);
  };

  useEffect(() => {
    if (state && confirmado === undefined && !pendentes.has(name) && !semeado.current) {
      semeado.current = true;
      gravar(seed());
    }
  }, [state, confirmado]); // eslint-disable-line react-hooks/exhaustive-deps

  const items: T[] = atual || [];
  const listaAgora = () => ((pendentes.get(name) as T[] | undefined) || ((getLatestKnownState() as any)?.[name] as T[] | undefined) || items);
  return {
    items,
    upsert: (it: T) => {
      const l = listaAgora();
      gravar(l.some((x) => x.id === it.id) ? l.map((x) => (x.id === it.id ? it : x)) : [...l, it]);
    },
    remove: (id: string) => gravar(listaAgora().filter((x) => x.id !== id)),
  };
}

export function uid(prefix = "") {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
export const isoDe = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hojeISO = () => isoDe(new Date());
export const horaAgora = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const minutos = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
