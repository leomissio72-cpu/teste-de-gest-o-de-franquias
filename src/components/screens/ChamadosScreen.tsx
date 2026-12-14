import React, { useState } from "react";
import { Chamado, ChamadoStatus, ChamadoPrioridade, ChamadoMensagem } from "../../types";
import { Plus, MessageSquare, Clock, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";

interface Props {
  chamados: Chamado[];
  currentUserId: string;
  currentUserName: string;
  onSave: (chamados: Chamado[]) => void;
}

function newId() { return `ch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`; }

const STATUS_LABEL: Record<ChamadoStatus, string> = {
  aberto: "Aberto", em_andamento: "Em andamento", aguardando: "Aguardando", resolvido: "Resolvido", fechado: "Fechado",
};
const STATUS_COLOR: Record<ChamadoStatus, string> = {
  aberto: "bg-[#eff6ff] text-[#1d4ed8] border-blue-200",
  em_andamento: "bg-amber-50 text-amber-800 border-amber-200",
  aguardando: "bg-purple-50 text-purple-700 border-purple-200",
  resolvido: "bg-emerald-50 text-emerald-700 border-emerald-200",
  fechado: "bg-[#f8fafd] text-[#4b5e7a] border-[#e8edf5]",
};
const PRIORIDADE_COLOR: Record<ChamadoPrioridade, string> = {
  baixa: "text-[#4b5e7a]", media: "text-[#2563eb]", alta: "text-amber-700", critica: "text-red-600", urgente: "text-red-600",
};

export const ChamadosScreen: React.FC<Props> = ({ chamados, currentUserId, currentUserName, onSave }) => {
  const [items, setItems] = useState<Chamado[]>(chamados);
  const [selected, setSelected] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [form, setForm] = useState({ titulo: "", descricao: "", categoria: "", prioridade: "media" as ChamadoPrioridade });
  const [filterStatus, setFilterStatus] = useState<ChamadoStatus | "todos">("todos");

  function handleNew() {
    if (!form.titulo || !form.descricao) return;
    const novo: Chamado = {
      id: newId(),
      titulo: form.titulo,
      descricao: form.descricao,
      categoria: form.categoria,
      prioridade: form.prioridade,
      status: "aberto",
      autorId: currentUserId,
      autorNome: currentUserName,
      criadoEm: new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
      mensagens: [],
    };
    const updated = [novo, ...items];
    setItems(updated);
    onSave(updated);
    setForm({ titulo: "", descricao: "", categoria: "", prioridade: "media" });
    setShowForm(false);
    setSelected(novo.id);
  }

  function handleReply() {
    if (!replyText.trim() || !selected) return;
    const msg: ChamadoMensagem = {
      id: newId(), autorId: currentUserId, autorNome: currentUserName,
      texto: replyText.trim(), criadoEm: new Date().toISOString(),
    };
    const updated = items.map((c) =>
      c.id === selected ? { ...c, mensagens: [...(c.mensagens || []), msg], atualizadoEm: new Date().toISOString() } : c
    );
    setItems(updated);
    onSave(updated);
    setReplyText("");
  }

  function handleStatus(id: string, status: ChamadoStatus) {
    const updated = items.map((c) => c.id === id ? { ...c, status, atualizadoEm: new Date().toISOString() } : c);
    setItems(updated);
    onSave(updated);
  }

  const filtered = filterStatus === "todos" ? items : items.filter((c) => c.status === filterStatus);
  const selectedChamado = items.find((c) => c.id === selected);

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Gestão Operacional</p>
          <h2 className="text-xl font-extrabold text-[#0f2240]">Chamados de Suporte</h2>
          <p className="text-sm text-[#4b5e7a] mt-1">Abertura e acompanhamento de chamados internos</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Novo Chamado
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-[#e8edf5] rounded-xl p-4 space-y-3">
          <p className="text-sm font-bold text-[#0f2240]">Abrir Novo Chamado</p>
          <input
            value={form.titulo}
            onChange={(e) => setForm({ ...form, titulo: e.target.value })}
            placeholder="Título do chamado"
            className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
          />
          <textarea
            value={form.descricao}
            onChange={(e) => setForm({ ...form, descricao: e.target.value })}
            placeholder="Descreva o problema ou solicitação..."
            rows={3}
            className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] resize-none"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              value={form.categoria}
              onChange={(e) => setForm({ ...form, categoria: e.target.value })}
              placeholder="Categoria (ex: Financeiro)"
              className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
            />
            <select
              value={form.prioridade}
              onChange={(e) => setForm({ ...form, prioridade: e.target.value as ChamadoPrioridade })}
              className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
            >
              <option value="baixa">Prioridade Baixa</option>
              <option value="media">Prioridade Média</option>
              <option value="alta">Prioridade Alta</option>
              <option value="urgente">Urgente</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button onClick={handleNew} className="bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg cursor-pointer">Abrir Chamado</button>
            <button onClick={() => setShowForm(false)} className="bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] text-sm px-4 py-2 rounded-lg cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        {(["todos", "aberto", "em_andamento", "aguardando", "resolvido"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer border ${
              filterStatus === s ? "bg-[#2563eb] border-blue-500 text-[#0f2240]" : "bg-white border-[#e8edf5] text-[#4b5e7a] hover:text-[#0f2240]"
            }`}
          >
            {s === "todos" ? "Todos" : STATUS_LABEL[s]} ({s === "todos" ? items.length : items.filter((c) => c.status === s).length})
          </button>
        ))}
      </div>

      <div className="grid md:grid-cols-5 gap-4">
        <div className="md:col-span-2 space-y-2">
          {filtered.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#e8edf5] p-6 text-center text-[#4b5e7a] text-sm">
              Nenhum chamado encontrado.
            </div>
          ) : filtered.map((c) => (
            <div
              key={c.id}
              onClick={() => setSelected(c.id)}
              className={`bg-white rounded-xl border p-3 cursor-pointer transition-colors ${
                selected === c.id ? "border-blue-500" : "border-[#e8edf5] hover:border-[#cbd5e1]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-[#0f2240] leading-snug">{c.titulo}</p>
                <span className={`text-xs px-2 py-0.5 rounded-full border flex-shrink-0 ${STATUS_COLOR[c.status]}`}>
                  {STATUS_LABEL[c.status]}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <span className={`text-xs font-semibold ${PRIORIDADE_COLOR[c.prioridade]}`}>● {c.prioridade}</span>
                {c.categoria && <span className="text-xs text-[#4b5e7a]">{c.categoria}</span>}
                <span className="text-xs text-[#4b5e7a] ml-auto">{new Date(c.criadoEm).toLocaleDateString("pt-BR")}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="md:col-span-3">
          {selectedChamado ? (
            <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden h-full flex flex-col">
              <div className="px-4 py-3 border-b border-[#e8edf5]">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-[#0f2240]">{selectedChamado.titulo}</p>
                  <select
                    value={selectedChamado.status}
                    onChange={(e) => handleStatus(selectedChamado.id, e.target.value as ChamadoStatus)}
                    className="text-xs bg-[#f8fafd] border border-[#e8edf5] rounded-lg px-2 py-1 text-[#0f2240] focus:outline-none cursor-pointer"
                  >
                    {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <p className="text-xs text-[#4b5e7a] mt-1">por {selectedChamado.autorNome} · {new Date(selectedChamado.criadoEm).toLocaleDateString("pt-BR")}</p>
              </div>
              <div className="p-4 border-b border-[#e8edf5]">
                <p className="text-sm text-[#334155]">{selectedChamado.descricao}</p>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-64">
                {(selectedChamado.mensagens || []).map((m) => (
                  <div key={m.id} className={`flex gap-2 ${m.autorId === currentUserId ? "flex-row-reverse" : ""}`}>
                    <div className={`max-w-xs rounded-xl px-3 py-2 text-sm ${m.autorId === currentUserId ? "bg-[#2563eb] text-[#0f2240]" : "bg-[#f8fafd] text-[#1e293b]"}`}>
                      <p className="text-xs font-semibold mb-1 opacity-70">{m.autorNome}</p>
                      <p>{m.texto}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="p-3 border-t border-[#e8edf5] flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleReply()}
                  placeholder="Responder..."
                  className="flex-1 bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
                />
                <button onClick={handleReply} className="bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] px-3 py-2 rounded-lg text-sm font-bold cursor-pointer">
                  <MessageSquare className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-[#e8edf5] p-8 text-center text-[#4b5e7a] text-sm">
              Selecione um chamado para ver detalhes
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
