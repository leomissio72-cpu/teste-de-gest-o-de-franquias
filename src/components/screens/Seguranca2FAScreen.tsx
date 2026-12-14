import React, { useEffect, useState } from "react";
import { Shield, Smartphone, CheckCircle2, AlertTriangle, Copy, Eye, EyeOff } from "lucide-react";

interface Props {
  userId: string;
  has2FA: boolean;
  onEnable: () => Promise<{ secret: string; uri: string; qr: string }>;
  onVerify: (token: string) => Promise<{ ok: boolean }>;
  onDisable: (token: string) => Promise<{ ok: boolean }>;
}

export const Seguranca2FAScreen: React.FC<Props> = ({ userId, has2FA, onEnable, onVerify, onDisable }) => {
  const [step, setStep] = useState<"idle" | "setup" | "disable">("idle");
  const [setupData, setSetupData] = useState<{ secret: string; uri: string; qr: string } | null>(null);
  const [token, setToken] = useState("");
  const [disableToken, setDisableToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localHas2FA, setLocalHas2FA] = useState(has2FA);
  // A situação real vem do servidor (a sessão não traz essa informação).
  useEffect(() => {
    let ativo = true;
    fetch("/api/2fa/status").then((r) => (r.ok ? r.json() : null)).then((d) => { if (ativo && d) setLocalHas2FA(Boolean(d.has2FA)); }).catch(() => undefined);
    return () => { ativo = false; };
  }, []);

  async function startSetup() {
    setLoading(true); setResult(null);
    try {
      const data: any = await onEnable();
      if (!data?.secret) throw new Error(data?.error || "Erro ao gerar configuração.");
      setSetupData(data); setStep("setup");
    }
    catch (e: any) { setResult({ ok: false, msg: e?.message || "Erro ao gerar configuração. Tente novamente." }); }
    setLoading(false);
  }

  async function handleVerify() {
    if (!token || token.length !== 6) return;
    setLoading(true);
    try {
      const r: any = await onVerify(token);
      if (r.ok) { setLocalHas2FA(true); setResult({ ok: true, msg: "2FA ativado com sucesso! A partir do próximo login, o código do app será pedido." }); setStep("idle"); setSetupData(null); }
      else { setResult({ ok: false, msg: r.error || "Código inválido. Verifique o app autenticador e tente novamente." }); }
    } catch { setResult({ ok: false, msg: "Erro ao verificar código." }); }
    setLoading(false); setToken("");
  }

  async function handleDisable() {
    if (!disableToken || disableToken.length !== 6) return;
    setLoading(true);
    try {
      const r: any = await onDisable(disableToken);
      if (r.ok) { setLocalHas2FA(false); setResult({ ok: true, msg: "2FA desativado. Sua conta voltou ao login padrão." }); setStep("idle"); }
      else { setResult({ ok: false, msg: r.error || "Código inválido. Não foi possível desativar o 2FA." }); }
    } catch { setResult({ ok: false, msg: "Erro ao desativar." }); }
    setLoading(false); setDisableToken("");
  }

  function copy(text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-2xl">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Segurança</p>
        <h2 className="text-xl font-extrabold text-[#0f2240]">Autenticação em 2 Fatores (2FA)</h2>
        <p className="text-sm text-[#4b5e7a] mt-1">Proteja sua conta com um código de verificação adicional</p>
      </div>

      {/* Status card */}
      <div className={`rounded-xl p-4 border flex items-center gap-4 ${localHas2FA ? "bg-emerald-50 border-emerald-200" : "bg-white border-[#e8edf5]"}`}>
        <div className={`w-12 h-12 rounded-full flex items-center justify-center ${localHas2FA ? "bg-emerald-100" : "bg-[#f0f4fa]"}`}>
          <Shield className={`h-6 w-6 ${localHas2FA ? "text-emerald-600" : "text-[#4b5e7a]"}`} />
        </div>
        <div className="flex-1">
          <p className="text-sm font-bold text-[#0f2240]">{localHas2FA ? "2FA Ativado" : "2FA Desativado"}</p>
          <p className="text-xs text-[#4b5e7a] mt-0.5">
            {localHas2FA ? "Sua conta está protegida com autenticação de dois fatores." : "Recomendamos ativar o 2FA para maior segurança da conta."}
          </p>
        </div>
        {localHas2FA ? (
          <button onClick={() => setStep("disable")} className="text-xs border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 px-3 py-2 rounded-lg cursor-pointer font-bold transition-colors">
            Desativar
          </button>
        ) : (
          <button onClick={startSetup} disabled={loading} className="text-xs bg-[#2563eb] hover:bg-[#1d4ed8] text-white px-3 py-2 rounded-lg cursor-pointer font-bold disabled:opacity-50 transition-colors">
            {loading ? "Gerando..." : "Ativar 2FA"}
          </button>
        )}
      </div>

      {result && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm border ${result.ok ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-red-50 border-red-200 text-red-700"}`}>
          {result.ok ? <CheckCircle2 className="h-4 w-4 flex-shrink-0" /> : <AlertTriangle className="h-4 w-4 flex-shrink-0" />}
          {result.msg}
        </div>
      )}

      {step === "setup" && setupData && (
        <div className="bg-white rounded-xl border border-[#e8edf5] shadow-sm p-5 space-y-4">
          <p className="text-sm font-bold text-[#0f2240]">Configure o app autenticador</p>
          <ol className="text-xs text-[#334155] space-y-2 list-decimal list-inside">
            <li>Instale um app autenticador: <strong className="text-[#0f2240]">Google Authenticator</strong> ou <strong className="text-[#0f2240]">Authy</strong></li>
            <li>No app, toque em "+" ou "Adicionar conta"</li>
            <li>Toque no botão abaixo (no celular) ou digite a chave secreta no app</li>
            <li>Digite o código de 6 dígitos gerado pelo app</li>
          </ol>
          {setupData.uri && (
            <a href={setupData.uri} className="block text-center rounded-lg bg-[#eaf0ff] px-3 py-2 text-xs font-bold text-[#2563eb] hover:bg-[#dbe6ff]">
              No celular: toque aqui para abrir o app autenticador
            </a>
          )}
          <div className="bg-[#f8fafd] rounded-lg p-3 border border-[#e8edf5]">
            <p className="text-xs text-[#4b5e7a] mb-1">Chave secreta (inserir manualmente se o QR não funcionar):</p>
            <div className="flex items-center gap-2">
              <code className={`text-sm font-mono flex-1 text-[#0f2240] ${!showSecret ? "blur-sm select-none" : ""}`}>{setupData.secret}</code>
              <button onClick={() => setShowSecret(!showSecret)} className="p-1 text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer">
                {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button onClick={() => copy(setupData.secret)} className="p-1 text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer">
                {copied ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-extrabold uppercase text-[#69778c] block mb-1">Código de verificação (6 dígitos)</label>
            <div className="flex gap-2">
              <input
                value={token}
                onChange={(e) => setToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                className="flex-1 bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-lg text-[#0f2240] text-center font-mono tracking-widest focus:outline-none focus:border-[#2563eb]"
              />
              <button onClick={handleVerify} disabled={loading || token.length !== 6} className="bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg cursor-pointer transition-colors">
                {loading ? "..." : "Verificar e Ativar"}
              </button>
            </div>
          </div>
          <button onClick={() => { setStep("idle"); setSetupData(null); }} className="text-xs text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer underline">Cancelar</button>
        </div>
      )}

      {step === "disable" && (
        <div className="bg-red-50 rounded-xl border border-red-200 p-4 space-y-3">
          <p className="text-sm font-bold text-red-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Desativar autenticação em 2 fatores
          </p>
          <p className="text-xs text-[#4b5e7a]">Para confirmar, insira o código gerado pelo seu app autenticador.</p>
          <div className="flex gap-2">
            <input
              value={disableToken}
              onChange={(e) => setDisableToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              maxLength={6}
              className="flex-1 bg-white border border-red-200 rounded-lg px-3 py-2 text-lg text-[#0f2240] text-center font-mono tracking-widest focus:outline-none"
            />
            <button onClick={handleDisable} disabled={loading || disableToken.length !== 6} className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-lg cursor-pointer transition-colors">
              {loading ? "..." : "Confirmar"}
            </button>
          </div>
          <button onClick={() => setStep("idle")} className="text-xs text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer underline">Cancelar</button>
        </div>
      )}

      <div className="bg-[#f8fafd] rounded-xl border border-[#e8edf5] p-4 space-y-2">
        <p className="text-xs font-extrabold text-[#4b5e7a] uppercase tracking-wide flex items-center gap-2">
          <Smartphone className="h-3.5 w-3.5" /> Apps compatíveis (gratuitos)
        </p>
        <div className="grid grid-cols-2 gap-2 text-xs text-[#334155]">
          <span>• Google Authenticator</span>
          <span>• Authy</span>
          <span>• Microsoft Authenticator</span>
          <span>• FreeOTP</span>
        </div>
      </div>
    </div>
  );
};
