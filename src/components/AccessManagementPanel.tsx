import React, { useMemo, useState } from "react";
import { CheckCircle2, KeyRound, LockKeyhole, Pencil, Plus, ShieldCheck, UserRound, X } from "lucide-react";
import { Business, FranchiseUnit, UserAccount } from "../types";

interface AccessManagementPanelProps {
  users: UserAccount[];
  businesses: Business[];
  franchises: FranchiseUnit[];
  onSaveUsers: (users: UserAccount[], credential?: { userId: string; password: string }) => Promise<void>;
  /** Quem está logado tem acesso total? Só ele pode dar acesso total (Administrador Geral) a outra pessoa. */
  podeDarAcessoTotal?: boolean;
}

const roleInfo: Record<string, { label: string; description: string; tone: string }> = {
  dono: { label: "Administrador Geral", description: "Acesso total: todas as marcas e unidades, royalties, preferências do sistema e limpeza de dados.", tone: "bg-blue-50 text-blue-700 border-blue-200" },
  equipe: { label: "Equipe matriz", description: "Toda a rede: cadastros, lançamentos, DRE e acessos. Não altera royalties nem apaga dados.", tone: "bg-blue-50 text-blue-700 border-blue-200" },
  admin: { label: "Administrador de Marca", description: "Só a marca vinculada: unidades, lançamentos, DRE e acessos da marca. Não altera royalties.", tone: "bg-blue-50 text-blue-700 border-blue-200" },
  franqueado: { label: "Franqueado", description: "Só a própria loja: lançamentos, contas, notas, VT, DRE e acessos de operador da loja.", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  operador: { label: "Operador local", description: "Só a própria loja: lança e consulta. Não exclui lançamentos nem cria acessos.", tone: "bg-amber-50 text-amber-700 border-amber-200" },
};

export const AccessManagementPanel: React.FC<AccessManagementPanelProps> = ({ users, businesses, franchises, onSaveUsers, podeDarAcessoTotal = false }) => {
  const [isAdding, setIsAdding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ nome: "", email: "", login: "", pass: "", perfil: "franqueado", unidade: franchises[0]?.id || "", status: "ativo" as UserAccount["status"] });
  const [editandoId, setEditandoId] = useState<string | null>(null);

  const activeUsers = useMemo(() => users.filter((user) => user.status === "ativo"), [users]);
  const unitName = (id: string) => franchises.find((item) => item.id === id)?.name || businesses.find((item) => item.id === id)?.brand || "Toda a rede";

  const resetForm = () => { setForm({ nome: "", email: "", login: "", pass: "", perfil: "franqueado", unidade: franchises[0]?.id || "", status: "ativo" }); setEditandoId(null); };
  const abrirEdicao = (user: UserAccount) => {
    setEditandoId(user.id);
    setForm({ nome: user.nome || "", email: user.email || "", login: user.login || "", pass: "", perfil: user.perfil || "franqueado", unidade: user.unidade || "", status: user.status || "ativo" });
    setIsAdding(true); setMessage("");
    setTimeout(() => { try { document.getElementById("form-acesso-config")?.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {} }, 50);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.nome.trim() || !form.login.trim() || (!editandoId && !form.pass.trim())) {
      setMessage(editandoId ? "Preencha nome e login." : "Preencha nome, login e senha inicial.");
      return;
    }
    if (form.perfil === "dono" && !podeDarAcessoTotal) { setMessage("Só o Administrador Geral pode dar acesso total."); return; }
    if (form.perfil !== "dono" && form.perfil !== "equipe" && !form.unidade) { setMessage("Escolha a unidade ou franquia do acesso."); return; }
    if (editandoId) {
      const antigo = users.find((u) => u.id === editandoId);
      if (users.some((user) => user.id !== editandoId && user.login.toLowerCase() === form.login.trim().toLowerCase())) { setMessage("Já existe um login com esse nome. Escolha outro login."); return; }
      if (antigo?.perfil === "dono" && form.perfil !== "dono" && users.filter((u) => u.perfil === "dono" && u.status !== "inativo" && u.id !== antigo.id).length === 0) { setMessage("Este é o único Administrador Geral: dê acesso total a outra pessoa antes de mudar o nível dele."); return; }
      setIsSaving(true);
      try {
        const atualizado: UserAccount = { ...(antigo as UserAccount), nome: form.nome.trim(), email: form.email.trim(), login: form.login.trim(), perfil: form.perfil, unidade: form.perfil === "dono" || form.perfil === "equipe" ? "dono" : form.unidade, status: form.status };
        await onSaveUsers(users.map((u) => (u.id === editandoId ? atualizado : u)), form.pass.trim() ? { userId: editandoId, password: form.pass } : undefined);
        setMessage(`Acesso de ${atualizado.nome} atualizado.${form.pass.trim() ? " Nova senha salva." : ""}`);
        resetForm(); setIsAdding(false);
      } catch (error: any) {
        setMessage(error?.message || "Não foi possível salvar o acesso.");
      } finally { setIsSaving(false); }
      return;
    }
    if (users.some((user) => user.login.toLowerCase() === form.login.trim().toLowerCase())) {
      setMessage("Já existe um login com esse nome. Escolha outro login.");
      return;
    }
    setIsSaving(true);
    try {
      const newUser: UserAccount = {
        id: `u_${Date.now()}`,
        nome: form.nome.trim(),
        email: form.email.trim(),
        login: form.login.trim(),
        perfil: form.perfil,
        unidade: form.perfil === "dono" || form.perfil === "equipe" ? "dono" : form.unidade,
        status: "ativo",
        last: "Nunca acessou",
      };
      await onSaveUsers([...users, newUser], { userId: newUser.id, password: form.pass });
      setMessage(`Acesso de ${newUser.nome} criado. Entregue o login e a senha inicial com segurança.`);
      resetForm();
      setIsAdding(false);
    } catch (error: any) {
      setMessage(error?.message || "Não foi possível salvar o novo acesso.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (user: UserAccount) => {
    if (user.perfil === "dono") return;
    setIsSaving(true);
    try {
      await onSaveUsers(users.map((item) => item.id === user.id ? { ...item, status: item.status === "ativo" ? "inativo" : "ativo" } : item));
      setMessage(`Acesso de ${user.nome} atualizado.`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#e5eaf1] bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-col gap-3 border-b border-[#e5eaf1] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><KeyRound className="h-4 w-4 text-[#3c63da]" /> Criar acessos e definir autorização</h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#69778c]">Cada login recebe um nível de autorização e um escopo de unidade. O usuário só verá e poderá alterar o que o perfil permitir.</p>
        </div>
        <button onClick={() => { if (isAdding) resetForm(); setIsAdding((value) => !value); setMessage(""); }} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#3c63da] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#2f52c0]">
          {isAdding ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {isAdding ? "Fechar cadastro" : "Criar novo acesso"}
        </button>
      </div>

      {message && <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{message}</div>}

      {isAdding && (
        <form id="form-acesso-config" onSubmit={handleCreate} className="grid grid-cols-1 gap-3 rounded-xl border border-[#cbdaf8] bg-[#f7f9ff] p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nome completo" value={form.nome} onChange={(value) => setForm({ ...form, nome: value })} placeholder="Ex.: Ana Souza" />
          <Field label="E-mail" type="email" value={form.email} onChange={(value) => setForm({ ...form, email: value })} placeholder="nome@empresa.com" />
          <Field label="Login" value={form.login} onChange={(value) => setForm({ ...form, login: value })} placeholder="ana.souza" />
          {editandoId && <div className="sm:col-span-2 lg:col-span-3 text-[11px] font-extrabold text-[#3c63da]">Editando o acesso de {users.find((u) => u.id === editandoId)?.nome}</div>}
          <Field label={editandoId ? "Nova senha (deixe em branco para manter)" : "Senha inicial"} type="password" value={form.pass} onChange={(value) => setForm({ ...form, pass: value })} placeholder={editandoId ? "Só se quiser trocar" : "Crie uma senha provisória"} />
          <label className="text-[11px] font-extrabold text-[#475569]">Nível de autorização<select value={form.perfil} onChange={(event) => setForm({ ...form, perfil: event.target.value })} className="mt-1 w-full rounded-lg border border-[#dbe3ee] bg-white px-3 py-2.5 text-xs font-semibold text-[#152238] outline-none focus:border-[#3c63da]">{podeDarAcessoTotal && <option value="dono">Administrador Geral — acesso total</option>}<option value="equipe">Equipe matriz</option><option value="admin">Administrador de Marca</option><option value="franqueado">Franqueado</option><option value="operador">Operador local</option></select></label>
          <label className="text-[11px] font-extrabold text-[#475569]">Unidade / escopo<select disabled={form.perfil === "dono" || form.perfil === "equipe"} value={form.unidade} onChange={(event) => setForm({ ...form, unidade: event.target.value })} className="mt-1 w-full rounded-lg border border-[#dbe3ee] bg-white px-3 py-2.5 text-xs font-semibold text-[#152238] outline-none disabled:bg-slate-100 focus:border-[#3c63da]"><option value="">Selecione a unidade</option>{businesses.map((business) => <option key={business.id} value={business.id}>Matriz — {business.brand}</option>)}{franchises.map((franchise) => <option key={franchise.id} value={franchise.id}>{franchise.name}</option>)}</select></label>
          <div className="flex items-end sm:col-span-2 lg:col-span-3"><button type="submit" disabled={isSaving} className="inline-flex items-center gap-2 rounded-xl bg-[#152238] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#25395a] disabled:opacity-60"><ShieldCheck className="h-4 w-4" />{isSaving ? "Salvando..." : editandoId ? "Salvar alterações" : "Salvar acesso"}</button>{editandoId && <label className="ml-4 inline-flex items-center gap-2 text-[11px] font-bold text-[#475569]"><input type="checkbox" checked={form.status === "ativo"} onChange={(e) => setForm({ ...form, status: e.target.checked ? "ativo" : "inativo" })} />Acesso ativo</label>}</div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">{Object.entries(roleInfo).map(([role, info]) => <div key={role} className={`rounded-xl border p-3 ${info.tone}`}><div className="text-[11px] font-extrabold">{info.label}</div><p className="mt-1 text-[10px] leading-relaxed opacity-80">{info.description}</p></div>)}</div>

      <div className="overflow-x-auto rounded-xl border border-[#e5eaf1]"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-[#f8faff] text-[10px] uppercase tracking-wider text-[#69778c]"><tr><th className="p-3">Usuário</th><th className="p-3">Login</th><th className="p-3">Nível</th><th className="p-3">Escopo</th><th className="p-3">Status</th><th className="p-3 text-right">Ação</th></tr></thead><tbody className="divide-y divide-[#e5eaf1]">{activeUsers.concat(users.filter((user) => user.status !== "ativo")).map((user) => { const info = roleInfo[user.perfil] || roleInfo.operador; return <tr key={user.id} className="hover:bg-[#f8faff]"><td className="p-3"><div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#edf2ff] text-[#3c63da]"><UserRound className="h-3.5 w-3.5" /></span><div><b className="block text-[#152238]">{user.nome}</b><span className="text-[10px] text-[#69778c]">{user.email || "E-mail não informado"}</span></div></div></td><td className="p-3 font-mono font-bold text-[#3c63da]">{user.login}</td><td className="p-3"><span className={`rounded-full border px-2 py-1 text-[10px] font-extrabold ${info.tone}`}>{info.label}</span></td><td className="p-3 text-[#69778c]">{unitName(user.unidade)}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-[10px] font-extrabold ${user.status === "ativo" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{user.status === "ativo" ? "Ativo" : "Inativo"}</span></td><td className="p-3 text-right"><div className="inline-flex gap-1.5"><button type="button" disabled={isSaving || (user.perfil === "dono" && !podeDarAcessoTotal)} onClick={() => abrirEdicao(user)} aria-label={`Editar acesso de ${user.nome}`} className="inline-flex items-center gap-1 rounded-lg border border-[#dbe3ee] bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#3c63da] hover:bg-[#f1f5f9] disabled:cursor-not-allowed disabled:opacity-50"><Pencil className="h-3 w-3" />Editar</button><button disabled={user.perfil === "dono" || isSaving} onClick={() => void handleToggleStatus(user)} className="inline-flex items-center gap-1 rounded-lg border border-[#dbe3ee] bg-white px-2.5 py-1.5 text-[10px] font-bold text-[#475569] hover:bg-[#f1f5f9] disabled:cursor-not-allowed disabled:opacity-50"><LockKeyhole className="h-3 w-3" />{user.status === "ativo" ? "Bloquear" : "Reativar"}</button></div></td></tr>; })}</tbody></table></div>
    </div>
  );
};

const Field: React.FC<{ label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: string }> = ({ label, value, onChange, placeholder, type = "text" }) => <label className="text-[11px] font-extrabold text-[#475569]">{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-1 w-full rounded-lg border border-[#dbe3ee] bg-white px-3 py-2.5 text-xs font-semibold text-[#152238] outline-none placeholder:text-[#94a3b8] focus:border-[#3c63da]" /></label>;

export default AccessManagementPanel;
