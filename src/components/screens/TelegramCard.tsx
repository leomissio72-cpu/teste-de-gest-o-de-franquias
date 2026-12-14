import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Send } from "lucide-react";
import { telegramConfigAPI, telegramDesvincularAPI, telegramDiagnosticoAPI, telegramLigarConversaAPI, telegramStatusAPI, telegramTestarAPI, telegramVincularAPI, type TelegramStatus } from "../../api";

/** Telegram: o Administrador Geral liga o bot uma vez; cada pessoa liga o próprio Telegram e recebe os mesmos avisos do push. */
export const TelegramCard: React.FC = () => {
  const [st, setSt] = useState<TelegramStatus | null>(null);
  const [token, setToken] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const carregar = () => telegramStatusAPI().then((r) => { setSt(r); setErro(""); }).catch((e: any) => { setSt(null); setErro(e?.message || "Não consegui falar com o servidor."); });
  useEffect(() => { void carregar(); }, []);
  const rodar = async (nome: string, fn: () => Promise<unknown>, ok: string) => {
    setOcupado(nome);
    try { await fn(); toast.success(ok); await carregar(); } catch (e: any) { toast.error(e?.message || "Não deu certo."); } finally { setOcupado(""); }
  };
  if (!st) {
    return (
      <div className="space-y-2 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Telegram">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0f2240]"><Send className="h-4 w-4 text-[#229ed9]" /> Avisos no Telegram</h3>
        <p className="text-xs text-[#4b5e7a]">{erro ? `Não consegui abrir o Telegram agora: ${erro}` : "Carregando…"}</p>
        {erro && <button type="button" onClick={() => void carregar()} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">Tentar de novo</button>}
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Telegram">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0f2240]"><Send className="h-4 w-4 text-[#229ed9]" /> Avisos no Telegram</h3>
      <p className="text-xs text-[#4b5e7a]">Os mesmos avisos (pedido para aprovar, aprovado, quebra de caixa…) também chegam no seu Telegram. É grátis.</p>

      {st.podeConfigurar && (
        <div className="space-y-2 rounded-xl bg-[#f8faff] p-3">
          <p className="text-xs font-bold text-[#315bc5]">1) Ligar o bot (Administrador Geral, uma vez só)</p>
          <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-[#4b5e7a]">
            <li>No Telegram, procure <b>@BotFather</b> e mande <b>/newbot</b>.</li>
            <li>Escolha um nome e um usuário que termine em “bot”. Ele devolve um <b>token</b> (ex.: 123456789:AAH…).</li>
            <li>Cole o token aqui. Ele fica guardado cifrado e não aparece de novo.</li>
          </ol>
          {st.configurado
            ? <p className="text-xs font-bold text-emerald-700">✓ Bot ligado{st.bot ? `: @${st.bot}` : ""}{st.origem === "vercel" ? " (pela Vercel)" : ""}. {st.origem === "sistema" && <button type="button" className="ml-2 font-bold text-red-700 underline" onClick={() => { if (window.confirm("Desligar o bot? Ninguém mais recebe aviso no Telegram.")) void rodar("remover", () => telegramConfigAPI({ remover: true }), "Bot desligado."); }}>Desligar</button>}</p>
            : <div className="flex flex-wrap gap-2">
                <input type="password" autoComplete="new-password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Cole o token do @BotFather" aria-label="Token do bot do Telegram" className="min-w-[240px] flex-1 rounded-lg border border-[#dce4f0] px-3 py-2 font-mono text-xs" />
                <button type="button" disabled={ocupado === "token" || !token.trim()} onClick={() => void rodar("token", async () => { await telegramConfigAPI({ token: token.trim() }); setToken(""); }, "Bot ligado.")} className="rounded-lg bg-[#3c63da] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{ocupado === "token" ? "Testando…" : "Testar e salvar"}</button>
              </div>}
        </div>
      )}

      <DiagnosticoTelegram podeReligar={st.podeConfigurar && st.configurado} onReligar={() => void rodar("conversa", telegramLigarConversaAPI, "Conversa religada.")} onTestar={() => void rodar("testar", telegramTestarAPI, "Mensagem de teste enviada. Olhe o Telegram.")} />

      {st.configurado && (
        <div className="space-y-1.5 rounded-xl border border-[#cfe3f5] bg-[#f3f9ff] p-3">
          <p className="text-xs font-bold text-[#1d6fa5]">💬 Conversar com o bot {st.conversa ? <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-800">ligado</span> : <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">desligado</span>}</p>
          <p className="text-[11px] text-[#4b5e7a]">Quem ligou o próprio Telegram pode perguntar ao bot sobre o negócio (“quanto vendemos hoje?”, “quais contas vencem esta semana?”) e pedir relatórios (“relatório de contas a pagar deste mês”, “dre mês passado”). Ele responde só com o que a pessoa pode ver no sistema. Mande <b>/ajuda</b> no chat para ver exemplos.</p>
          {st.podeConfigurar && !st.conversa && <button type="button" disabled={!!ocupado} onClick={() => void rodar("conversa", telegramLigarConversaAPI, "Conversa pelo chat ligada. Mande /ajuda ao bot.")} className="rounded-lg bg-[#229ed9] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{ocupado === "conversa" ? "Ligando…" : "Ligar a conversa pelo chat"}</button>}
        </div>
      )}

      <div className="space-y-2 rounded-xl bg-[#f8faff] p-3">
        <p className="text-xs font-bold text-[#315bc5]">{st.podeConfigurar ? "2) " : ""}Ligar o meu Telegram</p>
        {!st.configurado
          ? <p className="text-[11px] text-[#4b5e7a]">O Administrador Geral ainda não ligou o bot.</p>
          : st.vinculado
            ? <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">✓ Meu Telegram está ligado</span>
                <button type="button" disabled={!!ocupado} onClick={() => void rodar("testar", telegramTestarAPI, "Mensagem de teste enviada. Olhe o Telegram.")} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">{ocupado === "testar" ? "Enviando…" : "Enviar teste"}</button>
                <button type="button" disabled={!!ocupado} onClick={() => void rodar("desvincular", telegramDesvincularAPI, "Telegram desligado.")} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700">Desligar</button></div>
            : <>
                <p className="text-[11px] text-[#4b5e7a]">Clique no botão abaixo: o Telegram abre no bot{st.bot ? <> <b>@{st.bot}</b></> : ""}. Toque em <b>Iniciar</b> e pronto — liga sozinho. Fica salvo no servidor, vale em qualquer computador ou celular.</p>
                <button type="button" disabled={!!ocupado} onClick={() => void rodar("vincular", async () => {
                  const r: any = await telegramVincularAPI();
                  if (r?.link) {
                    window.open(r.link, "_blank", "noopener");
                    // Espera a pessoa tocar em Iniciar no Telegram (até 2 min).
                    for (let i = 0; i < 40; i++) { await new Promise((ok) => setTimeout(ok, 3000)); const s2 = await telegramStatusAPI().catch(() => null); if (s2?.vinculado) return; }
                    throw new Error("Abra o Telegram, toque em Iniciar no bot e depois clique de novo aqui.");
                  }
                }, "Telegram ligado. Você recebeu uma mensagem de confirmação.")} className="rounded-lg bg-[#229ed9] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{ocupado === "vincular" ? "Procurando…" : "Ligar o meu Telegram"}</button>
              </>}
      </div>
    </div>
  );
};

/** Diagnóstico: mostra item por item o que funciona e o que não (com o motivo do próprio Telegram). */
const DiagnosticoTelegram: React.FC<{ podeReligar: boolean; onReligar: () => void; onTestar: () => void }> = ({ podeReligar, onReligar, onTestar }) => {
  const [itens, setItens] = React.useState<Array<{ ok: boolean; titulo: string; detalhe: string }> | null>(null);
  const [carregando, setCarregando] = React.useState(false);
  const rodarDiag = async () => { setCarregando(true); try { setItens((await telegramDiagnosticoAPI()).itens); } catch (e: any) { setItens([{ ok: false, titulo: "Diagnóstico", detalhe: e?.message || "Falhou." }]); } finally { setCarregando(false); } };
  return (
    <div className="space-y-2 rounded-xl border border-[#e5eaf1] bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold text-[#152238]">🔎 Está funcionando?</p>
        <button type="button" onClick={() => void rodarDiag()} disabled={carregando} className="rounded-lg bg-[#3c63da] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{carregando ? "Verificando…" : "Verificar agora"}</button>
        <button type="button" onClick={onTestar} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">Enviar teste</button>
        {podeReligar && <button type="button" onClick={onReligar} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">Religar a conversa</button>}
      </div>
      {itens && <ul className="space-y-1 text-[11px]">{itens.map((i) => <li key={i.titulo} className={i.ok ? "text-emerald-800" : "text-red-700"}><b>{i.ok ? "✓" : "✗"} {i.titulo}:</b> {i.detalhe}</li>)}</ul>}
    </div>
  );
};
