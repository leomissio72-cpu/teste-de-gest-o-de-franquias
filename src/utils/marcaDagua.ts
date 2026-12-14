/**
 * Marca d'água dos relatórios (PDF, Word e Excel). O texto fica salvo neste navegador;
 * vazio = sem marca d'água.
 */
import { NOME_SISTEMA, comNomeNovo } from "./nomeSistema";

const CHAVE = "marca_dagua_relatorios";
export const MARCA_PADRAO = `${NOME_SISTEMA} · Documento interno`;

export function lerMarcaDagua(): string {
  try {
    const v = localStorage.getItem(CHAVE);
    // Texto salvo com o nome antigo aparece com o nome novo (o que está salvo não muda).
    return v == null ? MARCA_PADRAO : comNomeNovo(v);
  } catch { return MARCA_PADRAO; }
}
export function salvarMarcaDagua(texto: string): void {
  try { localStorage.setItem(CHAVE, texto.slice(0, 80)); } catch { /* navegador sem armazenamento */ }
}

/** Texto em diagonal, bem claro, no meio de cada página do PDF. */
export function aplicarMarcaDaguaPdf(doc: any, texto = lerMarcaDagua()): void {
  if (!texto.trim()) return;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    const gs = doc.GState ? new doc.GState({ opacity: 0.07 }) : null;
    if (gs) { doc.saveGraphicsState(); doc.setGState(gs); }
    doc.setFont("helvetica", "bold").setFontSize(Math.max(28, Math.min(54, 1400 / Math.max(10, texto.length)))).setTextColor(gs ? 21 : 235, gs ? 34 : 238, gs ? 56 : 243);
    doc.text(texto, W / 2, H / 2 + 10, { align: "center", angle: 28 });
    if (gs) doc.restoreGraphicsState();
  }
}
