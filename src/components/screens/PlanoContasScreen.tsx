import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { BillItem, Business, FranchiseUnit, ManualEntry, PlanoContaItem } from "../../types";
import { ChevronDown, Layers, Plus, Search, Trash2 } from "lucide-react";
import { classifyExpense } from "../../utils/calculations";
import { isIntercompanyEntry } from "../../utils/intercompany";
import { escopoAtual, noEscopo } from "../../utils/escopo";

interface Props {
  planoContas: PlanoContaItem[];
  onSave: (items: PlanoContaItem[]) => Promise<void> | void;
  manualEntries?: ManualEntry[];
  bills?: BillItem[];
  franchises?: FranchiseUnit[];
  businesses?: Business[];
  currentTenantId?: string;
  currentBusinessId?: string;
}

type Grupo = "receita" | "cmv" | "cmo" | "outra" | "imposto";
const GRUPOS: Array<{ id: Grupo; codigo: string; nome: string; ajuda: string; cor: string; tipo: PlanoContaItem["tipo"] }> = [
  { id: "receita", codigo: "1", nome: "Receitas", ajuda: "Entradas: vendas, serviços, recebimentos.", cor: "text-emerald-700 bg-emerald-50 border-emerald-200", tipo: "receita" },
  { id: "cmv", codigo: "2", nome: "CMV — Custo de mercadoria / insumos", ajuda: "Compras de fornecedores, mercadorias, insumos.", cor: "text-blue-700 bg-blue-50 border-blue-200", tipo: "custo" },
  { id: "cmo", codigo: "3", nome: "CMO — Custo de mão de obra", ajuda: "Folha, encargos, pró-labore, vale-transporte, serviços de pessoal.", cor: "text-orange-700 bg-orange-50 border-orange-200", tipo: "custo" },
  { id: "outra", codigo: "4", nome: "Despesas operacionais", ajuda: "Aluguel, contas de consumo, sistemas, manutenção e demais despesas.", cor: "text-red-700 bg-red-50 border-red-200", tipo: "despesa" },
  { id: "imposto", codigo: "5", nome: "Impostos e tributos", ajuda: "DAS, impostos e contribuições.", cor: "text-purple-700 bg-purple-50 border-purple-200", tipo: "despesa" },
];
const fmt = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const chave = (nome: string) => nome.trim().toLowerCase();

interface ContaUsada { nome: string; grupo: Grupo; grupoAutomatico: Grupo; lancamentos: number; contas: number; total: number; personalizada: boolean }

/**
 * Plano de Contas montado a partir das categorias que a rede realmente usa (lançamentos manuais, extratos,
 * notas e contas a pagar), organizado como no DRE. Mudar o grupo de uma categoria muda como o DRE e o
 * Analítico a classificam. Contas cadastradas à mão também aparecem e nunca são apagadas sem pedido.
 */
export const PlanoContasScreen: React.FC<Props> = ({ planoContas, onSave, manualEntries = [], bills = [], franchises = [], businesses = [], currentTenantId = "dono", currentBusinessId = "all" }) => {
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const [busca, setBusca] = useState("");
  const [fechados, setFechados] = useState<Set<Grupo>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [nova, setNova] = useState<{ nome: string; grupo: Grupo } | null>(null);

  // Escolhas já salvas no plano (categoria → grupo) e contas cadastradas à mão.
  const escolhas = useMemo(() => {
    const m = new Map<string, PlanoContaItem>();
    for (const i of planoContas || []) if (i?.nome) m.set(chave(i.nome), i);
    return m;
  }, [planoContas]);

  const contas = useMemo<ContaUsada[]>(() => {
    const mapa = new Map<string, ContaUsada>();
    const somar = (nome: string, auto: Grupo, valor: number, tipo: "lanc" | "conta") => {
      const n = (nome || "Sem categoria").trim();
      const k = chave(n);
      const salvo = escolhas.get(k);
      const grupo = (salvo?.dreGrupo as Grupo) || (salvo?.tipo === "receita" ? "receita" : auto);
      const c = mapa.get(k) || { nome: n, grupo, grupoAutomatico: auto, lancamentos: 0, contas: 0, total: 0, personalizada: Boolean(salvo?.dreGrupo) };
      if (tipo === "lanc") { c.lancamentos += 1; c.total += valor; } else c.contas += 1;
      mapa.set(k, c);
    };
    for (const e of manualEntries) {
      if (isIntercompanyEntry(e) || !noEscopo(e.tenant, escopo, franchises)) continue;
      if (e.type === "entrada") somar(e.catName, "receita", Number(e.value) || 0, "lanc");
      else somar(e.catName, classifyExpense({ catId: "", catName: e.catName }) as Grupo, Number(e.value) || 0, "lanc");
    }
    for (const b of bills) {
      if (!noEscopo(b.tenantId, escopo, franchises)) continue;
      somar(b.cat, classifyExpense({ catId: "", catName: b.cat }) as Grupo, 0, "conta");
    }
    // Contas cadastradas à mão que ainda não têm movimento.
    for (const i of planoContas || []) {
      const k = chave(i.nome || "");
      if (!k || mapa.has(k) || i.ativo === false) continue;
      const grupo = (i.dreGrupo as Grupo) || (i.tipo === "receita" ? "receita" : i.tipo === "custo" ? "cmv" : "outra");
      mapa.set(k, { nome: i.nome, grupo, grupoAutomatico: grupo, lancamentos: 0, contas: 0, total: 0, personalizada: true });
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  }, [manualEntries, bills, escopo, franchises, escolhas, planoContas]);

  const filtradas = contas.filter((c) => !busca || c.nome.toLowerCase().includes(busca.toLowerCase()));

  const salvarPlano = async (proximo: PlanoContaItem[], msg: string) => {
    setSalvando(true);
    try { await onSave(proximo); toast.success(msg); }
    catch (error: any) { toast.error(error?.message || "Não foi possível salvar o plano de contas."); }
    finally { setSalvando(false); }
  };

  const mudarGrupo = (c: ContaUsada, grupo: Grupo) => {
    const def = GRUPOS.find((g) => g.id === grupo)!;
    const k = chave(c.nome);
    const existente = (planoContas || []).find((i) => chave(i.nome || "") === k);
    const item: PlanoContaItem = existente
      ? { ...existente, dreGrupo: grupo, tipo: def.tipo, ativo: true }
      : { id: `conta_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, codigo: def.codigo, nome: c.nome, tipo: def.tipo, dreGrupo: grupo, ativo: true, criadoEm: new Date().toISOString() };
    const proximo = existente ? (planoContas || []).map((i) => (i.id === existente.id ? item : i)) : [...(planoContas || []), item];
    void salvarPlano(proximo, `"${c.nome}" agora é ${def.nome}. O DRE e o Analítico já usam essa classificação.`);
  };

  const voltarAutomatico = (c: ContaUsada) => {
    const k = chave(c.nome);
    const proximo = (planoContas || []).map((i) => (chave(i.nome || "") === k ? { ...i, dreGrupo: undefined } : i));
    void salvarPlano(proximo, `"${c.nome}" voltou para a classificação automática.`);
  };

  const removerManual = (c: ContaUsada) => {
    if (c.lancamentos || c.contas) return;
    if (!window.confirm(`Remover a conta "${c.nome}" do plano? Ela não tem nenhum lançamento.`)) return;
    void salvarPlano((planoContas || []).filter((i) => chave(i.nome || "") !== chave(c.nome)), "Conta removida do plano.");
  };

  const adicionar = () => {
    if (!nova?.nome.trim()) return;
    if (contas.some((c) => chave(c.nome) === chave(nova.nome))) { toast.error("Já existe uma conta com esse nome."); return; }
    const def = GRUPOS.find((g) => g.id === nova.grupo)!;
    const item: PlanoContaItem = { id: `conta_${Date.now()}`, codigo: def.codigo, nome: nova.nome.trim(), tipo: def.tipo, dreGrupo: nova.grupo, ativo: true, editavel: true, criadoEm: new Date().toISOString() };
    void salvarPlano([...(planoContas || []), item], "Conta criada no plano.").then(() => setNova(null));
  };

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-widest text-[#2563eb]">Financeiro</p>
          <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Layers className="h-5 w-5 text-[#2563eb]" /> Plano de Contas</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#4b5e7a]">
            As contas abaixo são as categorias que {escopo.redeToda ? "a rede" : escopo.rotulo} realmente usa — lançamentos manuais, extratos, notas e contas a pagar —
            organizadas como no DRE. Se alguma estiver no grupo errado, troque o grupo: o DRE e o Analítico passam a usar a sua escolha.
          </p>
        </div>
        <button type="button" onClick={() => setNova({ nome: "", grupo: "outra" })} className="flex items-center gap-2 rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-bold text-white hover:bg-[#1d4ed8]">
          <Plus className="h-4 w-4" /> Nova conta
        </button>
      </div>

      {nova && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#c4d3f0] bg-[#f8faff] p-4">
          <label className="min-w-[220px] flex-1 text-xs font-bold text-[#334155]">Nome da conta
            <input autoFocus value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} placeholder="Ex.: Manutenção de máquinas" className="mt-1 w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2 text-sm font-normal" />
          </label>
          <label className="text-xs font-bold text-[#334155]">Grupo
            <select value={nova.grupo} onChange={(e) => setNova({ ...nova, grupo: e.target.value as Grupo })} className="mt-1 block rounded-lg border border-[#dce4f0] bg-white px-3 py-2 text-sm font-normal">
              {GRUPOS.map((g) => <option key={g.id} value={g.id}>{g.codigo}. {g.nome}</option>)}
            </select>
          </label>
          <button type="button" onClick={adicionar} disabled={salvando || !nova.nome.trim()} className="rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Criar</button>
          <button type="button" onClick={() => setNova(null)} className="rounded-lg border border-[#dce4f0] bg-white px-4 py-2 text-sm font-bold text-[#334155]">Cancelar</button>
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar conta…" className="w-full rounded-lg border border-[#dce4f0] bg-white py-2 pl-9 pr-3 text-sm" />
      </div>

      {GRUPOS.map((g) => {
        const doGrupo = filtradas.filter((c) => c.grupo === g.id);
        const total = doGrupo.reduce((s, c) => s + c.total, 0);
        const fechado = fechados.has(g.id);
        return (
          <div key={g.id} className="overflow-hidden rounded-xl border border-[#e8edf5] bg-white">
            <button type="button" onClick={() => setFechados((p) => { const n = new Set(p); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#f8fafd]" aria-expanded={!fechado}>
              <span className="flex items-center gap-2">
                <ChevronDown className={`h-4 w-4 text-[#64748b] transition-transform ${fechado ? "-rotate-90" : ""}`} />
                <span className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${g.cor}`}>{g.codigo}</span>
                <span>
                  <b className="block text-sm text-[#0f2240]">{g.nome}</b>
                  <span className="text-[11px] text-[#64748b]">{g.ajuda}</span>
                </span>
              </span>
              <span className="text-right text-xs text-[#64748b]"><b className="block text-sm text-[#0f2240]">{fmt(total)}</b>{doGrupo.length} conta(s)</span>
            </button>
            {!fechado && (
              doGrupo.length === 0 ? <p className="border-t border-[#f0f4f9] px-4 py-3 text-xs text-[#94a3b8]">Nenhuma conta neste grupo.</p> : (
                <div className="overflow-x-auto border-t border-[#f0f4f9]">
                  <table className="w-full min-w-[640px] text-xs">
                    <thead className="bg-[#f8fafd] text-[10px] uppercase tracking-wide text-[#64748b]">
                      <tr><th className="px-4 py-2 text-left">Código</th><th className="px-4 py-2 text-left">Conta</th><th className="px-4 py-2 text-right">Lançamentos</th><th className="px-4 py-2 text-right">Contas a pagar</th><th className="px-4 py-2 text-right">Movimentado</th><th className="px-4 py-2 text-left">Grupo</th></tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f4f9]">
                      {doGrupo.map((c, i) => (
                        <tr key={c.nome}>
                          <td className="px-4 py-2 font-mono text-[#64748b]">{g.codigo}.{String(i + 1).padStart(2, "0")}</td>
                          <td className="px-4 py-2 font-semibold text-[#0f2240]">{c.nome}{c.personalizada && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">escolhido por você</span>}</td>
                          <td className="px-4 py-2 text-right">{c.lancamentos}</td>
                          <td className="px-4 py-2 text-right">{c.contas}</td>
                          <td className="px-4 py-2 text-right font-mono font-bold">{fmt(c.total)}</td>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <select value={c.grupo} disabled={salvando || g.id === "receita"} onChange={(e) => mudarGrupo(c, e.target.value as Grupo)} aria-label={`Grupo da conta ${c.nome}`} className="rounded-lg border border-[#dce4f0] bg-white px-2 py-1 text-[11px] disabled:opacity-60">
                                {GRUPOS.filter((x) => (g.id === "receita" ? x.id === "receita" : x.id !== "receita")).map((x) => <option key={x.id} value={x.id}>{x.codigo}. {x.nome.split(" — ")[0]}</option>)}
                              </select>
                              {c.personalizada && c.grupo !== c.grupoAutomatico && <button type="button" onClick={() => voltarAutomatico(c)} className="text-[10px] font-bold text-[#2563eb] hover:underline">automático</button>}
                              {!c.lancamentos && !c.contas && c.personalizada && <button type="button" onClick={() => removerManual(c)} title="Remover conta sem movimento" className="text-[#94a3b8] hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        );
      })}
    </div>
  );
};
