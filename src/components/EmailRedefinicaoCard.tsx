import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { CheckCircle2, Mail, Trash2 } from "lucide-react";

interface Resumo { configurado: boolean; origem: "vercel" | "sistema" | null; tipo: "smtp" | "resend" | null; usuario: string | null; remetente: string | null; atualizadoEm: string | null; ultimoTeste: { em: string; para: string } | null }
const campo = "w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs font-medium text-[#152238] focus:border-[#3c63da] focus:outline-none";

/**
 * Configura o e-mail que envia o link de "Esqueci minha senha". Gmail (senha de app) ou Resend.
 * O sistema manda um e-mail de teste antes de salvar; a senha fica cifrada e nunca volta para a tela.
 */
export const EmailRedefinicaoCard: React.FC = () => {
  const [r, setR] = useState<Resumo | null>(null);
  const [tipo, setTipo] = useState<"smtp" | "resend">("smtp");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [chave, setChave] = useState("");
  const [remetenteEmail, setRemetenteEmail] = useState("");
  const [avancado, setAvancado] = useState(false);
  const [host, setHost] = useState("");
  const [porta, setPorta] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [editando, setEditando] = useState(false);

  const carregar = () => fetch("/api/email/config").then((x) => (x.ok ? x.json() : null)).then((d) => d && setR(d)).catch(() => undefined);
  useEffect(() => { void carregar(); }, []);

  const salvar = async () => {
    setSalvando(true);
    try {
      const corpo = tipo === "resend" ? { tipo, chave, remetenteEmail } : { tipo, usuario, senha, ...(avancado ? { host, porta: Number(porta) || undefined } : {}) };
      const x = await fetch("/api/email/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await x.json().catch(() => ({}));
      if (!x.ok) { toast.error(d.error || "Não foi possível salvar."); return; }
      toast.success(`Funcionou! Enviamos um e-mail de teste para ${d.testeEnviadoPara}.`);
      setR(d); setSenha(""); setChave(""); setEditando(false);
    } catch { toast.error("Sem conexão. Nada foi salvo."); }
    finally { setSalvando(false); }
  };
  const remover = async () => {
    if (!window.confirm("Parar de enviar e-mails de redefinição de senha? (Dá para configurar de novo depois.)")) return;
    const x = await fetch("/api/email/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remover: true }) });
    const d = await x.json().catch(() => ({}));
    if (x.ok) { setR(d); toast.success("E-mail de envio removido."); } else toast.error(d.error || "Não foi possível remover.");
  };

  const ativo = r?.configurado && !editando;
  return (
    <div className="rounded-2xl border border-[#dbe4f0] bg-white p-5 shadow-xs">
      <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eaf0ff] text-[#3c63da]"><Mail className="h-4 w-4" /></span>
        E-mail para redefinir senha
      </h4>
      <p className="mt-1 text-xs text-[#69778c]">Quando alguém clica em <b>Esqueci minha senha</b>, o sistema manda para o e-mail cadastrado da pessoa um link para criar uma senha nova (vale 30 minutos e só uma vez).</p>

      {ativo && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-4 w-4" />
            Ativo — enviando por {r?.tipo === "smtp" ? r.usuario : "Resend"}{r?.origem === "vercel" ? " (configurado na Vercel)" : ""}
            {r?.ultimoTeste ? ` · teste enviado para ${r.ultimoTeste.para} em ${new Date(r.ultimoTeste.em).toLocaleString("pt-BR")}` : ""}
          </span>
          {r?.origem === "sistema" && <span className="flex gap-2">
            <button type="button" onClick={() => setEditando(true)} className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-bold text-emerald-800">Trocar</button>
            <button type="button" onClick={() => void remover()} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-bold text-red-700"><Trash2 className="h-3.5 w-3.5" />Remover</button>
          </span>}
        </div>
      )}

      {!ativo && r?.origem !== "vercel" && (
        <div className="mt-3 space-y-3">
          <div className="flex gap-2 text-[11px] font-bold">
            <button type="button" onClick={() => setTipo("smtp")} className={`rounded-lg px-3 py-1.5 ${tipo === "smtp" ? "bg-[#3c63da] text-white" : "border border-[#cbd5e1] text-[#152238]"}`}>Gmail / Outlook (mais simples)</button>
            <button type="button" onClick={() => setTipo("resend")} className={`rounded-lg px-3 py-1.5 ${tipo === "resend" ? "bg-[#3c63da] text-white" : "border border-[#cbd5e1] text-[#152238]"}`}>Resend (domínio próprio)</button>
          </div>
          {tipo === "smtp" ? (
            <>
              <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-[#526078]">
                <li>Na conta Google que vai enviar, ligue a <b>Verificação em duas etapas</b>.</li>
                <li>Abra <a className="font-bold text-[#3c63da] underline" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">myaccount.google.com/apppasswords</a>, crie uma senha de app (nome: Teste de Gestão de Franquias) e copie as 16 letras.</li>
                <li>Cole abaixo e clique em <b>Testar e salvar</b>: o sistema manda um e-mail de teste para você.</li>
              </ol>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-[11px] font-bold text-[#526078]">E-mail que envia<input type="email" value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="seuemail@gmail.com" className={`${campo} mt-1`} autoComplete="off" /></label>
                <label className="text-[11px] font-bold text-[#526078]">Senha de app (16 letras)<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="xxxx xxxx xxxx xxxx" className={`${campo} mt-1`} autoComplete="new-password" /></label>
              </div>
              <button type="button" onClick={() => setAvancado(!avancado)} className="text-[11px] font-bold text-[#3c63da] underline">{avancado ? "Esconder" : "Outro provedor de e-mail (servidor SMTP)"}</button>
              {avancado && <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-[11px] font-bold text-[#526078]">Servidor SMTP<input value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.seudominio.com.br" className={`${campo} mt-1`} /></label>
                <label className="text-[11px] font-bold text-[#526078]">Porta<input value={porta} onChange={(e) => setPorta(e.target.value.replace(/\D/g, ""))} placeholder="465" className={`${campo} mt-1`} /></label>
              </div>}
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-[11px] font-bold text-[#526078]">Chave do Resend<input type="password" value={chave} onChange={(e) => setChave(e.target.value)} placeholder="re_..." className={`${campo} mt-1`} autoComplete="new-password" /></label>
              <label className="text-[11px] font-bold text-[#526078]">Remetente (domínio verificado no Resend)<input type="email" value={remetenteEmail} onChange={(e) => setRemetenteEmail(e.target.value)} placeholder="nao-responda@suaempresa.com.br" className={`${campo} mt-1`} /></label>
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={salvando} onClick={() => void salvar()} className="rounded-lg bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-60">{salvando ? "Enviando teste…" : "Testar e salvar"}</button>
            {editando && <button type="button" onClick={() => setEditando(false)} className="rounded-lg border border-[#cbd5e1] px-3 text-xs font-bold text-[#526078]">Cancelar</button>}
          </div>
          <p className="text-[10px] text-[#69778c]">A senha fica guardada cifrada e nunca volta para a tela. Cada pessoa precisa ter o e-mail cadastrado em Acessos e Logins para receber o link.</p>
        </div>
      )}
    </div>
  );
};
