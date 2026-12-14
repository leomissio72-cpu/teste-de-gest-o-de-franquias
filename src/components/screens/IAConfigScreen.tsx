import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Bot, CheckCircle2, KeyRound, Trash2 } from "lucide-react";
import { iaConfigAPI, iaPreferidoAPI, iaRemoverChaveAPI, iaSalvarChaveAPI, iaTestarAPI, type SituacaoIA } from "../../api";

const LINKS: Record<string, { site: string; passo: string }> = {
  mistral: { site: "console.mistral.ai", passo: "console.mistral.ai → API Keys → Create new key" },
  cohere: { site: "dashboard.cohere.com", passo: "dashboard.cohere.com → API Keys → New Trial/Production key" },
  claude: { site: "console.anthropic.com", passo: "console.anthropic.com → API Keys → Create Key" },
  gemini: { site: "aistudio.google.com", passo: "aistudio.google.com/apikey → Create API key (na Vercel: GEMINI_API_KEY)" },
  groq: { site: "console.groq.com", passo: "console.groq.com/keys → Create API Key (grátis, sem cartão; na Vercel: GROQ_API_KEY)" },
};

/** Ligar a IA: o Administrador Geral cola a chave, o sistema testa e só salva se funcionar. */
export const IAConfigScreen: React.FC<{ perfil: string }> = ({ perfil }) => {
  const [s, setS] = useState<SituacaoIA | null>(null);
  const [chave, setChave] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState("");
  const [erros, setErros] = useState<Record<string, { texto: string; tipo: "erro" | "aviso" } | undefined>>({});
  const podeEditar = perfil === "dono";
  const carregar = async () => { try { setS(await iaConfigAPI()); } catch (e: any) { toast.error(e?.message || "Não foi possível carregar."); } };
  useEffect(() => { void carregar(); }, []);
  const salvar = async (p: string) => {
    const k = (chave[p] || "").trim();
    if (!k) { toast.error("Cole a chave."); return; }
    setOcupado(p);
    try {
      const r: any = await iaSalvarChaveAPI(p, k);
      setS(r); setChave({ ...chave, [p]: "" });
      if (r?.aviso) { setErros((x) => ({ ...x, [p]: { texto: r.aviso, tipo: "aviso" } })); toast(r.aviso, { icon: "⚠️", duration: 9000 }); }
      else { setErros((x) => ({ ...x, [p]: undefined })); toast.success("Chave testada e salva: a IA está ligada."); }
    } catch (e: any) { const m = e?.message || "A chave não funcionou."; setErros((x) => ({ ...x, [p]: { texto: m, tipo: "erro" } })); toast.error(m); }
    finally { setOcupado(""); }
  };
  const testar = async (p: string) => { setOcupado(p); try { const r = await iaTestarAPI(p); r.ok ? toast.success(r.mensagem) : toast.error(r.mensagem); } catch (e: any) { toast.error(e?.message || "Falhou."); } finally { setOcupado(""); } };
  const remover = async (p: string, nome: string) => { if (!window.confirm(`Remover a chave da ${nome}? Se for a única, a IA desliga (os alertas automáticos continuam).`)) return; try { setS(await iaRemoverChaveAPI(p)); toast.success("Chave removida."); } catch (e: any) { toast.error(e?.message || "Falhou."); } };
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Configurações</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><Bot className="h-5 w-5" /> Inteligência Artificial</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">A IA confere o fechamento de caixa, responde perguntas nas telas, lê boletos e explica erros. Basta uma chave de um provedor. A chave é testada antes de salvar, fica guardada cifrada no servidor e nunca aparece de novo na tela.</p>
      </div>
      <div className={`rounded-2xl border p-4 text-sm font-bold ${s?.ativos.length ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`} aria-label="Situação da IA">
        {s ? (s.ativos.length ? <span className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5" />IA ligada — usando {s.ativos.join(" → ")}{s.ativos.length > 1 ? " (se o primeiro falhar, usa o próximo)" : ""}</span> : "IA desligada — cole a chave de um provedor abaixo") : "Carregando…"}
      </div>
      {!podeEditar && <p className="text-xs text-[#69778c]">Só o Administrador Geral liga, troca ou remove a chave. Você pode testar a que está salva.</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {(s?.provedores || []).map((p) => (
          <div key={p.id} className="space-y-2 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label={`Provedor ${p.nome}`}>
            <div className="flex items-center justify-between"><b className="text-sm text-[#152238]">{p.nome}</b>{p.configurado ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Ligada</span> : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">Sem chave</span>}</div>
            {p.configurado && <p className="text-[11px] text-[#526078]">Chave terminada em <b>…{p.final}</b> · {p.origem === "vercel" ? "configurada na Vercel" : `salva por ${p.salvaPor || "?"} em ${p.salvaEm ? new Date(p.salvaEm).toLocaleString("pt-BR") : "?"}`}</p>}
            {p.precisaSalvarDeNovo && <p className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-900">A chave salva não pôde ser aberta (o segredo do servidor mudou). Cole de novo.</p>}
            {podeEditar && p.origem !== "vercel" && (
              <>
                <label className="block"><span className="mb-1 block text-[10px] font-extrabold uppercase text-[#69778c]">{p.configurado ? "Trocar a chave" : "Colar a chave"}</span>
                  <input type="password" autoComplete="off" value={chave[p.id] || ""} onChange={(e) => setChave({ ...chave, [p.id]: e.target.value })} placeholder="cole aqui" aria-label={`Chave da ${p.nome}`} className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 font-mono text-xs" /></label>
                <p className="text-[10px] text-[#8ea1be]">Onde pegar: {LINKS[p.id]?.passo}</p>
                {erros[p.id] && <p role="alert" className={`rounded-lg px-3 py-2 text-[11px] font-semibold ${erros[p.id]!.tipo === "erro" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>{erros[p.id]!.texto}</p>}
                <button type="button" disabled={ocupado === p.id} onClick={() => void salvar(p.id)} className="inline-flex items-center gap-1 rounded-lg bg-[#3c63da] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"><KeyRound className="h-3.5 w-3.5" />{ocupado === p.id ? "Testando…" : "Testar e salvar"}</button>
              </>
            )}
            {p.configurado && (
              <div className="flex gap-2 pt-1">
                <button type="button" disabled={ocupado === p.id} onClick={() => void testar(p.id)} className="rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs font-bold">Testar agora</button>
                {podeEditar && p.origem === "sistema" && <button type="button" onClick={() => void remover(p.id, p.nome)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700"><Trash2 className="h-3.5 w-3.5" />Remover</button>}
              </div>
            )}
          </div>
        ))}
      </div>
      {podeEditar && s && s.provedores.filter((p) => p.configurado).length > 1 && (
        <label className="flex items-center gap-2 text-xs"><span className="font-bold">Usar primeiro:</span>
          <select value={s.preferido || ""} onChange={async (e) => { try { setS(await iaPreferidoAPI(e.target.value)); toast.success("Ordem salva."); } catch (er: any) { toast.error(er?.message); } }} aria-label="Provedor preferido" className="rounded-lg border border-[#e5eaf1] px-2 py-1">
            <option value="">Automático</option>{s.provedores.filter((p) => p.configurado).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select></label>
      )}
      <p className="text-[11px] text-[#8ea1be]">Dica de segurança: chaves que já foram coladas em conversas ou e-mails devem ser trocadas no site do provedor (gere uma nova e apague a antiga) antes de colar aqui.</p>
    </div>
  );
};
