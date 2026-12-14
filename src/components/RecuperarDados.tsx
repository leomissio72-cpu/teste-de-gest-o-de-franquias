import React, { useEffect, useMemo, useState } from "react";
import { LifeBuoy, X } from "lucide-react";
import toast from "react-hot-toast";
import type { CloudState, UserSession } from "../types";
import { ignorarItensRecuperaveis, procurarItensParaRecuperar, recuperarItens } from "../api";

const NOMES: Record<string, string> = {
  manualEntries: "Lançamentos", bills: "Contas a pagar", employees: "Funcionários", products: "Produtos",
  suppliers: "Fornecedores", notasFiscais: "Notas fiscais", franchises: "Unidades", businesses: "Marcas",
};
const brl = (v: any) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: any) => (/^\d{4}-\d{2}-\d{2}/.test(String(d || "")) ? String(d).slice(0, 10).split("-").reverse().join("/") : "");

interface Props {
  state: CloudState | null;
  userSession: UserSession | null;
  onRecuperado: (state: CloudState) => void;
}

/**
 * Aviso de recuperação: aparece quando este navegador (ou a cópia antiga do Firebase) tem itens
 * que não estão no sistema — por exemplo, lançados enquanto os dados ainda não ficavam guardados
 * na nuvem do servidor. A pessoa escolhe o que volta; nada é enviado sem ela confirmar.
 */
export const RecuperarDados: React.FC<Props> = ({ state, userSession, onRecuperado }) => {
  const [itens, setItens] = useState<Record<string, any[]>>({});
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const [procurado, setProcurado] = useState(false);

  useEffect(() => {
    if (!state || !userSession || procurado) return;
    setProcurado(true);
    void procurarItensParaRecuperar(state).then((achados) => {
      // Franqueado e operador só podem devolver itens das próprias unidades.
      const limitado = ["franqueado", "operador"].includes(String(userSession.profile || ""));
      const filtrado: Record<string, any[]> = {};
      for (const [secao, lista] of Object.entries(achados)) {
        const ok = limitado ? lista.filter((i) => String(i.tenant || i.tenantId || "") === String(userSession.tenant || "")) : lista;
        if (ok.length) filtrado[secao] = ok;
      }
      setItens(filtrado);
      setMarcados(new Set(Object.entries(filtrado).flatMap(([s, l]) => l.map((i) => `${s}:${i.id}`))));
    }).catch(() => undefined);
  }, [state, userSession, procurado]);

  const total = useMemo(() => Object.values(itens).reduce((s, l) => s + l.length, 0), [itens]);
  if (!total) return null;
  const nomeLoja = (id: any) => state?.franchises?.find((f) => f.id === id)?.name || (id === "dono" ? "Matriz" : String(id || ""));
  const resumo = Object.entries(itens).map(([s, l]) => `${l.length} ${NOMES[s]?.toLowerCase() || s}`).join(", ");

  const escolhidos = () => {
    const r: Record<string, any[]> = {};
    for (const [s, l] of Object.entries(itens)) {
      const sel = l.filter((i) => marcados.has(`${s}:${i.id}`));
      if (sel.length) r[s] = sel;
    }
    return r;
  };
  const naoEscolhidos = () => {
    const r: Record<string, any[]> = {};
    for (const [s, l] of Object.entries(itens)) {
      const sel = l.filter((i) => !marcados.has(`${s}:${i.id}`));
      if (sel.length) r[s] = sel;
    }
    return r;
  };

  const recuperar = async () => {
    if (!state) return;
    const sel = escolhidos();
    if (!Object.keys(sel).length) { toast.error("Marque pelo menos um item."); return; }
    setEnviando(true);
    try {
      const novo = await recuperarItens(state, sel, userSession?.name, userSession ? { profile: userSession.profile, tenant: userSession.tenant, login: userSession.login } : undefined);
      ignorarItensRecuperaveis(itens);
      onRecuperado(novo);
      setItens({});
      toast.success("Itens recuperados. Já aparecem para todos que usam o sistema.");
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível recuperar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  const descartar = () => {
    if (!window.confirm("Descartar estes itens? Eles não serão oferecidos de novo neste navegador.")) return;
    ignorarItensRecuperaveis(aberto ? naoEscolhidos() : itens);
    setItens(aberto ? escolhidos() : {});
    if (!aberto) toast("Itens descartados.");
  };

  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-[#152238]" role="status">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <LifeBuoy className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="text-sm font-extrabold text-amber-900">Encontramos dados que ainda não estão no sistema</p>
            <p className="mt-0.5 text-xs text-amber-900/80">
              Este navegador (ou a cópia antiga do Firebase) guarda {resumo} que não aparecem para os outros usuários.
              Confira e recupere: eles passam a valer para todos.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setAberto((v) => !v)} className="rounded-xl border border-amber-400 bg-white px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100">
            {aberto ? "Esconder lista" : "Ver o que é"}
          </button>
          <button type="button" disabled={enviando} onClick={recuperar} className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50">
            {enviando ? "Recuperando…" : `Recuperar ${aberto ? "marcados" : "tudo"}`}
          </button>
          <button type="button" onClick={descartar} title={aberto ? "Descartar os não marcados" : "Descartar"} className="rounded-lg p-2 text-amber-800 hover:bg-amber-100"><X className="h-4 w-4" /></button>
        </div>
      </div>
      {aberto && (
        <div className="mt-3 max-h-80 space-y-3 overflow-y-auto rounded-xl border border-amber-200 bg-white p-3">
          {Object.entries(itens).map(([secao, lista]) => (
            <div key={secao}>
              <p className="mb-1 text-[11px] font-extrabold uppercase tracking-wider text-[#69778c]">{NOMES[secao] || secao} ({lista.length})</p>
              <div className="divide-y divide-[#f0f4fb]">
                {lista.map((i) => {
                  const k = `${secao}:${i.id}`;
                  return (
                    <label key={k} className="flex cursor-pointer items-center gap-2 py-1.5 text-xs">
                      <input type="checkbox" checked={marcados.has(k)} onChange={() => setMarcados((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />
                      <span className="w-20 shrink-0 text-[#8ea1be]">{br(i.date || i.vencimento || i.dataEmissao)}</span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{i.desc || i.name || i.nome || i.emitente?.nome || i.id}</span>
                      <span className="shrink-0 text-[#69778c]">{nomeLoja(i.tenant || i.tenantId)}</span>
                      {i.value !== undefined && <span className={`w-28 shrink-0 text-right font-bold ${i.type === "entrada" ? "text-emerald-700" : "text-[#152238]"}`}>{brl(i.value)}</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
