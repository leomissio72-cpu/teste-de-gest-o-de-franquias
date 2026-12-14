import { PerfisPaginasPainel } from "../PerfisPaginasPainel";
import { perfisDasPermissoes } from "../../utils/perfisCustom";
import React, { useMemo, useState } from "react";
import { AcessosPainel } from "../AcessosPainel";
import { FranchiseUnit, ScreenType, UserAccount, Employee, UserSession, Business } from "../../types";
import { Building2, KeyRound, LockKeyhole, Pencil, Plus, ShieldCheck, Trash2, UserCheck, X } from "lucide-react";

interface UsersScreenProps {
  users: UserAccount[];
  currentTenantId?: string;
  currentBusinessId?: string;
  businesses?: Business[];
  permissions?: Record<string, any>;
  employees: Employee[];
  franchises: FranchiseUnit[];
  userSession: UserSession | null;
  onSaveUsers: (users: UserAccount[], credential?: { userId: string; password: string }) => Promise<void>;
  onNavigate: (screen: ScreenType) => void;
  onSavePermissions?: (permissions: Record<string, any>) => Promise<void>;
  /** Abre já numa aba (ex.: "perfis" vindo do menu). */
  abaInicial?: "logins" | "mapa" | "perfis";
}

type UserForm = Omit<UserAccount, "id" | "last"> & { id?: string; pass: string };

const emptyForm: UserForm = {
  nome: "", email: "", login: "", pass: "", perfil: "operador", unidade: "", status: "ativo", employeeId: "", perfilCustomId: "", aprovador: false,
};

const profileLabels: Record<string, string> = {
  dono: "Administrador Geral — acesso total",
  equipe: "Equipe matriz",
  admin: "Administrador de Marca",
  franqueado: "Franqueado — gerencia a loja",
  operador: "Operador — acesso limitado",
};

export const UsersScreen: React.FC<UsersScreenProps> = ({ users, employees, franchises, userSession, onSaveUsers, currentTenantId = "dono", currentBusinessId = "all", businesses = [], permissions = {}, onSavePermissions, abaInicial }) => {
  const [aba, setAba] = useState<"logins" | "mapa" | "perfis">(abaInicial || "logins");
  const perfisCustom = useMemo(() => perfisDasPermissoes(permissions), [permissions]);
  const [fBusca, setFBusca] = useState("");
  const [fNivel, setFNivel] = useState("todos");
  const [fUnidade, setFUnidade] = useState("todas");
  const [fStatus, setFStatus] = useState("todos");
  const [fAprovador, setFAprovador] = useState("todos");
  const podeGerirPerfis = ["dono", "equipe"].includes(userSession?.profile || "") && Boolean(onSavePermissions);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const isFranchisee = userSession?.profile === "franqueado";
  // Só quem tem acesso total pode dar acesso total (Administrador Geral) a outra pessoa.
  const podeDarAcessoTotal = userSession?.profile === "dono";
  const niveis = isFranchisee ? ["operador", "franqueado"] : podeDarAcessoTotal ? ["dono", "equipe", "admin", "franqueado", "operador"] : ["operador", "franqueado", "admin", "equipe"];
  const canManage = ["dono", "equipe", "admin", "franqueado"].includes(userSession?.profile || "");
  const availableUnits = isFranchisee ? franchises.filter((unit) => unit.id === userSession?.tenant) : franchises;
  const visibleUsers = useMemo(() => {
    if (isFranchisee) return users.filter((user) => user.unidade === userSession?.tenant);
    // Segue o filtro lateral: unidade escolhida, ou todas as unidades da marca escolhida.
    if (franchises.some((f) => f.id === currentTenantId)) return users.filter((user) => user.unidade === currentTenantId);
    const biz = currentBusinessId !== "all" ? currentBusinessId : currentTenantId.startsWith("biz") ? currentTenantId : "";
    if (biz) {
      const ids = new Set(franchises.filter((f) => f.businessId === biz).map((f) => f.id));
      return users.filter((user) => ids.has(user.unidade) || user.unidade === biz);
    }
    return users;
  }, [isFranchisee, userSession?.tenant, users, franchises, currentTenantId, currentBusinessId]);

  // Filtros da lista de acessos (busca, nível, perfil personalizado, unidade/marca, situação, aprovador).
  const usuariosFiltrados = useMemo(() => visibleUsers.filter((u) => {
    const q = fBusca.trim().toLowerCase();
    if (q && ![u.nome, u.login, u.email].some((v) => String(v || "").toLowerCase().includes(q))) return false;
    if (fNivel !== "todos" && (fNivel.startsWith("pc:") ? u.perfilCustomId !== fNivel.slice(3) : u.perfil !== fNivel)) return false;
    if (fUnidade !== "todas") { const unidadesDaMarca = franchises.filter((f) => f.businessId === fUnidade).map((f) => f.id); if (u.unidade !== fUnidade && !unidadesDaMarca.includes(u.unidade)) return false; }
    if (fStatus !== "todos" && u.status !== fStatus) return false;
    return true;
  }), [visibleUsers, fBusca, fNivel, fUnidade, fStatus, fAprovador, franchises]);
  const filtrosAtivos = [fBusca, fNivel !== "todos", fUnidade !== "todas", fStatus !== "todos"].filter(Boolean).length;

  const unitName = (id: string) => id === "dono" ? "Rede consolidada" : franchises.find((unit) => unit.id === id)?.name || id || "Sem unidade";
  const employeeOptions = employees.filter((employee) => availableUnits.some((unit) => unit.id === employee.unidade) && !users.some((user) => user.employeeId === employee.id && user.id !== editingId));

  const openNew = () => {
    setEditingId(null);
    setForm({ ...emptyForm, unidade: isFranchisee ? userSession?.tenant || "" : availableUnits[0]?.id || "", perfil: isFranchisee ? "operador" : "operador" });
    setMessage(null); setShowForm(true);
  };
  const openEdit = (user: UserAccount) => {
    setEditingId(user.id);
    setForm({ id: user.id, nome: user.nome, email: user.email, login: user.login, pass: "", perfil: user.perfil as UserForm["perfil"], unidade: user.unidade, status: user.status, employeeId: user.employeeId || "", perfilCustomId: user.perfilCustomId || "", aprovador: user.aprovador === true });
    setMessage(null); setShowForm(true);
  };
  const update = (key: keyof UserForm, value: string) => setForm((current) => {
    const next = { ...current, [key]: value };
    // Acesso total e equipe matriz enxergam a rede toda.
    if (key === "perfil" && (value === "dono" || value === "equipe")) next.unidade = "dono";
    if (key === "perfil" && value !== "dono" && value !== "equipe" && current.unidade === "dono") next.unidade = availableUnits[0]?.id || "";
    return next;
  });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.nome.trim() || !form.email.trim() || !form.login.trim() || !form.unidade || (!editingId && !form.pass)) { setMessage("Preencha nome, e-mail, login, unidade e senha inicial."); return; }
    const emailNormalizado = form.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailNormalizado)) { setMessage("Informe um e-mail válido para permitir a recuperação da senha."); return; }
    if (isFranchisee && form.unidade !== userSession?.tenant) { setMessage("Você só pode criar acessos dentro da sua própria loja."); return; }
    if (isFranchisee && !["operador", "franqueado"].includes(form.perfil)) { setMessage("O franqueado pode liberar apenas acesso de operador ou outro responsável da própria loja."); return; }
    if (users.some((user) => user.login.toLowerCase() === form.login.trim().toLowerCase() && user.id !== editingId)) { setMessage("Este login já está cadastrado."); return; }
    if (users.some((user) => String(user.email || "").trim().toLowerCase() === emailNormalizado && user.id !== editingId)) { setMessage("Este e-mail já está vinculado a outro acesso."); return; }
    if (form.perfil === "dono" && !podeDarAcessoTotal) { setMessage("Só o Administrador Geral pode dar acesso total."); return; }
    const antigo = editingId ? users.find((u) => u.id === editingId) : undefined;
    if (antigo && antigo.login === userSession?.login && (antigo.perfil !== form.perfil || (antigo.perfilCustomId || "") !== (form.perfilCustomId || ""))) { setMessage("Você não pode mudar o seu próprio nível de acesso nem o seu perfil de páginas. Peça a outro Administrador Geral."); return; }
    if (antigo?.perfil === "dono" && form.perfil !== "dono" && users.filter((u) => u.perfil === "dono" && u.status !== "inativo" && u.id !== antigo.id).length === 0) { setMessage("Este é o único Administrador Geral: dê acesso total a outra pessoa antes de mudar o nível dele."); return; }
    setSaving(true); setMessage(null);
    try {
      const nextUser: UserAccount = {
        id: editingId || `user-${Date.now()}`,
        nome: form.nome.trim(), email: emailNormalizado, login: form.login.trim(),
        perfil: form.perfil, unidade: form.unidade, status: form.status, employeeId: form.employeeId || undefined,
        perfilCustomId: form.perfilCustomId || undefined, aprovador: form.aprovador === true ? true : undefined,
      };
      const next = editingId ? users.map((user) => user.id === editingId ? { ...user, ...nextUser } : user) : [...users, nextUser];
      await onSaveUsers(next, form.pass.trim() ? { userId: nextUser.id, password: form.pass } : undefined);
      setShowForm(false); setMessage(editingId ? "Acesso atualizado." : "Acesso criado com sucesso.");
    } catch (error) { console.error(error); setMessage("Não foi possível salvar o acesso."); }
    finally { setSaving(false); }
  };

  /** Excluir o acesso: nunca o próprio login nem o último Administrador Geral. */
  const podeExcluir = (user: UserAccount) => user.login !== userSession?.login && (user.perfil !== "dono" || users.filter((u) => u.perfil === "dono" && u.status !== "inativo" && u.id !== user.id).length > 0);
  const excluir = async (user: UserAccount) => {
    if (!podeExcluir(user)) { setMessage(user.login === userSession?.login ? "Você não pode excluir o seu próprio acesso." : "Não dá para excluir o último Administrador Geral."); return; }
    if (!window.confirm(`Excluir o acesso de ${user.nome} (${user.login})? A pessoa não consegue mais entrar no sistema.`)) return;
    try { await onSaveUsers(users.filter((u) => u.id !== user.id)); setMessage(`Acesso de ${user.nome} excluído.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível excluir o acesso."); }
  };

  const toggleStatus = async (user: UserAccount) => {
    if (user.perfil === "dono") return;
    const next: UserAccount[] = users.map((item) => item.id === user.id ? { ...item, status: (item.status === "ativo" ? "inativo" : "ativo") as UserAccount["status"] } : item);
    await onSaveUsers(next); setMessage(user.status === "ativo" ? "Acesso bloqueado." : "Acesso reativado.");
  };

  return <div className="space-y-6 animate-in fade-in duration-150">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div><div className="text-[10px] font-extrabold uppercase tracking-widest text-[#3c63da]">Segurança e equipes</div><h2 className="mt-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight text-[#152238]"><KeyRound className="h-6 w-6 text-[#3c63da]" />Acessos e logins ({visibleUsers.length})</h2><p className="mt-1 max-w-2xl text-xs text-[#69778c]">Crie credenciais por funcionário, vincule cada acesso à loja correta e mantenha um e-mail único e válido para recuperação de senha.</p></div>
      {canManage && <button type="button" onClick={openNew} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3c63da] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#2f52c0]"><Plus className="h-4 w-4" />Novo acesso</button>}
    </div>
    <div className="flex gap-1 border-b border-[#e5eaf1]">{([["logins", "Logins e senhas"], ["mapa", "Mapa de acessos e atividade"], ...(podeGerirPerfis ? [["perfis", "Perfis e páginas"]] : [])] as unknown as Array<readonly ["logins" | "mapa" | "perfis", string]>).map(([k, l]) => <button key={k} type="button" onClick={() => setAba(k)} className={`-mb-px border-b-2 px-4 py-2 text-xs font-bold ${aba === k ? "border-[#3c63da] text-[#3c63da]" : "border-transparent text-[#69778c] hover:text-[#152238]"}`}>{l}</button>)}</div>
    {aba === "logins" && <>
    {message && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">{message}</div>}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3"><InfoCard icon={<Building2 />} label="Unidades no seu alcance" value={String(availableUnits.length)} /><InfoCard icon={<UserCheck />} label="Acessos visíveis" value={String(visibleUsers.length)} /><InfoCard icon={<ShieldCheck />} label="Ativos" value={String(visibleUsers.filter((user) => user.status === "ativo").length)} /></div>
    <div className="overflow-hidden rounded-2xl border border-[#e5eaf1] bg-white shadow-xs"><div className="border-b border-[#e5eaf1] p-5"><h3 className="text-sm font-bold text-[#152238]">Credenciais cadastradas</h3><p className="mt-1 text-[11px] text-[#69778c]">Senhas nunca são exibidas depois do cadastro. Para alterar, edite o acesso e informe uma nova senha.</p></div><div className="flex flex-wrap items-center gap-2 border-b border-[#e5eaf1] bg-[#f8fafd] px-5 py-3" aria-label="Filtros de acessos"><input value={fBusca} onChange={(e) => setFBusca(e.target.value)} placeholder="Buscar nome, login ou e-mail" aria-label="Buscar acesso" className="min-w-[200px] flex-1 rounded-lg border border-[#dce4f0] bg-white px-3 py-2 text-xs" /><select value={fNivel} onChange={(e) => setFNivel(e.target.value)} aria-label="Filtrar por nível" className="rounded-lg border border-[#dce4f0] bg-white px-2 py-2 text-xs font-semibold"><option value="todos">Todos os níveis</option>{Object.entries(profileLabels).map(([k, l]) => <option key={k} value={k}>{l.split(" — ")[0]}</option>)}{perfisCustom.map((pc) => <option key={pc.id} value={`pc:${pc.id}`}>Perfil: {pc.nome}</option>)}</select><select value={fUnidade} onChange={(e) => setFUnidade(e.target.value)} aria-label="Filtrar por unidade ou marca" className="rounded-lg border border-[#dce4f0] bg-white px-2 py-2 text-xs font-semibold"><option value="todas">Todas as unidades e marcas</option><option value="dono">Rede consolidada</option>{businesses.map((b) => <option key={b.id} value={b.id}>Marca: {b.name}</option>)}{franchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select><select value={fStatus} onChange={(e) => setFStatus(e.target.value)} aria-label="Filtrar por situação" className="rounded-lg border border-[#dce4f0] bg-white px-2 py-2 text-xs font-semibold"><option value="todos">Ativos e bloqueados</option><option value="ativo">Só ativos</option><option value="inativo">Só bloqueados</option></select>{filtrosAtivos > 0 && <button type="button" onClick={() => { setFBusca(""); setFNivel("todos"); setFUnidade("todas"); setFStatus("todos"); setFAprovador("todos"); }} className="rounded-lg border border-[#dce4f0] bg-white px-3 py-2 text-xs font-bold text-[#315bc5]">Limpar filtros</button>}<span className="text-[11px] text-[#69778c]">{usuariosFiltrados.length} de {visibleUsers.length}</span></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead><tr className="border-b border-[#e5eaf1] bg-[#f8f9fc] text-[9px] uppercase tracking-wider text-[#69778c]"><th className="p-3">Pessoa / login</th><th className="p-3">Nível de uso</th><th className="p-3">Loja ou franquia</th><th className="p-3">Status</th><th className="p-3 text-right">Ações</th></tr></thead><tbody className="divide-y divide-[#e5eaf1]">{usuariosFiltrados.map((user) => <tr key={user.id} className="hover:bg-[#f8faff]"><td className="p-3"><b className="block text-[#152238]">{user.nome}</b><span className="font-mono text-[11px] text-[#3c63da]">{user.login}</span></td><td className="p-3"><span className="inline-flex rounded-full bg-[#edf2ff] px-2 py-1 text-[10px] font-bold text-[#315bc5]">{profileLabels[user.perfil] || user.perfil}</span></td><td className="p-3 text-[#526078]">{unitName(user.unidade)}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${user.status === "ativo" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{user.status === "ativo" ? "Ativo" : "Bloqueado"}</span></td><td className="p-3 text-right"><button type="button" onClick={() => openEdit(user)} className="mr-2 inline-flex items-center gap-1 rounded-lg border border-[#dbe3ee] bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#475569] hover:bg-[#f1f5f9]"><Pencil className="h-3 w-3" />Editar</button><button type="button" onClick={() => void toggleStatus(user)} disabled={user.perfil === "dono"} className="inline-flex items-center gap-1 rounded-lg border border-[#dbe3ee] bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#475569] hover:bg-[#f1f5f9] disabled:opacity-40"><LockKeyhole className="h-3 w-3" />{user.status === "ativo" ? "Bloquear" : "Ativar"}</button>{podeExcluir(user) && <button type="button" onClick={() => void excluir(user)} className="ml-2 inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-red-600 hover:bg-red-50" aria-label={`Excluir acesso de ${user.nome}`}><Trash2 className="h-3 w-3" />Excluir</button>}</td></tr>)}</tbody></table></div></div>
    </>}
    {aba === "perfis" && podeGerirPerfis && onSavePermissions && <PerfisPaginasPainel permissions={permissions} users={users} onSalvar={onSavePermissions} />}
    {aba === "mapa" && <AcessosPainel users={isFranchisee ? visibleUsers : users} lojaInicial={currentTenantId} lojasDoFiltro={(() => { const biz = currentBusinessId !== "all" ? currentBusinessId : businesses.some((b) => b.id === currentTenantId) ? currentTenantId : ""; if (franchises.some((f) => f.id === currentTenantId)) return [currentTenantId]; return biz ? franchises.filter((f) => f.businessId === biz).map((f) => f.id) : undefined; })()} franchises={franchises} businesses={businesses} permissions={permissions} podeVerTudo={["dono", "equipe", "admin"].includes(String(userSession?.profile || ""))} />}
    {showForm && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#152238]/45 p-4" role="dialog" aria-modal="true"><form onSubmit={save} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between border-b border-[#e5eaf1] pb-4"><div><h3 className="text-lg font-extrabold text-[#152238]">{editingId ? "Editar acesso" : "Criar acesso para funcionário"}</h3><p className="mt-1 text-xs text-[#69778c]">O acesso sempre fica preso a uma única loja ou franquia.</p></div><button type="button" onClick={() => setShowForm(false)} className="rounded-lg p-2 text-[#69778c] hover:bg-[#f3f6fb]"><X className="h-5 w-5" /></button></div><div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"><Field label="Nome completo" value={form.nome} onChange={(value) => update("nome", value)} required /><Field label="E-mail para recuperação de senha" type="email" value={form.email} onChange={(value) => update("email", value)} required /><Field label="Login" value={form.login} onChange={(value) => update("login", value)} required /><Field label={editingId ? "Nova senha (opcional)" : "Senha inicial"} type="password" value={form.pass} onChange={(value) => update("pass", value)} required={!editingId} /><label className="space-y-1 text-xs font-bold text-[#526078]">Loja / franquia<select value={form.unidade} onChange={(event) => update("unidade", event.target.value)} className="mt-1 w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2.5 text-sm font-medium text-[#152238]" required><option value="">Selecione uma unidade</option>{!isFranchisee && <option value="dono">Rede consolidada (todas as franquias)</option>}{!isFranchisee && businesses.map((b: any) => <option key={`marca-${b.id}`} value={b.id}>Franquia {b.name || b.brand} — todas as unidades</option>)}{availableUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.code})</option>)}</select></label><label className="space-y-1 text-xs font-bold text-[#526078]">Nível de autorização<select value={form.perfil} onChange={(event) => update("perfil", event.target.value)} className="mt-1 w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2.5 text-sm font-medium text-[#152238]">{niveis.map((profile) => <option key={profile} value={profile}>{profileLabels[profile]}</option>)}</select></label>{(perfisCustom.length > 0 || form.perfilCustomId) && !isFranchisee && <label className="space-y-1 text-xs font-bold text-[#526078] sm:col-span-2">Perfil personalizado (páginas que a pessoa vê)<select value={form.perfilCustomId || ""} onChange={(event) => { const pc = perfisCustom.find((x) => x.id === event.target.value); setForm((cur) => ({ ...cur, perfilCustomId: event.target.value, ...(pc ? { perfil: pc.base, aprovador: pc.aprovador, unidade: pc.base === "equipe" ? "dono" : (cur.unidade === "dono" ? (availableUnits[0]?.id || "") : cur.unidade) } : {}) })); }} className="mt-1 w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2.5 text-sm font-medium text-[#152238]"><option value="">Nenhum — vale só o nível de autorização</option>{perfisCustom.map((pc) => <option key={pc.id} value={pc.id}>{pc.nome}</option>)}</select></label>}<p className="text-[11px] text-[#69778c] sm:col-span-2">Aprovador e pagador são definidos no <b>perfil</b> (Perfis e páginas) e valem para todas as pessoas com aquele perfil.</p><label className="space-y-1 text-xs font-bold text-[#526078] sm:col-span-2">Vincular ao cadastro de funcionário<select value={form.employeeId || ""} onChange={(event) => { const employee = employees.find((item) => item.id === event.target.value); update("employeeId", event.target.value); if (employee) { update("nome", employee.nome); update("email", employee.email); update("unidade", employee.unidade); } }} className="mt-1 w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2.5 text-sm font-medium text-[#152238]"><option value="">Acesso externo ou selecionar depois</option>{employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.nome} — {unitName(employee.unidade)}</option>)}</select></label><label className="flex items-center gap-2 text-xs font-bold text-[#526078] sm:col-span-2"><input type="checkbox" checked={form.status === "ativo"} onChange={(event) => update("status", event.target.checked ? "ativo" : "inativo")} />Acesso ativo</label></div><div className="mt-6 flex flex-col-reverse gap-2 border-t border-[#e5eaf1] pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={() => setShowForm(false)} className="rounded-xl border border-[#dce4f0] px-4 py-2.5 text-xs font-bold text-[#526078]">Cancelar</button><button type="submit" disabled={saving} className="rounded-xl bg-[#3c63da] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60">{saving ? "Salvando..." : "Salvar acesso"}</button></div></form></div>}
  </div>;
};

function InfoCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) { return <div className="rounded-2xl border border-[#e5eaf1] bg-white p-4 shadow-xs"><div className="flex items-center gap-2 text-[#3c63da]">{React.cloneElement(icon as React.ReactElement<any>, { className: "h-4 w-4" })}<span className="text-[10px] font-bold uppercase tracking-wide text-[#69778c]">{label}</span></div><div className="mt-2 text-2xl font-extrabold text-[#152238]">{value}</div></div>; }
function Field({ label, value, onChange, type = "text", required = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean }) { return <label className="space-y-1 text-xs font-bold text-[#526078]">{label}<input type={type} value={value} required={required} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-[#dce4f0] bg-white px-3 py-2.5 text-sm font-medium text-[#152238] outline-none focus:border-[#3c63da]" /></label>; }
