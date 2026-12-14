import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Bell, BellOff, Send, Smartphone } from "lucide-react";
import { pushChaveAPI, pushInscreverAPI, pushMinhasAPI, pushPreferenciasAPI, pushSairAPI, pushTesteAPI } from "../../api";
import { TelegramCard } from "./TelegramCard";
import { WhatsAppCard } from "./WhatsAppCard";
import { ehIOS, inscricaoAtual, inscreverAparelho, instaladoComoApp, nomeDoAparelho, pushSuportado } from "../../utils/push";

type Tipo = { id: string; nome: string; descricao: string; perfis: string[] };

/** Ativar notificações push neste aparelho, escolher o que receber e testar. */
export const NotificacoesScreen: React.FC<{ perfil: string }> = ({ perfil }) => {
  const [tipos, setTipos] = useState<Tipo[]>([]);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [aparelhos, setAparelhos] = useState<Array<{ id: string; endpoint: string; aparelho?: string; criadoEm: string; ultimoEnvio?: string }>>([]);
  const [ocupado, setOcupado] = useState(false);
  const [permissao, setPermissao] = useState<string>(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
  const suportado = pushSuportado();
  const permitidos = tipos.filter((t) => t.perfis.includes(perfil));

  const carregar = async () => {
    try {
      const [c, m, sub] = await Promise.all([pushChaveAPI(), pushMinhasAPI(), inscricaoAtual()]);
      setTipos(c.tipos);
      setAparelhos(m.inscricoes);
      const minha = sub ? m.inscricoes.find((i) => i.endpoint === sub.endpoint) : undefined;
      setEndpoint(minha ? minha.endpoint : null);
      setEscolhidos(minha ? minha.tipos : m.padrao);
    } catch (e: any) { toast.error(e?.message || "Não foi possível carregar."); }
  };
  useEffect(() => { void carregar(); }, []);

  const ativar = async () => {
    setOcupado(true);
    try {
      const { publica } = await pushChaveAPI();
      const sub = await inscreverAparelho(publica);
      setPermissao(Notification.permission);
      await pushInscreverAPI(sub.toJSON(), escolhidos, nomeDoAparelho());
      toast.success("Notificações ativadas neste aparelho.");
      await carregar();
    } catch (e: any) { toast.error(e?.message || "Não foi possível ativar."); setPermissao(typeof Notification !== "undefined" ? Notification.permission : "unsupported"); }
    finally { setOcupado(false); }
  };
  const desativar = async (ep: string, local: boolean) => {
    setOcupado(true);
    try {
      await pushSairAPI(ep);
      if (local) { const sub = await inscricaoAtual(); await sub?.unsubscribe(); }
      toast.success("Notificações desativadas" + (local ? " neste aparelho." : "."));
      await carregar();
    } catch (e: any) { toast.error(e?.message || "Não foi possível desativar."); }
    finally { setOcupado(false); }
  };
  const salvarTipos = async (novos: string[]) => {
    setEscolhidos(novos);
    if (!endpoint) return;
    try { await pushPreferenciasAPI(endpoint, novos); toast.success("Preferências salvas."); } catch (e: any) { toast.error(e?.message || "Não foi possível salvar."); }
  };
  const testar = async () => {
    try { const r = await pushTesteAPI(); toast.success(`Teste enviado para ${r.enviados} aparelho(s)${r.falharam ? `; ${r.falharam} não respondeu(ram)` : ""}.`); }
    catch (e: any) { toast.error(e?.message || "Não foi possível testar."); }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Configurações</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Bell className="h-5 w-5" /> Notificações no celular e no computador</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">Receba avisos mesmo com o sistema fechado: contas vencendo, pedidos para aprovar, quebra de caixa. Cada aparelho é ativado separadamente.</p>
      </div>

      <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Este aparelho">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Smartphone className="h-4 w-4 text-[#3c63da]" />Este aparelho ({nomeDoAparelho()})</h3>
        {!suportado && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{ehIOS() && !instaladoComoApp() ? "No iPhone/iPad: toque em Compartilhar → \"Adicionar à Tela de Início\", abra o sistema pelo ícone e volte aqui para ativar (precisa do iOS 16.4 ou mais novo)." : "Este navegador não recebe notificações. Use Chrome, Edge ou Firefox."}</p>}
        {suportado && permissao === "denied" && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">As notificações estão bloqueadas neste navegador. Clique no cadeado ao lado do endereço → Notificações → Permitir, e recarregue a página.</p>}
        {suportado && (
          <div className="flex flex-wrap items-center gap-2">
            {endpoint
              ? <><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800" aria-label="Situação das notificações">● Ativadas neste aparelho</span>
                  <button type="button" onClick={() => void testar()} className="inline-flex items-center gap-1 rounded-lg bg-[#3c63da] px-3 py-1.5 text-xs font-bold text-white"><Send className="h-3.5 w-3.5" />Enviar teste</button>
                  <button type="button" disabled={ocupado} onClick={() => void desativar(endpoint, true)} className="inline-flex items-center gap-1 rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold"><BellOff className="h-3.5 w-3.5" />Desativar aqui</button></>
              : <><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600" aria-label="Situação das notificações">● Desativadas neste aparelho</span>
                  <button type="button" disabled={ocupado || permissao === "denied"} onClick={() => void ativar()} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"><Bell className="h-3.5 w-3.5" />{ocupado ? "Ativando…" : "Ativar notificações"}</button></>}
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="O que avisar">
        <h3 className="text-sm font-bold text-[#152238]">O que avisar</h3>
        {permitidos.map((t) => (
          <label key={t.id} className="flex items-start gap-2 rounded-lg border border-[#eef2f7] p-2 text-xs">
            <input type="checkbox" className="mt-0.5" checked={escolhidos.includes(t.id)} onChange={(e) => void salvarTipos(e.target.checked ? [...escolhidos, t.id] : escolhidos.filter((x) => x !== t.id))} aria-label={t.nome} />
            <span><b className="block text-[#152238]">{t.nome}</b><span className="text-[#69778c]">{t.descricao}</span></span>
          </label>
        ))}
        <p className="text-[11px] text-[#8ea1be]">Você só recebe avisos das unidades que enxerga no sistema. O resumo das contas chega uma vez por dia, de manhã.</p>
      </div>

      {aparelhos.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Meus aparelhos">
          <h3 className="text-sm font-bold text-[#152238]">Meus aparelhos com notificação</h3>
          <ul className="divide-y divide-[#f0f4f9] text-xs">
            {aparelhos.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                <span><b>{a.aparelho || "Aparelho"}</b>{a.endpoint === endpoint && <span className="ml-1 text-emerald-700">(este)</span>}<span className="block text-[10px] text-[#8ea1be]">ativado em {new Date(a.criadoEm).toLocaleDateString("pt-BR")}{a.ultimoEnvio ? ` · último aviso ${new Date(a.ultimoEnvio).toLocaleString("pt-BR")}` : ""}</span></span>
                <button type="button" disabled={ocupado} onClick={() => void desativar(a.endpoint, a.endpoint === endpoint)} className="rounded-lg border border-red-200 px-2 py-1 text-[11px] font-bold text-red-700">Desativar</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <WhatsAppCard />
      <TelegramCard />
    </div>
  );
};
