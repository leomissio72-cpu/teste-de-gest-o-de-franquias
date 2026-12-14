import React, { useState } from "react";
import { AtaReuniao } from "../../types";
import { Plus, FileText, Calendar, Users, ChevronDown, ChevronUp, Trash2 } from "lucide-react";

interface Props {
  atas: AtaReuniao[];
  currentUserId: string;
  currentUserName: string;
  tenantId: string;
  onSave: (atas: AtaReuniao[]) => void;
}

function newId() { return `ata_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`; }
function toArray(v: string | string[] | undefined): string[] {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}

export const AtasReuniaoScreen: React.FC<Props> = ({ atas, currentUserId, currentUserName, tenantId, onSave }) => {
  const [items, setItems] = useState<AtaReuniao[]>(atas);
  const [showForm, setShowForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [form, setForm] = useState({
    titulo: "", data: new Date().toISOString().slice(0, 10),
    participantes: "", pauta: "", decisoes: "", acoesText: "",
  });

  function handleNew() {
    if (!form.titulo || !form.data) return;
    const nova: AtaReuniao = {
      id: newId(),
      unidadeId: tenantId,
      titulo: form.titulo,
      data: form.data,
      participantes: form.participantes.split(",").map((s) => s.trim()).filter(Boolean),
      pauta: form.pauta,
      decisoes: form.decisoes,
      acoes: form.acoesText
        ? form.acoesText.split("\n").filter(Boolean).map((line, i) => ({
            id: `acao_${i}`, descricao: line.trim(), responsavel: "", prazo: "", concluida: false,
          }))
        : [],
      autorNome: currentUserName,
      criadoPor: currentUserName,
      tenantId,
      criadoEm: new Date().toISOString(),
    };
    const updated = [nova, ...items];
    setItems(updated);
    onSave(updated);
    setForm({ titulo: "", data: new Date().toISOString().slice(0, 10), participantes: "", pauta: "", decisoes: "", acoesText: "" });
    setShowForm(false);
    setExpanded(nova.id);
  }

  function handleDelete(id: string) {
    const updated = items.filter((a) => a.id !== id);
    setItems(updated);
    onSave(updated);
  }

  function toggleAcao(ataId: string, acaoId: string) {
    const updated = items.map((a) => {
      if (a.id !== ataId) return a;
      return { ...a, acoes: a.acoes.map((ac) => ac.id === acaoId ? { ...ac, concluida: !ac.concluida } : ac) };
    });
    setItems(updated);
    onSave(updated);
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Gestão Operacional</p>
          <h2 className="text-xl font-extrabold text-[#0f2240]">Atas de Reunião</h2>
          <p className="text-sm text-[#4b5e7a] mt-1">Registro de reuniões, decisões e ações por unidade</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Nova Ata
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-[#e8edf5] rounded-xl p-4 space-y-3">
          <p className="text-sm font-bold text-[#0f2240]">Nova Ata de Reunião</p>
          <div className="grid md:grid-cols-2 gap-3">
            <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Título da reunião" className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
            <input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
          </div>
          <input value={form.participantes} onChange={(e) => setForm({ ...form, participantes: e.target.value })} placeholder="Participantes (separados por vírgula)" className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#4b5e7a] block mb-1">Pauta</label>
              <textarea value={form.pauta} onChange={(e) => setForm({ ...form, pauta: e.target.value })} rows={3} placeholder="Assuntos discutidos..." className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] resize-none" />
            </div>
            <div>
              <label className="text-xs text-[#4b5e7a] block mb-1">Decisões</label>
              <textarea value={form.decisoes} onChange={(e) => setForm({ ...form, decisoes: e.target.value })} rows={3} placeholder="Decisões tomadas..." className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] resize-none" />
            </div>
          </div>
          <div>
            <label className="text-xs text-[#4b5e7a] block mb-1">Ações (uma por linha)</label>
            <textarea value={form.acoesText} onChange={(e) => setForm({ ...form, acoesText: e.target.value })} rows={3} placeholder="Tarefa a fazer&#10;Outra tarefa..." className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] resize-none" />
          </div>
          <div className="flex gap-2">
            <button onClick={handleNew} className="bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg cursor-pointer">Salvar Ata</button>
            <button onClick={() => setShowForm(false)} className="bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] text-sm px-4 py-2 rounded-lg cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#e8edf5] p-8 text-center text-[#4b5e7a] text-sm">
          <FileText className="h-8 w-8 mx-auto mb-3 opacity-40" />
          Nenhuma ata registrada ainda. Clique em "Nova Ata" para começar.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((ata) => (
            <div key={ata.id} className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
              <div
                className="px-4 py-3 flex items-center justify-between cursor-pointer"
                onClick={() => setExpanded(expanded === ata.id ? null : ata.id)}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="h-4 w-4 text-[#2563eb] flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0f2240] truncate">{ata.titulo}</p>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="text-xs text-[#4b5e7a] flex items-center gap-1">
                        <Calendar className="h-3 w-3" />{new Date(ata.data + "T00:00:00").toLocaleDateString("pt-BR")}
                      </span>
                      {toArray(ata.participantes).length > 0 && (
                        <span className="text-xs text-[#4b5e7a] flex items-center gap-1">
                          <Users className="h-3 w-3" />{toArray(ata.participantes).length} participantes
                        </span>
                      )}
                      {ata.acoes?.length > 0 && (
                        <span className="text-xs text-[#4b5e7a]">
                          {ata.acoes.filter((a) => a.concluida).length}/{ata.acoes.length} ações
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); handleDelete(ata.id); }} className="p-1 text-[#4b5e7a] hover:text-red-600 cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  {expanded === ata.id ? <ChevronUp className="h-4 w-4 text-[#4b5e7a]" /> : <ChevronDown className="h-4 w-4 text-[#4b5e7a]" />}
                </div>
              </div>
              {expanded === ata.id && (
                <div className="border-t border-[#e8edf5] p-4 space-y-4">
                  {toArray(ata.participantes).length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-[#4b5e7a] uppercase tracking-wide mb-2">Participantes</p>
                      <div className="flex flex-wrap gap-2">
                        {toArray(ata.participantes).map((p) => (
                          <span key={p} className="text-xs bg-[#f8fafd] text-[#334155] px-2 py-1 rounded-full">{p}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {ata.pauta && (
                    <div>
                      <p className="text-xs font-bold text-[#4b5e7a] uppercase tracking-wide mb-1">Pauta</p>
                      <p className="text-sm text-[#334155] whitespace-pre-wrap">{ata.pauta}</p>
                    </div>
                  )}
                  {ata.decisoes && (
                    <div>
                      <p className="text-xs font-bold text-[#4b5e7a] uppercase tracking-wide mb-1">Decisões</p>
                      <p className="text-sm text-[#334155] whitespace-pre-wrap">{ata.decisoes}</p>
                    </div>
                  )}
                  {ata.acoes?.length > 0 && (
                    <div>
                      <p className="text-xs font-bold text-[#4b5e7a] uppercase tracking-wide mb-2">Ações</p>
                      <div className="space-y-2">
                        {ata.acoes.map((ac) => (
                          <div key={ac.id} className="flex items-center gap-3">
                            <button
                              onClick={() => toggleAcao(ata.id, ac.id)}
                              className={`w-4 h-4 rounded border flex-shrink-0 cursor-pointer transition-colors ${ac.concluida ? "bg-[#2563eb] border-[#2563eb]" : "border-[#cbd5e1] bg-transparent"}`}
                            >
                              {ac.concluida && <span className="text-[#0f2240] text-xs flex items-center justify-center h-full">✓</span>}
                            </button>
                            <span className={`text-sm ${ac.concluida ? "line-through text-[#4b5e7a]" : "text-[#334155]"}`}>{ac.descricao}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
