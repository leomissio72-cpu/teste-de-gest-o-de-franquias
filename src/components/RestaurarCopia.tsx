import React, { useEffect, useState } from "react";
import { Download, History, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import type { CloudState } from "../types";
import { CopiaSeguranca, baixarCopiaDoServidor, listarCopias, previaRestauracao, restaurarDaCopia } from "../api";

interface Props { state: CloudState | null; unidadesFiltro: string[]; onRestaurado: (state: CloudState) => void }

const NOMES: Record<string, string> = {
  manualEntries: "lançamentos", bills: "contas a pagar", notasFiscais: "notas fiscais", employees: "funcionários",
  franchises: "unidades", businesses: "marcas", products: "produtos", suppliers: "fornecedores",
};
const quando = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); };

/** Devolve, a partir de uma cópia guardada na nuvem, o que foi apagado das unidades escolhidas. Nunca substitui o que existe. */
export const RestaurarCopia: React.FC<Props> = ({ state, unidadesFiltro, onRestaurado }) => {
  const [copias, setCopias] = useState<CopiaSeguranca[] | null>(null);
  const [erro, setErro] = useState("");
  const [copiaId, setCopiaId] = useState("");
  const [unidades, setUnidades] = useState<Set<string>>(new Set(unidadesFiltro));
  const [previa, setPrevia] = useState<Awaited<ReturnType<typeof previaRestauracao>> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [modo, setModo] = useState<"voltar" | "faltando">("faltando");

  const carregar = async () => {
    setErro("");
    try { const l = await listarCopias(); setCopias(l); if (l[0] && !copiaId) setCopiaId(l[0].id); } catch (e: any) { setErro(e?.message || "Não foi possível listar as cópias."); setCopias([]); }
  };
  useEffect(() => { void carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setUnidades(new Set(unidadesFiltro)); }, [unidadesFiltro.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!copiaId) { setPrevia(null); return; }
    let vivo = true;
    setPrevia(null);
    previaRestauracao(copiaId, [...unidades]).then((p) => vivo && setPrevia(p)).catch((e) => vivo && setErro(e?.message || ""));
    return () => { vivo = false; };
  }, [copiaId, [...unidades].join(","), state?.lastUpdated]); // eslint-disable-line react-hooks/exhaustive-deps

  const nomesUnidades = (previa?.unidadesNaCopia || state?.franchises || []) as Array<{ id: string; name: string }>;
  const escolhidas = nomesUnidades.filter((u) => unidades.has(u.id)).map((u) => u.name);
  const resumo = previa ? [...Object.entries(previa.contagem).map(([s, n]) => `${n} ${NOMES[s] || s}`), ...(previa.parametros ? [`${previa.parametros} parâmetro(s)`] : [])].join(", ") : "";

  const totalModo = modo === "voltar" ? previa?.voltar?.total || 0 : previa?.total || 0;
  const restaurar = async () => {
    if (!totalModo) return;
    const onde = escolhidas.length ? escolhidas.join(", ") : "todas as unidades";
    const msg = modo === "voltar"
      ? `Voltar ${onde} para como estava nesta cópia?\n\n${previa?.voltar?.alterados || 0} registro(s) voltam ao que eram (ex.: contas pagas voltam a pagas) e ${previa?.voltar?.novos || 0} excluído(s) voltam.\nO que foi criado depois da cópia continua.\n\nAntes, o sistema guarda uma cópia de agora — se quiser desfazer, é só restaurá-la.`
      : `Restaurar ${previa?.total} registro(s) (${resumo}) de ${onde}?\n\nSó volta o que está faltando; nada do que existe hoje é alterado.`;
    if (!window.confirm(msg)) return;
    setOcupado(true);
    try {
      const r = await restaurarDaCopia(copiaId, [...unidades], modo);
      onRestaurado(r.state);
      toast.success(`${r.restaurados} registro(s) restaurado(s).`);
    } catch (e: any) {
      toast.error(e?.message || "Não foi possível restaurar.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div id="restaurar-copia" className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-extrabold text-emerald-900"><History className="h-4 w-4" /> Restaurar dados de uma cópia de segurança</h4>
          <p className="mt-1 text-xs text-emerald-900/80">O sistema guarda uma cópia antes de qualquer exclusão, uma por dia e quando você clica em "Fazer backup agora". Escolha a cópia: volte o sistema para como estava ou devolva só o que falta. Também dá para baixar a cópia.</p>
        </div>
        <button type="button" onClick={() => void carregar()} className="flex items-center gap-1 text-[11px] font-bold text-emerald-800 hover:underline"><RefreshCw className="h-3 w-3" /> Atualizar lista</button>
      </div>

      {copias === null ? <p className="text-xs text-[#69778c]">Carregando cópias…</p> : !copias.length ? (
        <p className="text-xs text-[#69778c]">{erro || "Ainda não há cópias guardadas. Elas passam a existir a partir da próxima gravação."}</p>
      ) : (
        <>
          <div>
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">1. Cópia</p>
            <select value={copiaId} onChange={(e) => setCopiaId(e.target.value)} className="w-full max-w-xl rounded-lg border border-[#dce4f0] bg-white px-3 py-2 text-xs" aria-label="Cópia de segurança">
              {copias.map((c) => <option key={c.id} value={c.id}>{quando(c.criadaEm)} — {c.motivo}{c.quem ? ` (${c.quem})` : ""}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void baixarCopiaDoServidor(copiaId).then(() => toast.success("Cópia baixada neste computador.")).catch((e) => toast.error(e?.message || "Não foi possível baixar."))} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800"><Download className="h-3.5 w-3.5" /> Baixar esta cópia</button>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">2. Como restaurar</p>
            <div className="flex flex-col gap-1.5 text-xs text-[#152238]">
              <label className="flex items-start gap-2"><input type="radio" name="modo-restaurar" checked={modo === "voltar"} onChange={() => setModo("voltar")} /><span><b>Voltar como estava nesta cópia</b> — baixas, exclusões e alterações voltam ao que eram. O que foi criado depois continua. Dá para desfazer.</span></label>
              <label className="flex items-start gap-2"><input type="radio" name="modo-restaurar" checked={modo === "faltando"} onChange={() => setModo("faltando")} /><span><b>Só o que está faltando</b> — devolve o que sumiu, sem mudar nada do que existe hoje.</span></label>
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">3. Unidades (nenhuma marcada = todas)</p>
            <div className="flex flex-wrap gap-2">
              {nomesUnidades.map((u) => (
                <label key={u.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${unidades.has(u.id) ? "border-emerald-500 bg-white text-emerald-900" : "border-[#e5eaf1] bg-white text-[#526078]"}`}>
                  <input type="checkbox" checked={unidades.has(u.id)} onChange={() => setUnidades((p) => { const n = new Set(p); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; })} aria-label={`Restaurar ${u.name}`} />
                  {u.name}
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#152238]">
              {previa && modo === "voltar" ? (totalModo ? <>Voltam como estavam: <b>{previa.voltar?.alterados || 0}</b> alterado(s) e <b>{previa.voltar?.novos || 0}</b> excluído(s) de <b>{escolhidas.length ? escolhidas.join(", ") : "todas as unidades"}</b>. O que foi criado depois continua.</> : "Nada a voltar: o sistema já está igual a esta cópia.") : !previa ? "Conferindo a cópia…" : previa.total ? <>Voltam <b>{previa.total}</b> registro(s) de <b>{escolhidas.length ? escolhidas.join(", ") : "todas as unidades"}</b>: {resumo}.</> : "Nada a restaurar: tudo desta cópia já está no sistema."}{previa?.excluidosDeProposito ? <> {previa.excluidosDeProposito} item(ns) que você excluiu depois desta cópia ficam de fora (não voltam).</> : null}
            </p>
            <button type="button" onClick={restaurar} disabled={!totalModo || ocupado} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-500 disabled:opacity-50">
              <History className="h-3.5 w-3.5" /> {ocupado ? "Restaurando…" : modo === "voltar" ? "Voltar como estava" : "Restaurar o que falta"}
            </button>
          </div>
        </>
      )}
    </div>
  );
};
