import React, { useState } from "react";
import { RelatorioAgendado } from "../../types";
import { Plus, Calendar, Bell, Trash2, Clock, CheckCircle2 } from "lucide-react";

interface Props {
  relatorios: RelatorioAgendado[];
  onSave: (items: RelatorioAgendado[]) => void;
}

function newId() { return `rel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`; }

const TIPOS = ["financeiro", "desempenho", "inadimplencia", "fluxo_caixa", "ranking_unidades", "personalizado"] as const;
const FREQ = ["diario", "semanal", "mensal", "quinzenal"] as const;
const CANAIS = ["telegram", "email"] as const;

const TIPO_LABEL: Record<string, string> = {
  financeiro: "Relatório Financeiro",
  desempenho: "Desempenho por Unidade",
  inadimplencia: "Inadimplência",
  fluxo_caixa: "Fluxo de Caixa",
  ranking_unidades: "Ranking de Unidades",
  personalizado: "Personalizado",
};
const FREQ_LABEL: Record<string, string> = {
  diario: "Diário", semanal: "Semanal", mensal: "Mensal", quinzenal: "Quinzenal",
};

export const RelatoriosAgendadosScreen: React.FC<Props> = ({ relatorios, onSave }) => {
  const [items, setItems] = useState<RelatorioAgendado[]>(relatorios);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    nome: "", tipo: "financeiro" as typeof TIPOS[number],
    frequencia: "semanal" as typeof FREQ[number],
    horario: "08:00", diaSemana: "1", diaMes: "1",
    canais: ["telegram"] as string[], destinatarios: "",
  });

  function handleAdd() {
    if (!form.nome) return;
    const novo: RelatorioAgendado = {
      id: newId(),
      nome: form.nome,
      tipo: form.tipo,
      frequencia: form.frequencia,
      horario: form.horario,
      diaSemana: form.frequencia === "semanal" ? Number(form.diaSemana) : undefined,
      diaMes: form.frequencia === "mensal" || form.frequencia === "quinzenal" ? Number(form.diaMes) : undefined,
      canais: form.canais as any[],
      destinatarios: form.destinatarios.split(",").map((s) => s.trim()).filter(Boolean),
      ativo: true,
      criadoEm: new Date().toISOString(),
    };
    const updated = [...items, novo];
    setItems(updated);
    onSave(updated);
    setForm({ nome: "", tipo: "financeiro", frequencia: "semanal", horario: "08:00", diaSemana: "1", diaMes: "1", canais: ["telegram"], destinatarios: "" });
    setShowForm(false);
  }

  function handleToggle(id: string) {
    const updated = items.map((r) => r.id === id ? { ...r, ativo: !r.ativo } : r);
    setItems(updated);
    onSave(updated);
  }

  function handleDelete(id: string) {
    const updated = items.filter((r) => r.id !== id);
    setItems(updated);
    onSave(updated);
  }

  function toggleCanal(canal: string) {
    setForm((f) => ({
      ...f,
      canais: f.canais.includes(canal) ? f.canais.filter((c) => c !== canal) : [...f.canais, canal],
    }));
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Comunicação</p>
          <h2 className="text-xl font-extrabold text-[#0f2240]">Relatórios Agendados</h2>
          <p className="text-sm text-[#4b5e7a] mt-1">Configure envio automático de relatórios via Telegram ou e-mail</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Novo Agendamento
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-[#e8edf5] rounded-xl p-4 space-y-3">
          <p className="text-sm font-bold text-[#0f2240]">Novo Relatório Agendado</p>
          <div className="grid md:grid-cols-2 gap-3">
            <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Nome do agendamento" className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as any })} className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]">
              {TIPOS.map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <select value={form.frequencia} onChange={(e) => setForm({ ...form, frequencia: e.target.value as any })} className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]">
              {FREQ.map((f) => <option key={f} value={f}>{FREQ_LABEL[f]}</option>)}
            </select>
            <input type="time" value={form.horario} onChange={(e) => setForm({ ...form, horario: e.target.value })} className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
            {form.frequencia === "semanal" && (
              <select value={form.diaSemana} onChange={(e) => setForm({ ...form, diaSemana: e.target.value })} className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]">
                {["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"].map((d, i) => <option key={i} value={i}>{d}</option>)}
              </select>
            )}
            {(form.frequencia === "mensal" || form.frequencia === "quinzenal") && (
              <input type="number" min={1} max={28} value={form.diaMes} onChange={(e) => setForm({ ...form, diaMes: e.target.value })} placeholder="Dia do mês" className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
            )}
          </div>
          <div>
            <label className="text-xs text-[#4b5e7a] block mb-2">Canais de envio</label>
            <div className="flex gap-3">
              {CANAIS.map((c) => (
                <label key={c} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.canais.includes(c)} onChange={() => toggleCanal(c)} className="accent-blue-500" />
                  <span className="text-sm text-[#334155] capitalize">{c}</span>
                </label>
              ))}
            </div>
          </div>
          <input value={form.destinatarios} onChange={(e) => setForm({ ...form, destinatarios: e.target.value })} placeholder="Chat IDs ou e-mails (separados por vírgula)" className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
          <div className="flex gap-2">
            <button onClick={handleAdd} className="bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg cursor-pointer">Agendar</button>
            <button onClick={() => setShowForm(false)} className="bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] text-sm px-4 py-2 rounded-lg cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#e8edf5] p-8 text-center text-[#4b5e7a] text-sm">
          <Bell className="h-8 w-8 mx-auto mb-3 opacity-40" />
          Nenhum relatório agendado. Configure o envio automático para ficar sempre atualizado.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((r) => (
            <div key={r.id} className={`bg-white rounded-xl border p-4 ${r.ativo ? "border-[#e8edf5]" : "border-[#e8edf5]/50 opacity-60"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-[#0f2240]">{r.nome}</p>
                    <span className="text-xs bg-[#f8fafd] text-[#334155] px-2 py-0.5 rounded-full">{TIPO_LABEL[r.tipo]}</span>
                    {r.ativo && <span className="text-xs text-emerald-600 flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />Ativo</span>}
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                    <span className="text-xs text-[#4b5e7a] flex items-center gap-1"><Calendar className="h-3 w-3" />{FREQ_LABEL[r.frequencia]}</span>
                    <span className="text-xs text-[#4b5e7a] flex items-center gap-1"><Clock className="h-3 w-3" />{r.horario}</span>
                    {r.canais.map((c) => (
                      <span key={c} className="text-xs bg-[#eff6ff] text-[#1d4ed8] border border-blue-200 px-1.5 py-0.5 rounded">{c}</span>
                    ))}
                  </div>
                  {r.destinatarios?.length > 0 && (
                    <p className="text-xs text-[#4b5e7a] mt-1 truncate">→ {r.destinatarios.join(", ")}</p>
                  )}
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => handleToggle(r.id)} className={`text-xs px-2 py-1 rounded cursor-pointer ${r.ativo ? "bg-[#f8fafd] hover:bg-[#e8edf5] text-[#334155]" : "bg-blue-700 hover:bg-[#2563eb] text-[#0f2240]"}`}>
                    {r.ativo ? "Pausar" : "Ativar"}
                  </button>
                  <button onClick={() => handleDelete(r.id)} className="p-1.5 text-[#4b5e7a] hover:text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-[#eff6ff] border border-blue-800 rounded-xl p-4">
        <p className="text-xs text-[#4b5e7a]">
          <strong className="text-[#1d4ed8]">Dica:</strong> Configure o <strong className="text-[#0f2240]">Bot do Telegram</strong> em Comunicação → Telegram Bot antes de usar canais do Telegram.
          Os relatórios são gerados automaticamente com os dados do sistema.
        </p>
      </div>
    </div>
  );
};
