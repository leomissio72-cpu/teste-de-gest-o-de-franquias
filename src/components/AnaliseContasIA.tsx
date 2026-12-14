import React, { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { analisarContas, type ContaAnalise } from "../utils/analiseContas";
import { perguntarAssistenteIA } from "../api";

const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Análise das contas a pagar na própria página: avisa o que está fora do padrão (outliers). A conta é feita aqui, sem IA; a IA só explica. */
export const AnaliseContasIA: React.FC<{ contas: ContaAnalise[]; tenantId?: string }> = ({ contas, tenantId }) => {
  const { destaques, resumo } = useMemo(() => analisarContas(contas, hojeLocal()), [contas]);
  const [aberto, setAberto] = useState(true);
  const [todos, setTodos] = useState(false);
  const [explicando, setExplicando] = useState(false);
  const [explicacao, setExplicacao] = useState<{ texto: string; aviso?: string } | null>(null);
  const lista = todos ? destaques : destaques.slice(0, 4);
  const altas = destaques.filter((d) => d.gravidade === "alta").length;

  const explicar = async () => {
    setExplicando(true); setExplicacao(null);
    try {
      const r = await perguntarAssistenteIA({ tela: "contas", tenantId, contexto: { resumoTexto: `${resumo}\n${destaques.slice(0, 8).map((d) => `• ${d.titulo} — ${d.detalhe}`).join("\n")}`, destaques: destaques.slice(0, 12).map((d) => ({ tipo: d.tipo, gravidade: d.gravidade, titulo: d.titulo, detalhe: d.detalhe, valor: d.valor })) }, conversa: [{ papel: "usuario", texto: "O que merece atenção primeiro nestas contas e o que devo conferir?" }] });
      setExplicacao({ texto: r.resposta, aviso: r.avisoIA });
    } catch (e: any) { setExplicacao({ texto: "", aviso: e?.message || "Não consegui explicar agora." }); }
    finally { setExplicando(false); }
  };

  return (
    <section className="rounded-2xl border border-[#cfd8e8] bg-[#f5f8ff] p-4" aria-label="Análise de contas">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex w-full items-center justify-between gap-2 text-left">
        <span className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><Sparkles className="h-4 w-4 text-[#3c63da]" />Análise de contas
          {destaques.length > 0 ? <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${altas ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{destaques.length} fora do padrão</span> : <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">tudo normal</span>}
        </span>
        {aberto ? <ChevronUp className="h-4 w-4 text-[#69778c]" /> : <ChevronDown className="h-4 w-4 text-[#69778c]" />}
      </button>
      {aberto && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-[#4b5e7a]">{resumo}</p>
          {lista.length > 0 && (
            <ul className="space-y-1.5">
              {lista.map((d) => (
                <li key={`${d.id}${d.tipo}`} className={`flex items-start gap-2 rounded-lg border bg-white px-3 py-2 text-xs ${d.gravidade === "alta" ? "border-red-200" : "border-amber-200"}`}>
                  <AlertTriangle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${d.gravidade === "alta" ? "text-red-600" : "text-amber-600"}`} />
                  <span><b className="block text-[#152238]">{d.titulo}</b><span className="text-[#4b5e7a]">{d.detalhe}</span></span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {destaques.length > 4 && <button type="button" onClick={() => setTodos(!todos)} className="rounded-lg border border-[#cfd8e8] bg-white px-3 py-1.5 text-[11px] font-bold text-[#315bc5]">{todos ? "Ver menos" : `Ver todos (${destaques.length})`}</button>}
            {destaques.length > 0 && <button type="button" disabled={explicando} onClick={() => void explicar()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#3c63da] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2f52c0] disabled:opacity-60"><Sparkles className="h-3.5 w-3.5" />{explicando ? "Analisando…" : "Explicar com a IA"}</button>}
          </div>
          {explicacao && (
            <div className="space-y-1 rounded-lg border border-[#cfd8e8] bg-white p-3 text-xs text-[#152238]" role="status">
              {explicacao.texto && <p className="whitespace-pre-wrap">{explicacao.texto}</p>}
              {explicacao.aviso && <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">{explicacao.aviso}</p>}
            </div>
          )}
          <p className="text-[10px] text-[#69778c]">Compara com o histórico do mesmo fornecedor (12 meses), com a média da categoria nos últimos 3 meses e procura contas repetidas. Valores em {brl(0).replace(/[\d,.\s]/g, "")}.</p>
        </div>
      )}
    </section>
  );
};
