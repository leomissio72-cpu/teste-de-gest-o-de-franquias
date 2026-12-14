import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Check, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { GRUPOS_PAGINAS, MODELOS_PERFIL, NIVEIS_PAGINA, TODAS_PAGINAS, comNivel, nivelDaPagina, perfisDasPermissoes, type NivelPagina, type PerfilCustom } from "../utils/perfisCustom";

const BASES: Array<{ id: PerfilCustom["base"]; nome: string; ajuda: string }> = [
  { id: "operador", nome: "Operador", ajuda: "Só a própria loja; lança e consulta." },
  { id: "franqueado", nome: "Franqueado", ajuda: "Só a própria loja; gerencia." },
  { id: "admin", nome: "Administrador de Marca", ajuda: "Só a marca vinculada (ex.: sócio do Mexicanissimo)." },
  { id: "equipe", nome: "Equipe matriz", ajuda: "Toda a rede." },
];
const vazio = (): Omit<PerfilCustom, "id" | "criadoEm"> => ({ nome: "", descricao: "", base: "operador", aprovador: false, pagador: false, paginas: {}, niveis: {} });
/** Cores de cada nível (Sem acesso cinza, Ver azul, Editar âmbar, Total verde). */
const COR_NIVEL: Record<NivelPagina, string> = {
  sem: "border-[#e5eaf1] bg-[#f8fafd] text-[#94a3b8]",
  ver: "border-sky-300 bg-sky-50 text-sky-800",
  editar: "border-amber-300 bg-amber-50 text-amber-800",
  total: "border-emerald-300 bg-emerald-50 text-emerald-700",
};
const campo = "w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2 text-xs font-medium text-[#152238] focus:border-[#3c63da] focus:outline-none";

/** Perfis personalizados: escolher quais páginas cada perfil vê e se ele aprova pedidos. */
export const PerfisPaginasPainel: React.FC<{ permissions: Record<string, any>; users: Array<{ perfilCustomId?: string }>; onSalvar: (permissions: Record<string, any>) => Promise<void> }> = ({ permissions, users, onSalvar }) => {
  const perfis = useMemo(() => perfisDasPermissoes(permissions), [permissions]);
  const [editId, setEditId] = useState<string | null>(null);
  const [f, setF] = useState(vazio());
  const [salvando, setSalvando] = useState(false);
  const usados = (id: string) => users.filter((u) => u.perfilCustomId === id).length;
  const marcadas = Object.values(f.paginas).filter(Boolean).length;

  const gravar = async (lista: PerfilCustom[], ok: string) => {
    setSalvando(true);
    try { await onSalvar({ ...permissions, __perfis: Object.fromEntries(lista.map((p) => [p.id, p])) }); toast.success(ok); return true; }
    catch (e: any) { toast.error(e?.message || "Não foi possível salvar. Nada foi alterado."); return false; }
    finally { setSalvando(false); }
  };
  const salvar = async () => {
    const nome = f.nome.trim();
    if (nome.length < 2) { toast.error("Dê um nome ao perfil."); return; }
    if (perfis.some((p) => p.nome.toLowerCase() === nome.toLowerCase() && p.id !== editId)) { toast.error("Já existe um perfil com esse nome."); return; }
    if (!marcadas) { toast.error("Marque ao menos uma página."); return; }
    const novo: PerfilCustom = { ...f, nome, id: editId || `perfil_${Date.now().toString(36)}`, criadoEm: editId ? (perfis.find((p) => p.id === editId)?.criadoEm || new Date().toISOString()) : new Date().toISOString() };
    const lista = editId ? perfis.map((p) => (p.id === editId ? novo : p)) : [...perfis, novo];
    if (await gravar(lista, editId ? "Perfil atualizado." : "Perfil criado.")) { setEditId(null); setF(vazio()); }
  };
  const excluir = async (p: PerfilCustom) => {
    const n = usados(p.id);
    if (!window.confirm(n ? `${n} pessoa(s) usam o perfil "${p.nome}". Elas voltam a seguir só o nível de uso. Excluir o perfil?` : `Excluir o perfil "${p.nome}"?`)) return;
    await gravar(perfis.filter((x) => x.id !== p.id), "Perfil excluído.");
  };
  const definirNivel = async (p: PerfilCustom, pagina: string, nivel: NivelPagina) => gravar(perfis.map((x) => (x.id === p.id ? comNivel(x, pagina, nivel) : x)), "Nível atualizado.");
  const alternarPapel = async (p: PerfilCustom, papel: "aprovador" | "pagador") => gravar(perfis.map((x) => (x.id === p.id ? { ...x, [papel]: !x[papel] } : x)), "Papel atualizado.");
  const grupo = (ids: string[], nivel: NivelPagina) => setF((a) => ids.reduce((acc, i) => comNivel(acc, i, nivel), a));

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]" aria-label="Perfis e páginas">
      <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><ShieldCheck className="h-4 w-4 text-[#3c63da]" />{editId ? "Editar perfil" : "Criar perfil de acesso"}</h3>
        <label className="block text-[11px] font-bold text-[#526078]">Nome do perfil<input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={60} placeholder="Ex.: Sócio Mexicanissimo" className={`${campo} mt-1`} /></label>
        <label className="block text-[11px] font-bold text-[#526078]">Descrição<input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} maxLength={140} placeholder="Para que serve este perfil" className={`${campo} mt-1`} /></label>
        <label className="block text-[11px] font-bold text-[#526078]">Alcance dos dados
          <select value={f.base} onChange={(e) => setF({ ...f, base: e.target.value as PerfilCustom["base"] })} className={`${campo} mt-1`}>{BASES.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}</select>
          <span className="mt-0.5 block font-normal text-[#69778c]">{BASES.find((b) => b.id === f.base)?.ajuda}</span>
        </label>
        <div className="rounded-lg bg-[#f5f8ff] px-3 py-2 text-xs text-[#152238]">
          <p className="mb-1 text-[11px] font-bold text-[#526078]">Papel nos pedidos (vale para todas as pessoas com este perfil)</p>
          <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={f.aprovador} onChange={(e) => setF({ ...f, aprovador: e.target.checked })} />Aprovador — aprova ou recusa pedidos (freelancers e reembolsos)</label>
          <label className="mt-1 flex items-center gap-2 font-bold"><input type="checkbox" checked={Boolean(f.pagador)} onChange={(e) => setF({ ...f, pagador: e.target.checked })} />Pagador — registra o pagamento dos pedidos aprovados</label>
        </div>

        <div className="rounded-xl border border-[#dbe5f6] bg-[#f5f8ff] p-3">
          <p className="mb-1.5 text-[11px] font-bold text-[#315bc5]">Modelos prontos (1 clique)</p>
          <div className="flex flex-wrap gap-1.5">{MODELOS_PERFIL.map((m) => <button key={m.nome} type="button" onClick={() => setF({ nome: m.nome, descricao: m.descricao, base: m.base, aprovador: m.aprovador, pagador: false, paginas: Object.fromEntries(m.paginas.map((i) => [i, true])), niveis: Object.fromEntries(m.paginas.map((i) => [i, m.nome === "Somente leitura" ? "ver" : "total"])) as Record<string, NivelPagina> })} className="rounded-lg border border-[#cfd8e8] bg-white px-2 py-1 text-[11px] font-bold text-[#152238] hover:border-[#3c63da]">{m.nome}</button>)}</div>
        </div>

        <div className="flex items-center justify-between"><p className="text-[11px] font-bold text-[#526078]">O que este perfil faz em cada página ({marcadas} liberadas)</p>
          <span className="flex gap-1.5"><button type="button" onClick={() => grupo(TODAS_PAGINAS.map((p) => p.id), "total")} className="rounded-md bg-[#edf2ff] px-2 py-1 text-[10px] font-bold text-[#315bc5]">Tudo Total</button><button type="button" onClick={() => grupo(TODAS_PAGINAS.map((p) => p.id), "ver")} className="rounded-md bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-800">Tudo Ver</button><button type="button" onClick={() => grupo(TODAS_PAGINAS.map((p) => p.id), "sem")} className="rounded-md bg-[#f1f5f9] px-2 py-1 text-[10px] font-bold text-[#526078]">Limpar</button></span></div>
        <p className="text-[10px] text-[#69778c]">{NIVEIS_PAGINA.map((n) => `${n.nome}: ${n.ajuda}`).join(" · ")}</p>
        <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
          {GRUPOS_PAGINAS.map((g) => {
            const ids = g.paginas.map((p) => p.id);
            return (
              <fieldset key={g.grupo} className="rounded-lg border border-[#e5eaf1] p-2.5">
                <legend className="flex items-center gap-1.5 px-1 text-[11px] font-extrabold text-[#152238]">{g.grupo}
                  <select aria-label={`Nível de todas as páginas de ${g.grupo}`} value="" onChange={(e) => e.target.value && grupo(ids, e.target.value as NivelPagina)} className="rounded border border-[#dce4f0] bg-white px-1 py-0.5 text-[10px] font-bold text-[#526078]"><option value="">aplicar a todas…</option>{NIVEIS_PAGINA.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select>
                </legend>
                <div className="grid grid-cols-1 gap-1">{g.paginas.map((p) => { const n = nivelDaPagina(f, p.id); return (
                  <label key={p.id} className="flex items-center justify-between gap-2 text-[11px] text-[#334155]">{p.nome}
                    <select aria-label={`Nível em ${p.nome}`} value={n} onChange={(e) => setF((a) => comNivel(a, p.id, e.target.value as NivelPagina))} className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${COR_NIVEL[n]}`}>{NIVEIS_PAGINA.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
                  </label>); })}</div>
              </fieldset>
            );
          })}
        </div>
        <p className="text-[10px] text-[#69778c]">Início, Primeiros Passos, Manual e Notificações aparecem para todos. O alcance dos dados (loja ou marca) é sempre respeitado.</p>
        <div className="flex gap-2">
          <button type="button" disabled={salvando} onClick={() => void salvar()} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#3c63da] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-60"><Plus className="h-4 w-4" />{salvando ? "Salvando…" : editId ? "Salvar alterações" : "Cadastrar perfil"}</button>
          {editId && <button type="button" onClick={() => { setEditId(null); setF(vazio()); }} className="rounded-lg border border-[#dce4f0] px-3 text-xs font-bold text-[#526078]">Cancelar</button>}
        </div>
      </div>

      <div className="min-w-0 space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4">
        <h3 className="text-sm font-extrabold text-[#152238]">Perfis cadastrados: escolha o nível em cada página (Sem acesso, Ver, Editar ou Total)</h3>
        {perfis.length === 0 && <p className="rounded-lg border border-dashed border-[#cfd8e8] p-6 text-center text-xs text-[#69778c]">Nenhum perfil ainda. Crie o primeiro ao lado, por exemplo com o modelo “Sócio de uma marca”.</p>}
        {perfis.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-[#e5eaf1]">
            <table className="min-w-full text-[11px]">
              <thead className="bg-[#f8fafd] text-[#4b5e7a]"><tr><th className="sticky left-0 z-10 min-w-[190px] bg-[#f8fafd] px-3 py-2 text-left">Perfil</th><th className="whitespace-nowrap px-2 py-2 font-bold">Aprova pedidos</th><th className="whitespace-nowrap px-2 py-2 font-bold">Paga pedidos</th>{TODAS_PAGINAS.map((p) => <th key={p.id} className="whitespace-nowrap px-2 py-2 font-bold">{p.nome}</th>)}</tr></thead>
              <tbody className="divide-y divide-[#f0f4f9]">
                {perfis.map((p) => (
                  <tr key={p.id}>
                    <td className="sticky left-0 bg-white px-3 py-2 align-top">
                      <b className="block text-[#152238]">{p.nome}</b>
                      <span className="block text-[10px] text-[#69778c]">{BASES.find((b) => b.id === p.base)?.nome}{p.aprovador ? " · aprova pedidos" : ""}{p.pagador ? " · paga pedidos" : ""} · {usados(p.id)} pessoa(s)</span>
                      <span className="mt-1 flex gap-1"><button type="button" onClick={() => { setEditId(p.id); setF({ nome: p.nome, descricao: p.descricao || "", base: p.base, aprovador: p.aprovador, pagador: Boolean(p.pagador), paginas: { ...p.paginas }, niveis: { ...(p.niveis || {}) } }); }} className="inline-flex items-center gap-1 rounded border border-[#cfd8e8] px-1.5 py-0.5 text-[10px] font-bold text-[#315bc5]"><Pencil className="h-3 w-3" />Editar</button><button type="button" onClick={() => void excluir(p)} className="inline-flex items-center gap-1 rounded border border-red-200 px-1.5 py-0.5 text-[10px] font-bold text-red-700"><Trash2 className="h-3 w-3" />Excluir</button></span>
                    </td>
                    {(["aprovador", "pagador"] as const).map((papel) => (
                      <td key={papel} className="px-1 py-1 text-center"><button type="button" disabled={salvando} onClick={() => void alternarPapel(p, papel)} aria-pressed={Boolean(p[papel])} aria-label={`${p.nome}: ${papel === "aprovador" ? "aprova pedidos" : "paga pedidos"}`} className={`inline-flex h-7 w-9 items-center justify-center rounded-md border ${p[papel] ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-[#e5eaf1] bg-[#f8fafd] text-[#94a3b8]"}`}>{p[papel] ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</button></td>
                    ))}
                    {TODAS_PAGINAS.map((pg) => { const n = nivelDaPagina(p, pg.id); return (
                      <td key={pg.id} className="px-1 py-1 text-center"><select disabled={salvando} value={n} onChange={(e) => void definirNivel(p, pg.id, e.target.value as NivelPagina)} aria-label={`${p.nome}: ${pg.nome}`} className={`rounded-md border px-1 py-1 text-[10px] font-bold ${COR_NIVEL[n]}`}>{NIVEIS_PAGINA.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></td>
                    ); })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-[#69778c]">Para usar o perfil: em <b>Logins e senhas</b>, abra a pessoa e escolha o perfil personalizado. As páginas do menu seguem o perfil; o que cada pessoa pode ver de dados segue o “alcance” escolhido.</p>
      </div>
    </div>
  );
};
