import React, { useEffect, useMemo, useState } from "react";
import { AlertOctagon, RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";
import { buscarLogErros, resolverErrosAPI } from "../../api";
import { AssistenteIA } from "../AssistenteIA";

/** Log de erros do sistema (servidor e telas): quem, quando, onde e a mensagem técnica. */
export const LogErrosScreen: React.FC = () => {
  const [erros, setErros] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [falha, setFalha] = useState("");
  const [busca, setBusca] = useState("");
  const [origem, setOrigem] = useState<"todas" | "servidor" | "tela">("todas");
  const [aberto, setAberto] = useState<string | null>(null);
  const [verCorrigidos, setVerCorrigidos] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const carregar = async () => {
    setCarregando(true); setFalha("");
    try { setErros(await buscarLogErros()); } catch (e: any) { setFalha(e?.message || "Não foi possível carregar."); }
    finally { setCarregando(false); }
  };
  useEffect(() => { void carregar(); }, []);
  const corrigidos = useMemo(() => erros.filter((e) => e.resolvidoEm).length, [erros]);
  const lista = useMemo(() => erros.filter((e) => (verCorrigidos || !e.resolvidoEm) && (origem === "todas" || e.origem === origem)
    && (!busca || [e.codigo, e.mensagem, e.detalhe, e.rota, e.usuario, e.tela, e.unidade].some((v) => String(v || "").toLowerCase().includes(busca.toLowerCase())))), [erros, origem, busca, verCorrigidos]);
  const marcar = async (ids: string[], desfazer = false) => {
    if (!ids.length) return;
    if (!desfazer && ids.length > 1 && !window.confirm(`Marcar ${ids.length} erro(s) como corrigidos? Eles saem da lista, mas não são apagados (dá para mostrar de novo).`)) return;
    setSalvando(true);
    try { setErros(await resolverErrosAPI(ids, desfazer)); toast.success(desfazer ? "Voltou para a lista." : `${ids.length} erro(s) marcado(s) como corrigido(s).`); }
    catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  const quando = (iso: string) => { try { return new Date(iso).toLocaleString("pt-BR"); } catch { return iso; } };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Configurações & Gestão</p>
          <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><AlertOctagon className="h-5 w-5 text-red-600" /> Log de erros</h2>
          <p className="mt-1 text-sm text-[#4b5e7a]">Erros que aconteceram no sistema (servidor e telas), do mais recente para o mais antigo. Guarda os últimos 300.</p>
        </div>
        <button type="button" onClick={() => void carregar()} className="inline-flex items-center gap-1.5 rounded-xl border border-[#dbe5f6] bg-white px-3 py-2 text-xs font-bold text-[#315bc5] hover:bg-[#f1f6ff]"><RefreshCw className={`h-3.5 w-3.5 ${carregando ? "animate-spin" : ""}`} /> Atualizar</button>
      </div>
      <div className="flex flex-wrap gap-2 rounded-xl border border-[#e5eaf1] bg-white p-3">
        <label className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#94a3b8]" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar código (E-…), mensagem, usuário, unidade…" aria-label="Buscar no log" className="w-full rounded-lg border border-[#e5eaf1] py-2 pl-8 pr-2 text-xs" /></label>
        <select value={origem} onChange={(e) => setOrigem(e.target.value as any)} aria-label="Origem do erro" className="rounded-lg border border-[#e5eaf1] px-2 py-2 text-xs font-semibold"><option value="todas">Servidor e telas</option><option value="servidor">Só servidor</option><option value="tela">Só telas</option></select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#4b5e7a]">{lista.filter((e) => !e.resolvidoEm).length} erro(s) a resolver{corrigidos ? ` · ${corrigidos} já corrigido(s)` : ""}</span>
        <div className="flex flex-wrap gap-2">
          {corrigidos > 0 && <button type="button" onClick={() => setVerCorrigidos(!verCorrigidos)} className="rounded-lg border border-[#dbe5f6] bg-white px-3 py-1.5 font-bold text-[#315bc5]">{verCorrigidos ? "Esconder corrigidos" : "Mostrar corrigidos"}</button>}
          <button type="button" disabled={salvando || !lista.some((e) => !e.resolvidoEm)} onClick={() => void marcar(lista.filter((e) => !e.resolvidoEm).map((e) => e.id))} className="rounded-lg bg-[#315bc5] px-3 py-1.5 font-bold text-white disabled:opacity-50">Marcar os da lista como corrigidos</button>
        </div>
      </div>
      {falha && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">{falha}</div>}
      <div className="overflow-x-auto rounded-xl border border-[#e5eaf1] bg-white">
        <table className="w-full min-w-[760px] text-xs">
          <thead className="bg-[#f8fafd] text-[10px] uppercase tracking-wide text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Quando</th><th className="px-3 py-2 text-left">Onde</th><th className="px-3 py-2 text-left">Quem</th><th className="px-3 py-2 text-left">Mensagem</th></tr></thead>
          <tbody className="divide-y divide-[#f0f4f9]">
            {lista.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-[#8ea1be]">{carregando ? "Carregando…" : "Nenhum erro registrado."}</td></tr>}
            {lista.map((e) => (
              <React.Fragment key={e.id}>
                <tr className="cursor-pointer hover:bg-[#f8faff]" onClick={() => setAberto(aberto === e.id ? null : e.id)}>
                  <td className="whitespace-nowrap px-3 py-2 text-[#4b5e7a]">{quando(e.quando)}</td>
                  <td className="px-3 py-2"><span className={`mr-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${e.origem === "tela" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>{e.origem}{e.status ? ` ${e.status}` : ""}</span><span className="font-mono text-[10px] text-[#526078]">{e.tela || e.rota}</span></td>
                  <td className="px-3 py-2 text-[#334155]">{e.usuario || "—"}{e.perfil ? <span className="text-[10px] text-[#8ea1be]"> · {e.perfil}</span> : null}{e.unidade ? <span className="block text-[10px] text-[#8ea1be]">{e.unidade}</span> : null}</td>
                  <td className={`px-3 py-2 font-semibold ${e.resolvidoEm ? "text-[#8ea1be] line-through decoration-[#b9c4d6]" : "text-[#0f2240]"}`}>{e.codigo && <span className="mr-1.5 rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] text-red-700">{e.codigo}</span>}{e.mensagem}</td>
                </tr>
                {aberto === e.id && <tr><td colSpan={4} className="bg-[#0f172a] px-3 py-2 text-[10px] text-slate-200"><span className="break-all font-mono">{e.detalhe || "Sem detalhe técnico."}</span>{e.resolvidoEm && <span className="mt-1 block text-emerald-300">Corrigido em {quando(e.resolvidoEm)}{e.resolvidoPor ? ` por ${e.resolvidoPor}` : ""}</span>}<button type="button" disabled={salvando} onClick={(ev) => { ev.stopPropagation(); void marcar([e.id], Boolean(e.resolvidoEm)); }} className="mt-2 rounded border border-slate-500 px-2 py-1 font-bold text-white">{e.resolvidoEm ? "Voltar para a lista" : "Marcar como corrigido"}</button></td></tr>}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-[#8ea1be]">Clique em um erro para ver o detalhe técnico. Senhas e conteúdo de arquivos nunca são gravados no log.</p>
      <AssistenteIA tela="erros" titulo="Assistente: entender os erros" sugestoes={["Explique o erro mais recente e o que fazer", "Quais erros se repetem mais?", "O erro do certificado digital: o que o usuário deve fazer?"]} />
    </div>
  );
};
