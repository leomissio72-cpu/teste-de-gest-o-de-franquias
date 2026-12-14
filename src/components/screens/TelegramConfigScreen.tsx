import React, { useState } from "react";
import { TelegramConfig } from "../../types";
import { Send, Bot, Users, CheckCircle2, AlertTriangle, ExternalLink, Copy } from "lucide-react";

interface Props {
  config: TelegramConfig | undefined;
  onSave: (config: TelegramConfig) => void;
  onTestSend?: (chatId: string, msg: string) => Promise<{ ok: boolean; error?: string }>;
}

export const TelegramConfigScreen: React.FC<Props> = ({ config, onSave, onTestSend }) => {
  const [botToken, setBotToken] = useState(config?.botToken || "");
  const [botUsername, setBotUsername] = useState(config?.botUsername || "");
  const [enabled, setEnabled] = useState(config?.enabled ?? false);
  const [saved, setSaved] = useState(false);
  const [testChatId, setTestChatId] = useState("");
  const [testMsg, setTestMsg] = useState("🔔 Mensagem de teste do Sistema de Franquias!");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(null);

  function handleSave() {
    onSave({
      botToken: botToken.trim(),
      botUsername: botUsername.trim(),
      enabled,
      subscribers: config?.subscribers || [],
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function handleTest() {
    if (!testChatId.trim() || !onTestSend) return;
    setTesting(true);
    setTestResult(null);
    try {
      const r = await onTestSend(testChatId.trim(), testMsg);
      setTestResult(r);
    } catch {
      setTestResult({ ok: false, error: "Erro de conexão" });
    }
    setTesting(false);
  }

  function copyLink(text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
  }

  const botLink = botUsername ? `https://t.me/${botUsername.replace("@", "")}` : null;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-2xl">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Comunicação</p>
        <h2 className="text-xl font-extrabold text-[#0f2240]">Telegram Bot</h2>
        <p className="text-sm text-[#4b5e7a] mt-1">Configure notificações automáticas pelo Telegram — completamente gratuito</p>
      </div>

      {/* Instruções */}
      <div className="bg-[#eff6ff] border border-blue-200 rounded-xl p-4 space-y-3">
        <p className="text-sm font-bold text-[#1d4ed8] flex items-center gap-2"><Bot className="h-4 w-4" /> Como configurar</p>
        <ol className="text-xs text-[#334155] space-y-2 list-decimal list-inside">
          <li>Abra o Telegram e procure por <strong className="text-[#0f2240]">@BotFather</strong></li>
          <li>Envie <code className="bg-[#f8fafd] px-1 rounded">/newbot</code> e siga as instruções para criar seu bot</li>
          <li>O BotFather enviará um <strong className="text-[#0f2240]">Token de API</strong> — copie e cole abaixo</li>
          <li>Mande uma mensagem para o seu bot e use <code className="bg-[#f8fafd] px-1 rounded">/start</code> para ativar</li>
          <li>Para obter o <strong className="text-[#0f2240]">Chat ID</strong>, envie uma mensagem e use a API: <code className="bg-[#f8fafd] px-1 rounded">https://api.telegram.org/bot&lt;TOKEN&gt;/getUpdates</code></li>
        </ol>
        <a
          href="https://core.telegram.org/bots#how-do-i-create-a-bot"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-[#2563eb] hover:text-[#1d4ed8]"
        >
          Documentação oficial <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {/* Formulário */}
      <div className="bg-white rounded-xl border border-[#e8edf5] p-4 space-y-4">
        <p className="text-sm font-bold text-[#0f2240]">Configuração do Bot</p>

        <div>
          <label className="text-xs text-[#4b5e7a] block mb-1">Token da API do Bot</label>
          <input
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            placeholder="123456789:ABCdefGHIjklMNOpqrSTUvwxYZ"
            className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] font-mono"
          />
          <p className="text-xs text-[#4b5e7a] mt-1">Obtido pelo @BotFather no Telegram</p>
        </div>

        <div>
          <label className="text-xs text-[#4b5e7a] block mb-1">Username do Bot (opcional)</label>
          <input
            value={botUsername}
            onChange={(e) => setBotUsername(e.target.value)}
            placeholder="@meubot_franquias"
            className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#0f2240]">Notificações ativas</p>
            <p className="text-xs text-[#4b5e7a]">Enviar alertas automáticos pelo Telegram</p>
          </div>
          <button
            onClick={() => setEnabled(!enabled)}
            className={`w-12 h-6 rounded-full transition-colors cursor-pointer relative ${enabled ? "bg-[#2563eb]" : "bg-[#e8edf5]"}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${enabled ? "translate-x-6" : "translate-x-0.5"}`} />
          </button>
        </div>

        <button
          onClick={handleSave}
          className={`w-full py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${saved ? "bg-emerald-600 text-[#0f2240]" : "bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240]"}`}
        >
          {saved ? "✓ Configuração salva!" : "Salvar Configuração"}
        </button>
      </div>

      {/* Link do bot */}
      {botLink && (
        <div className="bg-white rounded-xl border border-[#e8edf5] p-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-[#0f2240]">Link do seu bot</p>
            <p className="text-xs text-[#4b5e7a]">{botLink}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => copyLink(botLink)} className="p-2 text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer"><Copy className="h-4 w-4" /></button>
            <a href={botLink} target="_blank" rel="noopener noreferrer" className="p-2 text-[#4b5e7a] hover:text-[#2563eb]"><ExternalLink className="h-4 w-4" /></a>
          </div>
        </div>
      )}

      {/* Teste de envio */}
      <div className="bg-white rounded-xl border border-[#e8edf5] p-4 space-y-3">
        <p className="text-sm font-bold text-[#0f2240] flex items-center gap-2"><Send className="h-4 w-4 text-[#2563eb]" /> Testar Envio</p>
        <div>
          <label className="text-xs text-[#4b5e7a] block mb-1">Chat ID do destinatário</label>
          <input
            value={testChatId}
            onChange={(e) => setTestChatId(e.target.value)}
            placeholder="-1001234567890 ou 123456789"
            className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] font-mono"
          />
          <p className="text-xs text-[#4b5e7a] mt-1">Pode ser um chat individual ou grupo. Use negativo para grupos.</p>
        </div>
        <div>
          <label className="text-xs text-[#4b5e7a] block mb-1">Mensagem</label>
          <input
            value={testMsg}
            onChange={(e) => setTestMsg(e.target.value)}
            className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
          />
        </div>
        <button
          onClick={handleTest}
          disabled={testing || !testChatId.trim() || !botToken.trim()}
          className="bg-[#f8fafd] hover:bg-[#e8edf5] disabled:opacity-50 text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg cursor-pointer transition-colors"
        >
          {testing ? "Enviando..." : "Enviar Mensagem de Teste"}
        </button>
        {testResult && (
          <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${testResult.ok ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"}`}>
            {testResult.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            {testResult.ok ? "Mensagem enviada com sucesso!" : `Erro: ${testResult.error}`}
          </div>
        )}
      </div>

      {/* Assinantes */}
      {(config?.subscribers || []).length > 0 && (
        <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#e8edf5] flex items-center gap-2">
            <Users className="h-4 w-4 text-[#4b5e7a]" />
            <span className="text-xs font-bold uppercase tracking-widest text-[#4b5e7a]">
              {config!.subscribers.length} assinantes ativos
            </span>
          </div>
          <div className="divide-y divide-[#e8edf5]">
            {config!.subscribers.map((s) => (
              <div key={s.chatId} className="px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#0f2240]">{s.nome || "Usuário"}</p>
                  <p className="text-xs text-[#4b5e7a] font-mono">{s.chatId}</p>
                </div>
                <span className="text-xs text-emerald-600">● Ativo</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white/50 rounded-xl border border-[#e8edf5] p-4">
        <p className="text-xs font-bold text-[#4b5e7a] uppercase tracking-wide mb-2">Tipos de notificações</p>
        <ul className="text-xs text-[#334155] space-y-1">
          <li>📊 Relatórios agendados (diário, semanal, mensal)</li>
          <li>⚠️ Pontos de atenção e alertas críticos</li>
          <li>💰 Vencimentos próximos de contas a pagar</li>
          <li>🏢 Atualização de indicadores por unidade</li>
          <li>🎫 Novos chamados de suporte abertos</li>
        </ul>
      </div>
    </div>
  );
};
