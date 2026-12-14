import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { MessageCircle } from "lucide-react";
import { whatsappConfigAPI, whatsappDesvincularAPI, whatsappStatusAPI, whatsappTestarAPI, whatsappVincularAPI, type WhatsAppStatus } from "../../api";

/** WhatsApp (API oficial da Meta): o Administrador Geral liga o número da empresa; cada pessoa cadastra o próprio telefone e recebe os avisos. */
export const WhatsAppCard: React.FC = () => {
  const [st, setSt] = useState<WhatsAppStatus | null>(null);
  const [erro, setErro] = useState("");
  const [token, setToken] = useState(""); const [phoneId, setPhoneId] = useState(""); const [modelo, setModelo] = useState("aviso_sistema");
  const [fone, setFone] = useState("");
  const [ocupado, setOcupado] = useState("");
  const carregar = () => whatsappStatusAPI().then((r) => { setSt(r); setErro(""); }).catch((e: any) => { setSt(null); setErro(e?.message || "Não consegui falar com o servidor."); });
  useEffect(() => { void carregar(); }, []);
  const rodar = async (nome: string, fn: () => Promise<unknown>, ok: string) => {
    setOcupado(nome);
    try { await fn(); toast.success(ok); await carregar(); } catch (e: any) { toast.error(e?.message || "Não deu certo."); } finally { setOcupado(""); }
  };
  const caixa = "rounded-lg border border-[#dce4f0] px-3 py-2 text-xs";
  if (!st) {
    return (
      <div className="space-y-2 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="WhatsApp">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0f2240]"><MessageCircle className="h-4 w-4 text-[#25d366]" /> Avisos no WhatsApp</h3>
        <p className="text-xs text-[#4b5e7a]">{erro ? `Não consegui abrir o WhatsApp agora: ${erro}` : "Carregando…"}</p>
        {erro && <button type="button" onClick={() => void carregar()} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">Tentar de novo</button>}
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="WhatsApp">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0f2240]"><MessageCircle className="h-4 w-4 text-[#25d366]" /> Avisos no WhatsApp</h3>
      <p className="text-xs text-[#4b5e7a]">Os mesmos avisos (pedido para aprovar, aprovado, quebra de caixa…) chegam no WhatsApp das pessoas que cadastrarem o telefone. Usa a API oficial da Meta: a empresa tem um número e cada aviso é uma mensagem de modelo aprovado (a Meta cobra centavos por mensagem).</p>

      {st.podeConfigurar && (
        <div className="space-y-2 rounded-xl bg-[#f8faff] p-3">
          <p className="text-xs font-bold text-[#315bc5]">1) Ligar o número da empresa (Administrador Geral, uma vez só)</p>
          <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-[#4b5e7a]">
            <li>Em <b>developers.facebook.com</b>, crie um app do tipo <b>Business</b> e adicione o produto <b>WhatsApp</b>.</li>
            <li>Em <b>WhatsApp → API Setup</b>, copie o <b>Phone number ID</b> e gere um <b>token permanente</b> (usuário do sistema, permissão <i>whatsapp_business_messaging</i>).</li>
            <li>Em <b>Message templates</b>, crie o modelo <b>aviso_sistema</b> (categoria Utilidade, português) com o texto: <code>{"{{1}}: {{2}}"}</code> e espere a aprovação.</li>
            <li>Cole aqui o token e o Phone number ID. O token fica guardado cifrado e não aparece de novo.</li>
          </ol>
          {st.configurado
            ? <p className="text-xs font-bold text-emerald-700">✓ Ligado{st.numero ? `: ${st.numero}` : ""} · modelo “{st.modelo}”{st.origem === "vercel" ? " (pela Vercel)" : ""}. {st.origem === "sistema" && <button type="button" className="ml-2 font-bold text-red-700 underline" onClick={() => { if (window.confirm("Desligar o WhatsApp? Ninguém mais recebe aviso por ele.")) void rodar("remover", () => whatsappConfigAPI({ remover: true }), "WhatsApp desligado."); }}>Desligar</button>}</p>
            : <div className="grid gap-2 sm:grid-cols-2">
                <input type="password" autoComplete="new-password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token permanente da Meta" aria-label="Token do WhatsApp" className={`${caixa} font-mono sm:col-span-2`} />
                <input value={phoneId} onChange={(e) => setPhoneId(e.target.value.replace(/\D/g, ""))} placeholder="Phone number ID (só números)" aria-label="Phone number ID" inputMode="numeric" className={caixa} />
                <input value={modelo} onChange={(e) => setModelo(e.target.value.trim())} placeholder="Nome do modelo" aria-label="Nome do modelo de mensagem" className={caixa} />
                <button type="button" disabled={ocupado === "cfg" || !token.trim() || !phoneId} onClick={() => void rodar("cfg", async () => { await whatsappConfigAPI({ token: token.trim(), phoneId, modelo }); setToken(""); }, "WhatsApp ligado.")} className="rounded-lg bg-[#25a35a] px-3 py-2 text-xs font-bold text-white disabled:opacity-50 sm:col-span-2">{ocupado === "cfg" ? "Testando…" : "Testar e salvar"}</button>
              </div>}
        </div>
      )}

      <div className="space-y-2 rounded-xl bg-[#f8faff] p-3">
        <p className="text-xs font-bold text-[#315bc5]">{st.podeConfigurar ? "2) " : ""}Receber no meu WhatsApp</p>
        {!st.configurado
          ? <p className="text-[11px] text-[#4b5e7a]">O Administrador Geral ainda não ligou o WhatsApp.</p>
          : st.vinculado
            ? <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">✓ Telefone final {st.foneFinal}</span>
                <button type="button" disabled={!!ocupado} onClick={() => void rodar("testar", whatsappTestarAPI, "Mensagem enviada. Olhe o WhatsApp.")} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">{ocupado === "testar" ? "Enviando…" : "Enviar teste"}</button>
                <button type="button" disabled={!!ocupado} onClick={() => void rodar("desvincular", whatsappDesvincularAPI, "WhatsApp desligado.")} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700">Parar de receber</button></div>
            : <div className="flex flex-wrap gap-2">
                <input value={fone} onChange={(e) => setFone(e.target.value)} placeholder="(11) 91234-5678" aria-label="Meu WhatsApp com DDD" inputMode="tel" autoComplete="off" className={`${caixa} min-w-[200px] flex-1`} />
                <button type="button" disabled={ocupado === "vincular" || fone.replace(/\D/g, "").length < 10} onClick={() => void rodar("vincular", () => whatsappVincularAPI(fone), "Cadastrado. Você recebeu uma mensagem de teste.")} className="rounded-lg bg-[#25a35a] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{ocupado === "vincular" ? "Enviando teste…" : "Cadastrar e testar"}</button>
              </div>}
      </div>
    </div>
  );
};
