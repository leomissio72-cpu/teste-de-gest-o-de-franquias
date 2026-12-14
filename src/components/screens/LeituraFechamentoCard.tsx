import { TextoDeArquivo, extrairTextoArquivo } from "../TextoDeArquivo";
import React, { useRef, useState } from "react";
import toast from "react-hot-toast";
import { Bot, ImagePlus, Sparkles, X } from "lucide-react";
import { lerFechamentoIA } from "../../api";
import { compararLeituras, juntarLeituras, leituraDeUmCampo, lerTextoFechamento, type ComparacaoCampo, type LeituraFechamento } from "../../utils/leituraFechamento";
import { reduzirImagem } from "../../utils/imagem";

const NOMES: Record<string, string> = { dinheiro: "Dinheiro", pix: "PIX", debito: "Débito", credito: "Crédito", voucher: "Voucher", delivery: "Delivery", outros: "Outros" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mostrar = (c: ComparacaoCampo, v: number | string | undefined) => (c.id === "data" ? (v ? String(v).split("-").reverse().join("/") : "—") : v == null || v === "" ? "—" : brl(Number(v) || 0));
const paraIA = (r: Awaited<ReturnType<typeof lerFechamentoIA>>): LeituraFechamento => ({ data: r.data || undefined, valores: r.valores, totalPdv: r.totalPdv || undefined, fundoInicial: r.fundoInicial || undefined, sangria: r.sangria || undefined, observacao: r.observacao || undefined, avisos: r.avisos, modelo: r.modelo });

type Pedido = { texto: string; imagens: Array<{ mime: string; base64: string }>; primeiro?: string; final: LeituraFechamento; local: LeituraFechamento | null };
type SegundoAgente = { lendo: boolean; modelo?: string; erro?: string; comparacao?: ComparacaoCampo[]; usados: string[] };

/**
 * Anexar cupom do PDV, relatório da maquininha ou extrato (foto/PDF) e/ou colar a mensagem do dono: a IA preenche, a pessoa confere.
 * IA Teste de Gestão de Franquias com dois agentes: depois que o 1º agente preenche, um 2º agente (outra IA) relê os mesmos documentos e a tela mostra
 * onde os dois divergem; a pessoa escolhe o valor.
 */
export const LeituraFechamentoCard: React.FC<{ tenantId: string; onAplicar: (l: LeituraFechamento) => void }> = ({ tenantId, onAplicar }) => {
  const [aberto, setAberto] = useState(true);
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [lendo, setLendo] = useState(false);
  const [resultado, setResultado] = useState<LeituraFechamento | null>(null);
  const [segundo, setSegundo] = useState<SegundoAgente | null>(null);
  const ultimoPedido = useRef<Pedido | null>(null);
  const rodada = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  // 2º agente: outra IA lê os mesmos documentos, sem ver a 1ª leitura; a mensagem do dono vale igual para os dois.
  const conferirComSegundo = async (p: Pedido) => {
    const minha = ++rodada.current;
    setSegundo({ lendo: true, usados: [] });
    try {
      const r = await lerFechamentoIA({ texto: p.texto, imagens: p.imagens, tenantId, segundoAgente: true, primeiro: p.primeiro });
      if (minha !== rodada.current) return;
      const final2 = juntarLeituras(paraIA(r), p.local);
      setSegundo({ lendo: false, modelo: r.modelo, comparacao: compararLeituras(p.final, final2), usados: [] });
    } catch (e: any) {
      if (minha !== rodada.current) return;
      setSegundo({ lendo: false, erro: e?.message || "O segundo agente não respondeu agora.", usados: [] });
    }
  };

  const ler = async () => {
    if (!arquivos.length && texto.trim().length < 10) { toast.error("Anexe uma foto ou cole a mensagem do fechamento."); return; }
    setLendo(true); setResultado(null); setSegundo(null); rodada.current++;
    try {
      const fotos = arquivos.filter((f) => f.type.startsWith("image/"));
      let textoExtra = "";
      for (const f of arquivos.filter(x => !fotos.includes(x))) textoExtra += "\n" + await extrairTextoArquivo(f, tenantId);
      const combinado = [texto.trim(), textoExtra.trim()].filter(Boolean).join("\n");
      const local = combinado ? lerTextoFechamento(combinado) : null;
      const achouLocal = local && (Object.keys(local.valores).length > 0);
      let ia: LeituraFechamento | null = null; let aviso = "";
      let imagens: Array<{ mime: string; base64: string }> = [];
      if (fotos.length || !achouLocal) {
        try {
          if (fotos.length > 3) throw new Error("Escolha até três fotos para preencher o fechamento de uma vez.");
          imagens = await Promise.all(fotos.slice(0, 3).map((f) => reduzirImagem(f)));
          const r = await lerFechamentoIA({ texto: `${texto}${textoExtra}`.trim(), imagens, tenantId });
          ia = paraIA(r);
        } catch (e: any) {
          aviso = e?.message || "A IA não conseguiu ler agora.";
          if (!achouLocal) throw e;
        }
      }
      const final = juntarLeituras(ia, local);
      if (aviso) final.avisos.unshift(`${aviso} Preenchi só com o texto.`);
      if (!Object.keys(final.valores).length && !final.fundoInicial && !final.sangria) throw new Error("Não achei valores. Tente uma foto mais nítida ou confira o texto.");
      setResultado(final); onAplicar(final);
      toast.success("Preenchido. Confira os valores antes de salvar.");
      // A leitura veio da IA: o 2º agente confere em seguida (a pessoa já pode ir conferindo o formulário).
      if (ia) {
        ultimoPedido.current = { texto: `${texto}${textoExtra}`.trim(), imagens, primeiro: ia.modelo, final, local };
        void conferirComSegundo(ultimoPedido.current);
      }
    } catch (e: any) { toast.error(/^(Escolha|Divida|Envie|Não |A IA|A leitura|Limite|Gemini |Groq |Cohere |Mistral |Claude )/.test(e?.message || "") && !/[{}<>]/.test(e.message) ? e.message : "Não consegui ler o documento. Confira se ele abre ou tente uma imagem mais nítida."); }
    finally { setLendo(false); }
  };

  const usarDoSegundo = (c: ComparacaoCampo) => {
    onAplicar(leituraDeUmCampo(c.id, c.segundo));
    setSegundo((s) => (s ? { ...s, usados: [...s.usados, c.id] } : s));
    toast.success(`${c.nome}: usei o valor do 2º agente.`);
  };
  const divergentes = segundo?.comparacao?.filter((c) => !c.igual) || [];
  const iguais = (segundo?.comparacao?.length || 0) - divergentes.length;

  return (
    <div className="rounded-xl border border-[#cfd8e8] bg-[#f5f8ff] p-3" aria-label="Preencher com a IA">
      <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full items-center justify-between gap-2 text-left text-xs font-extrabold text-[#152238]" aria-expanded={aberto}>
        <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-[#3c63da]" />Enviar foto ou arquivo e preencher com a IA Teste de Gestão de Franquias</span><span>{aberto ? "▲" : "▼"}</span>
      </button>
      {aberto && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-[#4b5e7a]">Anexe o cupom do PDV, o relatório da maquininha ou o extrato (foto ou PDF) e/ou cole a mensagem do dono. A IA preenche os campos e um <b>segundo agente</b> confere a leitura; <b>nada é salvo até você conferir e clicar em Salvar</b>.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={input} type="file" accept="image/*,application/pdf,.txt,.csv,.docx" multiple className="hidden" onChange={(e) => { setArquivos([...arquivos, ...Array.from(e.target.files || [])].slice(0, 4)); e.target.value = ""; }} />
            <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#cfd8e8] bg-white px-3 py-2 text-xs font-bold text-[#3c63da]"><ImagePlus className="h-4 w-4" />Anexar arquivo</button>
            {arquivos.map((f, i) => <span key={i} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-[#152238]">{f.name.slice(0, 24)}<button type="button" onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))} aria-label={`Tirar ${f.name}`}><X className="h-3 w-3" /></button></span>)}
          </div>
          {arquivos.length > 0 && <TextoDeArquivo key={arquivos.map(f => f.name + f.size + f.lastModified).join("|")} arquivos={arquivos} tenantId={tenantId} />}
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} maxLength={6000} aria-label="Mensagem do dono com os valores" placeholder={"Cole aqui a mensagem do dono, por exemplo:\nTotal: 4.717,09\nIfood: 1.225,87\nSalão: 2.170,85\nDinheiro: 9,90\nPix: 794,86\nCrédito: 774,73\nDébito: 591,36"} className="w-full rounded-lg border border-[#cfd8e8] bg-white px-3 py-2 text-xs" />
          <button type="button" disabled={lendo} onClick={() => void ler()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#3c63da] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"><Sparkles className="h-4 w-4" />{lendo ? "Lendo…" : "Ler e preencher"}</button>
          {resultado && (
            <div className="space-y-1.5 rounded-lg bg-white p-3 text-xs" role="status">
              <p className="font-bold text-[#152238]">Preenchido nos campos{resultado.data ? ` (dia ${resultado.data.split("-").reverse().join("/")})` : ""}{resultado.modelo ? ` pelo 1º agente (${resultado.modelo})` : ""} — confira:</p>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[#4b5e7a] sm:grid-cols-3">
                {Object.entries(resultado.valores).map(([k, v]) => <li key={k}>{NOMES[k] || k}: <b>{brl(v || 0)}</b></li>)}
                {resultado.totalPdv != null && <li>Total do PDV: <b>{brl(resultado.totalPdv)}</b></li>}
                {resultado.fundoInicial != null && <li>Troco de abertura: <b>{brl(resultado.fundoInicial)}</b></li>}
                {resultado.sangria != null && <li>Sangria: <b>{brl(resultado.sangria)}</b></li>}
              </ul>
              {resultado.avisos.map((a, i) => <p key={i} className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">⚠ {a}</p>)}
              {segundo && (
                <div className="mt-2 space-y-1.5 rounded-lg border border-[#e5eaf1] bg-[#f8fafd] p-2" aria-label="Conferência do segundo agente">
                  <p className="flex items-center gap-1.5 font-bold text-[#152238]"><Bot className="h-3.5 w-3.5 text-[#3c63da]" />IA Teste de Gestão de Franquias — conferência do 2º agente{segundo.modelo ? ` (${segundo.modelo})` : ""}</p>
                  {segundo.lendo && <p className="text-[11px] text-[#69778c]">O 2º agente está relendo os mesmos documentos para conferir… você já pode ir conferindo o formulário.</p>}
                  {segundo.erro && <p className="flex flex-wrap items-center gap-2 rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-700">{segundo.erro}{ultimoPedido.current && !/precisa de mais uma IA/.test(segundo.erro) && <button type="button" onClick={() => ultimoPedido.current && void conferirComSegundo(ultimoPedido.current)} className="font-bold text-[#3c63da] underline">Tentar de novo</button>}</p>}
                  {segundo.comparacao && (divergentes.length === 0
                    ? <p className="rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">✓ Os dois agentes leram os mesmos valores ({iguais} campo{iguais === 1 ? "" : "s"}).</p>
                    : <>
                      <p className="text-[11px] text-amber-900">⚠ Os agentes divergem em {divergentes.length} campo(s){iguais ? ` (${iguais} iguais)` : ""}. No formulário ficou o valor do 1º agente; escolha o certo olhando o documento.</p>
                      <table className="w-full text-[11px]">
                        <thead className="text-left text-[10px] uppercase text-[#69778c]"><tr><th className="py-1">Campo</th><th className="py-1 text-right">1º agente{resultado.modelo ? ` (${resultado.modelo})` : ""}</th><th className="py-1 text-right">2º agente{segundo.modelo ? ` (${segundo.modelo})` : ""}</th><th /></tr></thead>
                        <tbody className="divide-y divide-[#eef2f8]">
                          {divergentes.map((c) => (
                            <tr key={c.id}>
                              <td className="py-1 font-semibold text-[#152238]">{c.nome}</td>
                              <td className="py-1 text-right tabular-nums">{mostrar(c, c.primeiro)}</td>
                              <td className="py-1 text-right font-bold tabular-nums text-amber-800">{mostrar(c, c.segundo)}</td>
                              <td className="py-1 pl-2 text-right">{segundo.usados.includes(c.id) ? <span className="text-emerald-700">usado ✓</span> : <button type="button" onClick={() => usarDoSegundo(c)} className="rounded border border-[#cfd8e8] bg-white px-1.5 py-0.5 font-bold text-[#3c63da]" aria-label={`Usar o valor do 2º agente em ${c.nome}`}>usar este</button>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>)}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
