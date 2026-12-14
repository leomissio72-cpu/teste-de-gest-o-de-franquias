import React, { useState, useMemo } from "react";
import { ArtigoConhecimento } from "../../types";
import { Plus, Search, BookOpen, Tag, ThumbsUp, ChevronLeft, Trash2 } from "lucide-react";

interface Props {
  artigos: ArtigoConhecimento[];
  currentUserId: string;
  currentUserName: string;
  onSave: (artigos: ArtigoConhecimento[]) => void;
}

function newId() { return `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`; }

const CATEGORIAS = ["Financeiro", "Operacional", "RH", "Marketing", "TI", "Jurídico", "Outros"];

export const BaseConhecimentoScreen: React.FC<Props> = ({ artigos, currentUserId, currentUserName, onSave }) => {
  const [items, setItems] = useState<ArtigoConhecimento[]>(artigos);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ titulo: "", conteudo: "", categoria: "Operacional", tags: "" });

  const filtered = useMemo(() => {
    return items
      .filter((a) => a.publicado !== false)
      .filter((a) => !catFilter || a.categoria === catFilter)
      .filter((a) => !search || a.titulo.toLowerCase().includes(search.toLowerCase()) || a.conteudo.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => (b.curtidas || 0) - (a.curtidas || 0));
  }, [items, search, catFilter]);

  const selectedArtigo = items.find((a) => a.id === selected);

  function handleNew() {
    if (!form.titulo || !form.conteudo) return;
    const novo: ArtigoConhecimento = {
      id: newId(),
      titulo: form.titulo,
      conteudo: form.conteudo,
      categoria: form.categoria,
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
      autorId: currentUserId,
      autorNome: currentUserName,
      criadoEm: new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
      curtidas: 0,
      visualizacoes: 0,
      publicado: true,
    };
    const updated = [novo, ...items];
    setItems(updated);
    onSave(updated);
    setForm({ titulo: "", conteudo: "", categoria: "Operacional", tags: "" });
    setShowForm(false);
    setSelected(novo.id);
  }

  function handleDelete(id: string) {
    const updated = items.filter((a) => a.id !== id);
    setItems(updated);
    onSave(updated);
    if (selected === id) setSelected(null);
  }

  function handleLike(id: string) {
    const updated = items.map((a) => a.id === id ? { ...a, curtidas: (a.curtidas || 0) + 1 } : a);
    setItems(updated);
    onSave(updated);
  }

  function handleView(id: string) {
    setSelected(id);
    const updated = items.map((a) => a.id === id ? { ...a, visualizacoes: (a.visualizacoes || 0) + 1 } : a);
    setItems(updated);
    onSave(updated);
  }

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Gestão Operacional</p>
          <h2 className="text-xl font-extrabold text-[#0f2240]">Base de Conhecimento</h2>
          <p className="text-sm text-[#4b5e7a] mt-1">Artigos, processos e manuais para toda a rede</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Novo Artigo
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-[#e8edf5] rounded-xl p-4 space-y-3">
          <p className="text-sm font-bold text-[#0f2240]">Novo Artigo</p>
          <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Título do artigo" className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]">
              {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
            </select>
            <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="Tags (separadas por vírgula)" className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]" />
          </div>
          <textarea value={form.conteudo} onChange={(e) => setForm({ ...form, conteudo: e.target.value })} rows={6} placeholder="Conteúdo do artigo..." className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da] resize-none" />
          <div className="flex gap-2">
            <button onClick={handleNew} className="bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] text-sm font-bold px-4 py-2 rounded-lg cursor-pointer">Publicar</button>
            <button onClick={() => setShowForm(false)} className="bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] text-sm px-4 py-2 rounded-lg cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      {selectedArtigo ? (
        <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#e8edf5] flex items-center justify-between">
            <button onClick={() => setSelected(null)} className="flex items-center gap-1 text-xs text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer">
              <ChevronLeft className="h-3 w-3" /> Voltar
            </button>
            <div className="flex gap-2">
              <button onClick={() => handleLike(selectedArtigo.id)} className="flex items-center gap-1 text-xs text-[#4b5e7a] hover:text-[#2563eb] cursor-pointer">
                <ThumbsUp className="h-3.5 w-3.5" /> {selectedArtigo.curtidas || 0}
              </button>
              <button onClick={() => handleDelete(selectedArtigo.id)} className="text-[#4b5e7a] hover:text-red-600 cursor-pointer p-1">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="p-5">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs bg-[#eff6ff] text-[#1d4ed8] border border-blue-200 px-2 py-0.5 rounded-full">{selectedArtigo.categoria}</span>
              {(selectedArtigo.tags || []).map((t) => <span key={t} className="text-xs text-[#4b5e7a]">#{t}</span>)}
            </div>
            <h3 className="text-lg font-bold text-[#0f2240] mb-1">{selectedArtigo.titulo}</h3>
            <p className="text-xs text-[#4b5e7a] mb-4">por {selectedArtigo.autorNome} · {new Date(selectedArtigo.criadoEm).toLocaleDateString("pt-BR")}</p>
            <div className="text-sm text-[#334155] whitespace-pre-wrap leading-relaxed">{selectedArtigo.conteudo}</div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-3 flex-wrap">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4b5e7a]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar artigos..."
                className="w-full bg-white border border-[#e8edf5] rounded-lg pl-9 pr-3 py-2 text-sm text-[#0f2240] focus:outline-none focus:border-[#3c63da]"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#0f2240] focus:outline-none focus:border-[#3c63da]"
            >
              <option value="">Todas as categorias</option>
              {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#e8edf5] p-8 text-center text-[#4b5e7a] text-sm">
              <BookOpen className="h-8 w-8 mx-auto mb-3 opacity-40" />
              {search || catFilter ? "Nenhum artigo encontrado para esta busca." : "Nenhum artigo publicado. Clique em 'Novo Artigo' para começar."}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {filtered.map((a) => (
                <div
                  key={a.id}
                  onClick={() => handleView(a.id)}
                  className="bg-white rounded-xl border border-[#e8edf5] hover:border-blue-600 p-4 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-xs bg-[#eff6ff] text-[#1d4ed8] border border-blue-200 px-2 py-0.5 rounded-full">{a.categoria}</span>
                    <div className="flex items-center gap-2 text-xs text-[#4b5e7a]">
                      <span className="flex items-center gap-1"><ThumbsUp className="h-3 w-3" />{a.curtidas || 0}</span>
                    </div>
                  </div>
                  <p className="text-sm font-bold text-[#0f2240] mb-1">{a.titulo}</p>
                  <p className="text-xs text-[#4b5e7a] line-clamp-2">{a.conteudo}</p>
                  {(a.tags || []).length > 0 && (
                    <div className="flex gap-1 mt-2 flex-wrap">
                      {a.tags.slice(0, 3).map((t) => (
                        <span key={t} className="text-xs text-[#4b5e7a] flex items-center gap-0.5"><Tag className="h-2.5 w-2.5" />{t}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
