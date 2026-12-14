import React, { useState } from "react";
import { WebhookConfig } from "../../types";
import { Plus, Copy, Trash2, Zap, Key, ExternalLink, CheckCircle2 } from "lucide-react";

interface Props {
  webhooks: WebhookConfig[];
  onSave: (items: WebhookConfig[]) => void;
}

function newId() { return `wh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`; }
function newApiKey() { return `sfk_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`; }

const EVENTOS = [
  "lancamento.criado", "lancamento.atualizado",
  "unidade.atualizada", "chamado.aberto", "chamado.resolvido",
  "relatorio.gerado", "meta.atingida",
];

export const ApiWebhooksScreen: React.FC<Props> = ({ webhooks, onSave }) => {
  const [items, setItems] = useState<WebhookConfig[]>(webhooks);
  const [showForm, setShowForm] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [apiKey] = useState(newApiKey);
  const [form, setForm] = useState({ nome: "", url: "", eventos: [] as string[], ativo: true });

  function handleAdd() {
    if (!form.nome || !form.url) return;
    const novo: WebhookConfig = {
      id: newId(), nome: form.nome, url: form.url,
      eventos: form.eventos, ativo: form.ativo,
      secret: `whsec_${Math.random().toString(36).slice(2, 16)}`,
      criadoEm: new Date().toISOString(),
    };
    const updated = [...items, novo];
    setItems(updated);
    onSave(updated);
    setForm({ nome: "", url: "", eventos: [], ativo: true });
    setShowForm(false);
  }

  function toggleEvento(e: string) {
    setForm((f) => ({
      ...f,
      eventos: f.eventos.includes(e) ? f.eventos.filter((ev) => ev !== e) : [...f.eventos, e],
    }));
  }

  function handleDelete(id: string) {
    const updated = items.filter((w) => w.id !== id);
    setItems(updated);
    onSave(updated);
  }

  function handleToggle(id: string) {
    const updated = items.map((w) => w.id === id ? { ...w, ativo: !w.ativo } : w);
    setItems(updated);
    onSave(updated);
  }

  function copy(text: string, key: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-3xl">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Integrações</p>
        <h2 className="text-xl font-extrabold text-[#0f2240]">API Pública & Webhooks</h2>
        <p className="text-sm text-[#4b5e7a] mt-1">Integre o sistema com ferramentas externas via API REST e webhooks</p>
      </div>

      {/* Chave de API */}
      <div className="bg-white rounded-xl border border-[#e8edf5] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4 text-amber-700" />
          <p className="text-sm font-bold text-[#0f2240]">Chave de API</p>
        </div>
        <p className="text-xs text-[#4b5e7a]">Use esta chave no cabeçalho <code className="bg-[#f8fafd] px-1 rounded">Authorization: Bearer &lt;chave&gt;</code> para autenticar chamadas à API.</p>
        <div className="flex items-center gap-2 bg-[#f8fafd] rounded-lg px-3 py-2 font-mono text-xs text-[#334155] overflow-x-auto">
          <span className="flex-1">{apiKey}</span>
          <button onClick={() => copy(apiKey, "apikey")} className="text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer flex-shrink-0 p-1">
            {copied === "apikey" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          </button>
        </div>
        <p className="text-xs text-amber-700">⚠ Guarde esta chave em lugar seguro. Ela não será exibida novamente.</p>
      </div>

      {/* Endpoints disponíveis */}
      <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#e8edf5]">
          <p className="text-xs font-bold uppercase tracking-widest text-[#4b5e7a]">Endpoints disponíveis</p>
        </div>
        <div className="divide-y divide-[#e8edf5]">
          {[
            { method: "GET", path: "/api/v1/unidades", desc: "Lista todas as unidades da rede" },
            { method: "GET", path: "/api/v1/lancamentos", desc: "Lista lançamentos financeiros (filtros: ?tenantId=&mes=)" },
            { method: "POST", path: "/api/v1/lancamentos", desc: "Cria novo lançamento financeiro" },
            { method: "GET", path: "/api/v1/indicadores", desc: "Retorna KPIs consolidados" },
            { method: "GET", path: "/api/v1/relatorio/financeiro", desc: "Gera relatório financeiro em JSON" },
          ].map((ep) => (
            <div key={ep.path} className="px-4 py-3 flex items-center gap-3">
              <span className={`text-xs font-bold px-2 py-0.5 rounded flex-shrink-0 ${ep.method === "GET" ? "bg-[#dbeafe] text-[#2563eb]" : "bg-[#d1fae5] text-emerald-600"}`}>
                {ep.method}
              </span>
              <code className="text-xs text-[#334155] font-mono flex-1">{ep.path}</code>
              <span className="text-xs text-[#4b5e7a] hidden md:block">{ep.desc}</span>
              <button onClick={() => copy(ep.path, ep.path)} className="p-1 text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer flex-shrink-0">
                {copied === ep.path ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Webhooks */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#2563eb]" />
            <p className="text-sm font-bold text-[#0f2240]">Webhooks</p>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1 text-xs font-bold bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] px-3 py-1.5 rounded-lg cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar
          </button>
        </div>

        {showForm && (
          <div className="bg-white border border-[#e8edf5] rounded-xl p-4 space-y-3 mb-3">
            <div className="grid grid-cols-2 gap-3">
              <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Nome do webhook" className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
              <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://seu-sistema.com/webhook" type="url" className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
            </div>
            <div>
              <p className="text-xs text-[#4b5e7a] mb-2">Eventos que disparam este webhook:</p>
              <div className="flex flex-wrap gap-2">
                {EVENTOS.map((e) => (
                  <label key={e} className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={form.eventos.includes(e)} onChange={() => toggleEvento(e)} className="accent-blue-500" />
                    <span className="text-xs text-[#334155] font-mono">{e}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={handleAdd} className="bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg cursor-pointer">Criar Webhook</button>
              <button onClick={() => setShowForm(false)} className="bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] text-sm px-4 py-2 rounded-lg cursor-pointer">Cancelar</button>
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#e8edf5] p-6 text-center text-[#4b5e7a] text-sm">
            Nenhum webhook configurado. Adicione um para receber notificações em tempo real.
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((w) => (
              <div key={w.id} className={`bg-white rounded-xl border p-3 ${w.ativo ? "border-[#e8edf5]" : "border-[#e8edf5]/50 opacity-60"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[#0f2240]">{w.nome}</p>
                      {w.ativo && <span className="text-xs text-emerald-600">● Ativo</span>}
                    </div>
                    <code className="text-xs text-[#4b5e7a] truncate block">{w.url}</code>
                    {w.eventos.length > 0 && (
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {w.eventos.slice(0, 4).map((e) => <span key={e} className="text-xs bg-[#f8fafd] text-[#4b5e7a] px-1.5 py-0.5 rounded font-mono">{e}</span>)}
                        {w.eventos.length > 4 && <span className="text-xs text-[#4b5e7a]">+{w.eventos.length - 4}</span>}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <button onClick={() => copy(w.secret || "", `secret_${w.id}`)} className="p-1.5 text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer" title="Copiar secret">
                      {copied === `secret_${w.id}` ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Key className="h-3.5 w-3.5" />}
                    </button>
                    <button onClick={() => handleToggle(w.id)} className="text-xs px-2 py-1 rounded bg-[#f8fafd] hover:bg-[#e8edf5] text-[#334155] cursor-pointer">
                      {w.ativo ? "Pausar" : "Ativar"}
                    </button>
                    <button onClick={() => handleDelete(w.id)} className="p-1.5 text-[#4b5e7a] hover:text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
