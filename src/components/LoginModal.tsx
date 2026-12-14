import React, { useState } from "react";
import { UserSession } from "../types";
import { CHAVE_ESPERA_LOGIN, guardarEsperaLogin, lerEsperaLogin, segundosEsperaLogin } from "../utils/loginEspera";
import { captchaConfigAPI, loginAPI, pedirNovaSenhaAPI, redefinirSenhaAPI, verifyMfaAPI } from "../api";
import { ArrowLeft, ArrowRight, BadgeCheck, Copy, KeyRound, Mail, ShieldCheck, User, X } from "lucide-react";

interface LoginModalProps {
  isOpen: boolean;
  onSuccess: (session: UserSession) => void;
  onClose?: () => void;
}

type MfaState = { mode: "setup" | "login"; token: string; secret?: string; otpauth?: string; user: any } | null;

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onSuccess, onClose }) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [esperaAte, setEsperaAte] = useState(lerEsperaLogin);
  const [agora, setAgora] = useState(Date.now);
  const segundosRestantes = Math.max(0, Math.ceil((esperaAte - agora) / 1000));

  React.useEffect(() => {
    if (!isOpen) return;
    const sincronizar = () => { setAgora(Date.now()); setEsperaAte(lerEsperaLogin()); };
    const aoMudar = (evento: StorageEvent) => { if (evento.key === CHAVE_ESPERA_LOGIN || evento.key === null) sincronizar(); };
    sincronizar();
    window.addEventListener("storage", aoMudar);
    return () => window.removeEventListener("storage", aoMudar);
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen || !segundosRestantes) return;
    const timer = window.setTimeout(() => setAgora(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [isOpen, segundosRestantes, agora]);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaState, setMfaState] = useState<MfaState>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  // Link do e-mail: /?redefinir=<código>&u=<usuário>
  const [linkRedefinir] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const token = q.get("redefinir"); const u = q.get("u");
      return token && u ? { token, u } : null;
    } catch { return null; }
  });
  const [tela, setTela] = useState<"login" | "esqueci" | "redefinir">(() => (linkRedefinir ? "redefinir" : "login"));
  const [identEsqueci, setIdentEsqueci] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmaSenha, setConfirmaSenha] = useState("");
  // reCAPTCHA: só aparece quando a chave está configurada na Vercel.
  const [captchaKey, setCaptchaKey] = useState<string | null>(null);
  const captchaWidget = React.useRef<number | null>(null);
  const captchaDiv = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => { if (isOpen) void captchaConfigAPI().then(setCaptchaKey); }, [isOpen]);
  React.useEffect(() => {
    if (!captchaKey || tela !== "login") return;
    const w = window as any;
    const desenhar = () => { if (captchaDiv.current && w.grecaptcha?.render && captchaWidget.current == null) captchaWidget.current = w.grecaptcha.render(captchaDiv.current, { sitekey: captchaKey }); };
    if (w.grecaptcha?.render) { desenhar(); return; }
    w.__aoCarregarCaptcha = desenhar;
    if (!document.getElementById("script-recaptcha")) {
      const sc = document.createElement("script");
      sc.id = "script-recaptcha"; sc.async = true; sc.defer = true;
      sc.src = "https://www.google.com/recaptcha/api.js?onload=__aoCarregarCaptcha&render=explicit&hl=pt-BR";
      document.head.appendChild(sc);
    }
  }, [captchaKey, tela]);

  if (!isOpen) return null;

  const finishLogin = (data: any) => {
    const user = data.user;
    onSuccess({
      login: user.login,
      name: user.nome,
      tenant: user.unidade,
      profile: user.perfil,
      expiresAt: data.expiresAt,
      token: data.token,
    });
    onClose?.();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading || Math.max(esperaAte, lerEsperaLogin()) > Date.now()) return;
    const login = username.trim();
    if (!login || !password) { setErrorMsg("Por favor, preencha o login e a senha."); return; }
    setIsLoading(true); setErrorMsg(""); setInfoMsg("");
    try {
      const w = window as any;
      const captchaToken = captchaKey && captchaWidget.current != null ? w.grecaptcha?.getResponse(captchaWidget.current) : undefined;
      if (captchaKey && !captchaToken) { setErrorMsg("Marque a caixa \"Não sou um robô\" antes de entrar."); setIsLoading(false); return; }
      const data = await loginAPI(login, password, captchaToken);
      setPassword("");
      if (data.mfaSetupRequired) {
        setMfaState({ mode: "setup", token: data.setupToken, secret: data.secret, otpauth: data.otpauth, user: data.user });
        setInfoMsg("Ative o segundo fator no aplicativo autenticador e informe o código de 6 dígitos.");
      } else if (data.mfaRequired) {
        setMfaState({ mode: "login", token: data.challengeToken, user: data.user });
        setInfoMsg("Informe o código de 6 dígitos do seu aplicativo autenticador.");
      } else {
        finishLogin(data);
      }
    } catch (error: any) {
      const segundos = segundosEsperaLogin(error?.status, error?.retryAfter);
      if (segundos) {
        const inicio = Date.now();
        setAgora(inicio);
        setEsperaAte(guardarEsperaLogin(inicio + segundos * 1000));
        setPassword("");
      }
      setErrorMsg(error?.message || "Erro de autenticação. Verifique seu login e senha.");
      try { if (captchaWidget.current != null) (window as any).grecaptcha?.reset(captchaWidget.current); } catch { /* sem captcha */ }
    } finally { setIsLoading(false); }
  };

  const limparLinkDaBarra = () => {
    try { const url = new URL(window.location.href); url.searchParams.delete("redefinir"); url.searchParams.delete("u"); window.history.replaceState(null, "", url.pathname + url.search + url.hash); } catch {}
  };

  const handleEsqueci = async (event: React.FormEvent) => {
    event.preventDefault();
    const ident = identEsqueci.trim();
    if (!ident) { setErrorMsg("Informe seu login ou e-mail."); return; }
    setIsLoading(true); setErrorMsg(""); setInfoMsg("");
    try {
      const data = await pedirNovaSenhaAPI(ident);
      setInfoMsg(data.message || "Se o cadastro existir, enviamos um link para o seu e-mail.");
    } catch (error: any) { setErrorMsg(error?.message || "Não foi possível pedir a nova senha."); }
    finally { setIsLoading(false); }
  };

  const handleRedefinir = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!linkRedefinir) return;
    if (novaSenha !== confirmaSenha) { setErrorMsg("As duas senhas não são iguais."); return; }
    setIsLoading(true); setErrorMsg(""); setInfoMsg("");
    try {
      const data = await redefinirSenhaAPI(linkRedefinir.u, linkRedefinir.token, novaSenha);
      limparLinkDaBarra();
      setNovaSenha(""); setConfirmaSenha("");
      if (data.login) setUsername(data.login);
      setTela("login");
      setInfoMsg(data.message || "Senha alterada. Entre com a nova senha.");
    } catch (error: any) { setErrorMsg(error?.message || "Não foi possível alterar a senha."); }
    finally { setIsLoading(false); }
  };

  const voltarAoLogin = () => { limparLinkDaBarra(); setTela("login"); setErrorMsg(""); setInfoMsg(""); };

  const handleMfaSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!mfaState || !/^\d{6}$/.test(mfaCode)) { setErrorMsg("Informe um código MFA de 6 dígitos."); return; }
    setIsLoading(true); setErrorMsg("");
    try {
      const data = await verifyMfaAPI(mfaState.mode === "setup"
        ? { setupToken: mfaState.token, secret: mfaState.secret, code: mfaCode }
        : { challengeToken: mfaState.token, code: mfaCode });
      setMfaState(null); setMfaCode(""); setInfoMsg(""); finishLogin(data);
    } catch (error: any) { setErrorMsg(error?.message || "Código MFA inválido."); }
    finally { setIsLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#030b1e] px-4 pb-10 pt-[6vh] sm:items-center sm:p-6 lg:justify-end lg:pr-[8vw]" role="dialog" aria-modal="true" aria-labelledby="login-title">
      {/* Somente a imagem de fundo, sem textos */}
      <div className="login-futuro pointer-events-none fixed inset-0" aria-hidden="true" />
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/20 sm:my-auto bg-white/95 shadow-[0_24px_70px_rgba(0,10,40,0.55)] backdrop-blur">
        <div className="relative p-6 sm:p-8">
          {onClose && <button type="button" onClick={onClose} className="absolute right-4 top-4 rounded-lg p-1.5 text-[#69778c] transition hover:bg-[#f4f7fb] hover:text-[#152238]" aria-label="Fechar login"><X className="h-5 w-5" /></button>}
          <div className="mb-6 text-center">
            <h1 id="login-title" className="text-2xl font-extrabold tracking-tight text-[#152238]">Teste de Gestão de Franquias</h1>

          </div>

          {errorMsg && <div className="mb-4 rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3 text-xs font-semibold text-[#991b1b]" role="alert">{errorMsg}</div>}
          {infoMsg && <div className="mb-4 rounded-xl border border-[#cfe0ff] bg-[#f1f6ff] p-3 text-xs font-semibold text-[#315bc5]" role="status">{infoMsg}</div>}

          {tela === "esqueci" ? (
            <form onSubmit={handleEsqueci} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><Mail className="h-4 w-4 text-[#3c63da]" />Esqueci minha senha</div>
              <p className="text-xs leading-5 text-[#526078]">Informe seu login ou e-mail. Vamos mandar um link para o e-mail cadastrado no seu acesso para você criar uma nova senha.</p>
              <div><label htmlFor="input-esqueci" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Login ou e-mail</label><div className="relative"><User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69778c]" /><input id="input-esqueci" type="text" value={identEsqueci} onChange={(event) => setIdentEsqueci(event.target.value)} placeholder="login ou e-mail" className="w-full rounded-xl border border-[#e5eaf1] bg-[#fbfcff] py-2.5 pl-9 pr-3 text-sm font-medium text-[#152238] outline-none transition focus:border-[#3c63da] focus:bg-white focus:ring-4 focus:ring-[#3c63da]/15" autoComplete="username" autoFocus /></div></div>
              <button id="btn-enviar-link" type="submit" disabled={isLoading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3c63da] py-3 text-sm font-bold text-white shadow-md shadow-[#3c63da]/20 transition hover:bg-[#2f52c0] focus:outline-none focus:ring-4 focus:ring-[#3c63da]/30 disabled:cursor-not-allowed disabled:opacity-60">{isLoading ? "Enviando..." : <><Mail className="h-4 w-4" /><span>Enviar link por e-mail</span></>}</button>
              <button type="button" onClick={voltarAoLogin} className="flex w-full items-center justify-center gap-1 text-xs font-bold text-[#69778c] hover:text-[#152238]"><ArrowLeft className="h-3 w-3" />Voltar ao login</button>
            </form>
          ) : tela === "redefinir" ? (
            <form onSubmit={handleRedefinir} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><KeyRound className="h-4 w-4 text-[#3c63da]" />Criar nova senha</div>
              <p className="text-xs leading-5 text-[#526078]">Use pelo menos 8 caracteres, com letras e números.</p>
              <div><label htmlFor="input-nova-senha" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Nova senha</label><div className="relative"><BadgeCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69778c]" /><input id="input-nova-senha" type="password" value={novaSenha} onChange={(event) => setNovaSenha(event.target.value)} className="w-full rounded-xl border border-[#e5eaf1] bg-[#fbfcff] py-2.5 pl-9 pr-3 text-sm font-medium text-[#152238] outline-none transition focus:border-[#3c63da] focus:bg-white focus:ring-4 focus:ring-[#3c63da]/15" autoComplete="new-password" autoFocus /></div></div>
              <div><label htmlFor="input-confirma-senha" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Repita a nova senha</label><div className="relative"><BadgeCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69778c]" /><input id="input-confirma-senha" type="password" value={confirmaSenha} onChange={(event) => setConfirmaSenha(event.target.value)} className="w-full rounded-xl border border-[#e5eaf1] bg-[#fbfcff] py-2.5 pl-9 pr-3 text-sm font-medium text-[#152238] outline-none transition focus:border-[#3c63da] focus:bg-white focus:ring-4 focus:ring-[#3c63da]/15" autoComplete="new-password" /></div></div>
              <button id="btn-salvar-nova-senha" type="submit" disabled={isLoading || !novaSenha || !confirmaSenha} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3c63da] py-3 text-sm font-bold text-white shadow-md shadow-[#3c63da]/20 transition hover:bg-[#2f52c0] focus:outline-none focus:ring-4 focus:ring-[#3c63da]/30 disabled:cursor-not-allowed disabled:opacity-60">{isLoading ? "Salvando..." : <><KeyRound className="h-4 w-4" /><span>Salvar nova senha</span></>}</button>
              <button type="button" onClick={voltarAoLogin} className="flex w-full items-center justify-center gap-1 text-xs font-bold text-[#69778c] hover:text-[#152238]"><ArrowLeft className="h-3 w-3" />Voltar ao login</button>
            </form>
          ) : !mfaState ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div><label htmlFor="input-login-username" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Login ou e-mail</label><div className="relative"><User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69778c]" /><input id="input-login-username" type="text" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="login ou e-mail" className="w-full rounded-xl border border-[#e5eaf1] bg-[#fbfcff] py-2.5 pl-9 pr-3 text-sm font-medium text-[#152238] outline-none transition focus:border-[#3c63da] focus:bg-white focus:ring-4 focus:ring-[#3c63da]/15" autoComplete="username" autoFocus /></div></div>
              <div><label htmlFor="input-login-password" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Senha de acesso</label><div className="relative"><BadgeCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69778c]" /><input id="input-login-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" className="w-full rounded-xl border border-[#e5eaf1] bg-[#fbfcff] py-2.5 pl-9 pr-3 text-sm font-medium text-[#152238] outline-none transition focus:border-[#3c63da] focus:bg-white focus:ring-4 focus:ring-[#3c63da]/15" autoComplete="current-password" /></div></div>
              {captchaKey && <div ref={captchaDiv} className="flex justify-center" aria-label="Verificação reCAPTCHA" />}
              {segundosRestantes > 0 && <p role="status" className="text-xs font-semibold text-[#526078]">Aguarde {Math.floor(segundosRestantes / 60)}:{String(segundosRestantes % 60).padStart(2, "0")} para tentar de novo.</p>}
              <button id="btn-submit-login" type="submit" disabled={isLoading || segundosRestantes > 0} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3c63da] py-3 text-sm font-bold text-white shadow-md shadow-[#3c63da]/20 transition hover:bg-[#2f52c0] focus:outline-none focus:ring-4 focus:ring-[#3c63da]/30 disabled:cursor-not-allowed disabled:opacity-60">{isLoading ? <span>Entrando...</span> : <><span>Entrar no Teste de Gestão de Franquias</span><ArrowRight className="h-4 w-4" /></>}</button>
              <button id="btn-esqueci-senha" type="button" onClick={() => { setTela("esqueci"); setIdentEsqueci(username.trim()); setErrorMsg(""); setInfoMsg(""); }} className="w-full text-center text-xs font-bold text-[#3c63da] hover:underline">Esqueci minha senha</button>
            </form>
          ) : (
            <form onSubmit={handleMfaSubmit} className="space-y-4">
              {mfaState.mode === "setup" && <div className="rounded-xl border border-[#dbe5f6] bg-[#f8faff] p-4 text-xs text-[#526078]"><div className="flex items-center gap-2 font-extrabold text-[#152238]"><ShieldCheck className="h-4 w-4 text-[#3c63da]" />Ativação obrigatória do MFA</div><p className="mt-2 leading-5">Adicione esta chave ao Google Authenticator, Microsoft Authenticator ou 1Password:</p><code className="mt-2 block break-all rounded-lg bg-white p-2 text-[10px] text-[#315bc5]">{mfaState.secret}</code><button type="button" onClick={() => void navigator.clipboard?.writeText(mfaState.otpauth || mfaState.secret || "")} className="mt-2 inline-flex items-center gap-1 font-bold text-[#315bc5]"><Copy className="h-3 w-3" />Copiar chave</button></div>}
              <div><label htmlFor="input-mfa-code" className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Código do autenticador</label><input id="input-mfa-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" className="w-full rounded-xl border border-[#e5eaf1] bg-[#fbfcff] px-3 py-3 text-center text-xl font-extrabold tracking-[0.4em] text-[#152238] outline-none focus:border-[#3c63da]" autoFocus /></div>
              <button type="submit" disabled={isLoading || mfaCode.length !== 6} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3c63da] py-3 text-sm font-bold text-white shadow-md shadow-[#3c63da]/20 disabled:cursor-not-allowed disabled:opacity-60">{isLoading ? "Validando..." : "Confirmar acesso seguro"}<ShieldCheck className="h-4 w-4" /></button>
              <button type="button" onClick={() => { setMfaState(null); setMfaCode(""); setErrorMsg(""); setInfoMsg(""); }} className="w-full text-xs font-bold text-[#69778c] hover:text-[#152238]">Voltar ao login</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
