import React from "react";
import type { DateFilterSelection } from "../DateMultiFilter";
import { OPCOES_PERIODO, intervaloPeriodo } from "../../utils/periodoContas";

const cls = "rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none";

/**
 * Período rápido (Hoje, Ontem, Esta semana, Dia específico…, De…até) que preenche o filtro de datas da página.
 * Usado em todas as páginas que baixam PDF, junto com a categoria: a lista e o PDF seguem o mesmo filtro.
 */
export const PeriodoRapido: React.FC<{ selection: DateFilterSelection; onChange: (s: DateFilterSelection) => void; rotuloTodos?: string }> = ({ selection, onChange, rotuloTodos }) => {
  const [periodo, setPeriodo] = React.useState<string>(selection.inicio || selection.fim ? "custom" : "all");
  const [dia, setDia] = React.useState<string>(selection.inicio && selection.inicio === selection.fim ? selection.inicio : new Date().toISOString().slice(0, 10));
  const aplicar = (p: string, extra: { dia?: string; de?: string; ate?: string } = {}) => {
    setPeriodo(p);
    if (p === "all") { const { inicio: _i, fim: _f, ...resto } = selection; void _i; void _f; onChange(resto); return; }
    if (p === "custom") { onChange({ ...selection, inicio: extra.de ?? selection.inicio, fim: extra.ate ?? selection.fim }); return; }
    const { inicio, fim } = intervaloPeriodo(p, new Date(), { dia: extra.dia ?? dia });
    onChange({ ...selection, inicio, fim });
  };
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Período">
      <select value={periodo} onChange={(e) => aplicar(e.target.value)} aria-label="Período rápido" className={cls}>
        {OPCOES_PERIODO.map((o) => <option key={o.valor} value={o.valor}>{o.valor === "all" ? rotuloTodos || "Período do filtro de datas" : o.rotulo}</option>)}
      </select>
      {periodo === "dia" && <input type="date" aria-label="Dia" value={dia} onChange={(e) => { setDia(e.target.value); aplicar("dia", { dia: e.target.value }); }} className={cls} />}
      {periodo === "custom" && (
        <>
          <input type="date" aria-label="De" value={selection.inicio || ""} onChange={(e) => aplicar("custom", { de: e.target.value || undefined })} className={cls} />
          <span className="text-xs text-[#69778c]">até</span>
          <input type="date" aria-label="Até" value={selection.fim || ""} onChange={(e) => aplicar("custom", { ate: e.target.value || undefined })} className={cls} />
        </>
      )}
    </div>
  );
};

/** Lista de opções com várias escolhas (caixinhas). Lista vazia = todas. */
export const FiltroMultiplo: React.FC<{ valor: string[]; onChange: (v: string[]) => void; opcoes: { v: string; l: string }[]; rotulo: string; rotuloTodos: string; plural: string }> = ({ valor, onChange, opcoes, rotulo, rotuloTodos, plural }) => {
  const [aberto, setAberto] = React.useState(false);
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [aberto]);
  const alternar = (v: string) => onChange(valor.includes(v) ? valor.filter((x) => x !== v) : [...valor, v]);
  const escolhidas = opcoes.filter((o) => valor.includes(o.v));
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-label={rotulo} aria-expanded={aberto} className={`${cls} min-w-[170px] text-left`}>
        {!valor.length ? rotuloTodos : escolhidas.length === 1 ? escolhidas[0].l : `${valor.length} ${plural}`} ▾
      </button>
      {aberto && (
        <div role="listbox" aria-multiselectable="true" className="absolute z-30 mt-1 max-h-72 w-64 overflow-auto rounded-lg border border-[#cbd5e1] bg-white p-2 shadow-lg">
          <div className="mb-1 flex justify-between text-[11px] font-bold">
            <span className="text-[#69778c]">Marque um ou mais</span>
            <button type="button" onClick={() => onChange([])} className="text-[#991b1b]">{rotuloTodos}</button>
          </div>
          {opcoes.map((o) => (
            <label key={o.v} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-[#152238] hover:bg-[#f1f6ff]">
              <input type="checkbox" checked={valor.includes(o.v)} onChange={() => alternar(o.v)} /> {o.l}
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

/** Categoria com várias escolhas: lista vazia = todas. */
export const naCategoria = (sel: string[], cat?: string | null) => !sel.length || sel.includes(String(cat || ""));
export const rotuloCategorias = (sel: string[]) => (!sel.length ? "" : sel.length <= 3 ? sel.join(", ") : `${sel.slice(0, 3).join(", ")} +${sel.length - 3}`);

export const FiltroCategoria: React.FC<{ valor: string[]; onChange: (v: string[]) => void; categorias: string[]; rotulo?: string }> = ({ valor, onChange, categorias, rotulo }) => {
  const [aberto, setAberto] = React.useState(false);
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fechar);
    return () => document.removeEventListener("mousedown", fechar);
  }, [aberto]);
  const lista = [...new Set(categorias.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const alternar = (c: string) => onChange(valor.includes(c) ? valor.filter((x) => x !== c) : [...valor, c]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-label={rotulo || "Categoria"} aria-expanded={aberto} className={`${cls} min-w-[170px] text-left`}>
        {valor.length ? (valor.length === 1 ? valor[0] : `${valor.length} categorias`) : "Todas as categorias"} ▾
      </button>
      {aberto && (
        <div role="listbox" aria-multiselectable="true" className="absolute z-30 mt-1 max-h-72 w-64 overflow-auto rounded-lg border border-[#cbd5e1] bg-white p-2 shadow-lg">
          <div className="mb-1 flex justify-between text-[11px] font-bold">
            <button type="button" onClick={() => onChange(lista)} className="text-[#3c63da]">Marcar todas</button>
            <button type="button" onClick={() => onChange([])} className="text-[#991b1b]">Limpar</button>
          </div>
          {lista.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs text-[#152238] hover:bg-[#f1f6ff]">
              <input type="checkbox" checked={valor.includes(c)} onChange={() => alternar(c)} /> {c}
            </label>
          ))}
          {!lista.length && <p className="px-1.5 py-1 text-xs text-[#69778c]">Nenhuma categoria.</p>}
        </div>
      )}
    </div>
  );
};
