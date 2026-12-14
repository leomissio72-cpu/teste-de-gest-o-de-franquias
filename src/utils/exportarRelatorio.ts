import { aplicarMarcaDaguaPdf, lerMarcaDagua } from "./marcaDagua";

/**
 * Exporta qualquer relatório do sistema em PDF, Word (.docx), Excel (.xlsx) ou CSV, com o mesmo
 * visual: faixa com o nome do relatório, unidade/escopo, período, cartões de resumo e a tabela.
 */
export type TipoColuna = "texto" | "moeda" | "data" | "numero" | "percentual";
export interface ColunaRel { titulo: string; tipo?: TipoColuna; peso?: number }
export type Celula = string | number | null | undefined;
export interface ResumoRel { rotulo: string; valor: Celula; tipo?: TipoColuna; tom?: "verde" | "vermelho" | "azul" | "neutro" }
export interface RelatorioDados {
  titulo: string;
  /** Unidade, franquia ou rede. */
  escopo: string;
  periodo: string;
  filtros?: string;
  resumo: ResumoRel[];
  colunas: ColunaRel[];
  linhas: Celula[][];
  total?: Celula[];
  observacao?: string;
}
export type FormatoRel = "pdf" | "docx" | "xlsx" | "csv";

export const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function formatar(v: Celula, tipo: TipoColuna = "texto"): string {
  if (v == null || v === "") return "";
  if (tipo === "moeda") return brl(Number(v));
  if (tipo === "numero") return (Number(v) || 0).toLocaleString("pt-BR");
  if (tipo === "percentual") return `${(Number(v) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  if (tipo === "data") { const s = String(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split("-").reverse().join("/") : s; }
  return String(v);
}
const agora = () => { const d = new Date(); return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`; };
const nomeArquivo = (r: RelatorioDados, ext: string) => `${r.titulo}_${r.escopo}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 80).toLowerCase() + `_${new Date().toISOString().slice(0, 10)}.${ext}`;
const alinhaDireita = (t?: TipoColuna) => t === "moeda" || t === "numero" || t === "percentual";

const TOM: Record<string, [number, number, number]> = { verde: [4, 120, 87], vermelho: [185, 28, 28], azul: [37, 84, 199], neutro: [21, 34, 56] };
const NAVY: [number, number, number] = [21, 34, 56];

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ── PDF ──
export async function montarPdf(r: RelatorioDados) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 12;
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 26, "F");
  doc.setFillColor(11, 107, 69); doc.rect(0, 26, W, 1.2, "F");
  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(255);
  doc.text(r.titulo, M, 11.5);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(205, 215, 235);
  doc.text(`${r.escopo}  ·  Teste de Gestão de Franquias`, M, 18.5);
  doc.setFontSize(8);
  doc.text(`Emitido em ${agora()}`, W - M, 10.5, { align: "right" });
  doc.setFont("helvetica", "bold").setTextColor(255);
  doc.text(`Período: ${r.periodo}`, W - M, 16.5, { align: "right" });
  doc.setFont("helvetica", "normal").setTextColor(205, 215, 235);
  doc.text(`${r.linhas.length} registro${r.linhas.length === 1 ? "" : "s"}`, W - M, 21.5, { align: "right" });
  let y = 33;
  if (r.filtros) { doc.setFontSize(8.5).setTextColor(90, 105, 125); doc.text(doc.splitTextToSize(`Filtros: ${r.filtros}`, W - 2 * M), M, y); y += 5; }
  // Cartões de resumo
  const cartoes = r.resumo.slice(0, 6);
  if (cartoes.length) {
    const gap = 4;
    const cw = (W - 2 * M - gap * (cartoes.length - 1)) / cartoes.length;
    cartoes.forEach((c, i) => {
      const x = M + i * (cw + gap);
      const cor = TOM[c.tom || "neutro"];
      doc.setFillColor(243, 246, 251); doc.roundedRect(x, y, cw, 17, 2, 2, "F");
      doc.setFillColor(...cor); doc.rect(x, y + 2, 1.3, 13, "F");
      doc.setFont("helvetica", "bold").setFontSize(6.8).setTextColor(...cor);
      doc.text(doc.splitTextToSize(c.rotulo.toUpperCase(), cw - 7)[0], x + 4.5, y + 5.5);
      doc.setFontSize(12).text(formatar(c.valor, c.tipo || "texto"), x + 4.5, y + 12.5);
    });
    y += 23;
  }
  // Tabela
  const pesos = r.colunas.map((c) => c.peso || (c.tipo === "texto" || !c.tipo ? 2 : 1));
  const soma = pesos.reduce((a, b) => a + b, 0);
  const larg = pesos.map((p) => ((W - 2 * M) * p) / soma);
  const xs = larg.map((_, i) => M + larg.slice(0, i).reduce((a, b) => a + b, 0));
  const cabecalho = () => {
    doc.setFillColor(...NAVY); doc.rect(M, y, W - 2 * M, 7, "F");
    doc.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(255);
    r.colunas.forEach((c, i) => {
      const t = doc.splitTextToSize(c.titulo, larg[i] - 3)[0];
      if (alinhaDireita(c.tipo)) doc.text(t, xs[i] + larg[i] - 1.5, y + 4.8, { align: "right" }); else doc.text(t, xs[i] + 1.5, y + 4.8);
    });
    y += 7;
  };
  const novaPagina = () => { doc.addPage(); y = 14; cabecalho(); };
  cabecalho();
  const linha = (cel: Celula[], idx: number, negrito = false) => {
    const textos = r.colunas.map((c, i) => doc.splitTextToSize(formatar(cel[i], c.tipo), larg[i] - 3).slice(0, 3) as string[]);
    const alt = Math.max(6, ...textos.map((t) => t.length * 3.6 + 2.4));
    if (y + alt > H - 14) novaPagina();
    if (negrito) { doc.setFillColor(226, 232, 244); doc.rect(M, y, W - 2 * M, alt, "F"); }
    else if (idx % 2) { doc.setFillColor(248, 250, 253); doc.rect(M, y, W - 2 * M, alt, "F"); }
    doc.setFont("helvetica", negrito ? "bold" : "normal").setFontSize(7.6).setTextColor(30, 41, 59);
    textos.forEach((t, i) => {
      const c = r.colunas[i];
      const v = cel[i];
      if (c.tipo === "moeda" && Number(v) < 0) doc.setTextColor(185, 28, 28); else doc.setTextColor(30, 41, 59);
      if (alinhaDireita(c.tipo)) doc.text(t, xs[i] + larg[i] - 1.5, y + 4, { align: "right" }); else doc.text(t, xs[i] + 1.5, y + 4);
    });
    doc.setDrawColor(229, 234, 241); doc.line(M, y + alt, W - M, y + alt);
    y += alt;
  };
  if (!r.linhas.length) { doc.setFont("helvetica", "italic").setFontSize(9).setTextColor(120); doc.text("Nenhum registro no período.", M, y + 7); y += 10; }
  r.linhas.forEach((l, i) => linha(l, i));
  if (r.total) linha(r.total, 0, true);
  if (r.observacao) { if (y > H - 22) novaPagina(); doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(100, 116, 139); doc.text(doc.splitTextToSize(r.observacao, W - 2 * M), M, y + 6); }
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(140, 150, 165);
    doc.text(`${r.titulo} · ${r.escopo}`, M, H - 6);
    doc.text(`Página ${p} de ${paginas}`, W - M, H - 6, { align: "right" });
  }
  aplicarMarcaDaguaPdf(doc);
  return doc;
}

// ── Excel ──
export async function montarExcel(r: RelatorioDados) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Teste de Gestão de Franquias";
  const ws = wb.addWorksheet(r.titulo.slice(0, 31).replace(/[\\/*?:[\]]/g, " "));
  // Impressão: paisagem, todas as colunas na largura de uma página.
  // Marca d'água: no cabeçalho e no rodapé da impressão.
  const marca = lerMarcaDagua();
  if (marca.trim()) ws.headerFooter = { oddHeader: `&C&8&K8EA1BE${marca.replace(/&/g, "&&")}`, oddFooter: `&L&8${r.titulo.replace(/&/g, "&&")} · ${r.escopo.replace(/&/g, "&&")}&R&8Página &P de &N` };
  ws.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  const navy = "FF152238";
  const n = r.colunas.length;
  ws.columns = r.colunas.map((c) => ({ width: c.tipo === "texto" || !c.tipo ? Math.max(16, (c.peso || 2) * 11) : 15 }));
  const t = ws.addRow([r.titulo]); t.font = { bold: true, size: 16, color: { argb: navy } };
  ws.addRow([`${r.escopo} · Teste de Gestão de Franquias`]).font = { bold: true, size: 10 };
  ws.addRow([`Período: ${r.periodo}   ·   Emitido em ${agora()}   ·   ${r.linhas.length} registro(s)`]).font = { size: 9, color: { argb: "FF5A697D" } };
  if (r.filtros) ws.addRow([`Filtros: ${r.filtros}`]).font = { size: 9, color: { argb: "FF5A697D" } };
  ws.addRow([]);
  for (const c of r.resumo) {
    const row = ws.addRow([c.rotulo, typeof c.valor === "number" && c.tipo === "moeda" ? c.valor : formatar(c.valor, c.tipo)]);
    row.getCell(1).font = { bold: true };
    if (c.tipo === "moeda") row.getCell(2).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
    row.getCell(2).font = { bold: true, color: { argb: c.tom === "vermelho" ? "FFB91C1C" : c.tom === "verde" ? "FF047857" : navy } };
  }
  if (r.resumo.length) ws.addRow([]);
  const cab = ws.addRow(r.colunas.map((c) => c.titulo));
  const linhaCab = cab.number;
  cab.eachCell((cell) => { cell.font = { bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } }; cell.alignment = { vertical: "middle", wrapText: true }; });
  const valorCelula = (v: Celula, tipo?: TipoColuna) => {
    if (v == null || v === "") return null;
    if (tipo === "moeda" || tipo === "numero") return Number(v);
    if (tipo === "percentual") return Number(v) / 100;
    if (tipo === "data" && /^\d{4}-\d{2}-\d{2}/.test(String(v))) { const [a, m, d] = String(v).slice(0, 10).split("-").map(Number); return new Date(Date.UTC(a, m - 1, d, 12)); }
    return String(v);
  };
  const aplicar = (row: any, negrito = false) => {
    r.colunas.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      if (c.tipo === "moeda") cell.numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
      if (c.tipo === "percentual") cell.numFmt = "0.0%";
      if (c.tipo === "data") cell.numFmt = "dd/mm/yyyy";
      if (negrito) { cell.font = { bold: true }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F4" } }; }
    });
  };
  r.linhas.forEach((l, idx) => {
    const row = ws.addRow(r.colunas.map((c, i) => valorCelula(l[i], c.tipo)));
    aplicar(row);
    if (idx % 2) row.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFD" } }; });
  });
  if (r.total) aplicar(ws.addRow(r.colunas.map((c, i) => valorCelula(r.total![i], c.tipo))), true);
  ws.autoFilter = { from: { row: linhaCab, column: 1 }, to: { row: linhaCab, column: n } };
  ws.views = [{ state: "frozen", ySplit: linhaCab }];
  if (r.observacao) { ws.addRow([]); ws.addRow([r.observacao]).font = { italic: true, size: 9 }; }
  return wb;
}

// ── Word ──
export async function montarWord(r: RelatorioDados) {
  const d = await import("docx");
  const { AlignmentType, BorderStyle, Document, Header, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } = d;
  const marcaWord = lerMarcaDagua().trim();
  const azul = "152238";
  const p = (texto: string, o: { bold?: boolean; size?: number; color?: string; italics?: boolean; align?: any } = {}) =>
    new Paragraph({ alignment: o.align, spacing: { after: 60 }, children: [new TextRun({ text: texto, bold: o.bold, size: o.size, color: o.color, italics: o.italics, font: "Calibri" })] });
  const celula = (texto: string, o: { header?: boolean; right?: boolean; fill?: string; bold?: boolean; color?: string } = {}) => new TableCell({
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    children: [new Paragraph({ alignment: o.right ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun({ text: texto, bold: o.header || o.bold, color: o.header ? "FFFFFF" : o.color, size: 17, font: "Calibri" })] })],
  });
  const bordas = { top: { style: BorderStyle.SINGLE, size: 2, color: "E5EAF1" }, bottom: { style: BorderStyle.SINGLE, size: 2, color: "E5EAF1" }, left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "E5EAF1" }, insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } };
  const filhos: any[] = [
    p(r.titulo, { bold: true, size: 36, color: azul }),
    p(`${r.escopo} · Teste de Gestão de Franquias`, { bold: true, size: 22, color: "0B6B45" }),
    p(`Período: ${r.periodo}   ·   Emitido em ${agora()}   ·   ${r.linhas.length} registro(s)`, { size: 18, color: "5A697D" }),
  ];
  if (r.filtros) filhos.push(p(`Filtros: ${r.filtros}`, { size: 18, color: "5A697D" }));
  if (r.resumo.length) {
    filhos.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: bordas,
      rows: [
        new TableRow({ children: r.resumo.slice(0, 6).map((c) => celula(c.rotulo.toUpperCase(), { fill: "F3F6FB", bold: true, color: c.tom === "vermelho" ? "B91C1C" : c.tom === "verde" ? "047857" : azul })) }),
        new TableRow({ children: r.resumo.slice(0, 6).map((c) => celula(formatar(c.valor, c.tipo), { fill: "F3F6FB", bold: true })) }),
      ],
    }));
    filhos.push(p(""));
  }
  const linhas = [
    new TableRow({ tableHeader: true, children: r.colunas.map((c) => celula(c.titulo, { header: true, fill: azul, right: alinhaDireita(c.tipo) })) }),
    ...r.linhas.map((l, idx) => new TableRow({ children: r.colunas.map((c, i) => celula(formatar(l[i], c.tipo), { right: alinhaDireita(c.tipo), fill: idx % 2 ? "F8FAFD" : undefined, color: c.tipo === "moeda" && Number(l[i]) < 0 ? "B91C1C" : undefined })) })),
    ...(r.total ? [new TableRow({ children: r.colunas.map((c, i) => celula(formatar(r.total![i], c.tipo), { right: alinhaDireita(c.tipo), fill: "E2E8F4", bold: true })) })] : []),
  ];
  filhos.push(r.linhas.length ? new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: bordas, rows: linhas }) : p("Nenhum registro no período.", { italics: true, color: "777777" }));
  if (r.observacao) filhos.push(p(""), p(r.observacao, { italics: true, size: 16, color: "64748B" }));
  return new Document({
    creator: "Teste de Gestão de Franquias",
    title: r.titulo,
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
      // Marca d'água no cabeçalho de todas as páginas.
      headers: marcaWord ? { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: marcaWord, color: "B8C4D6", size: 18, font: "Calibri", italics: true })] })] }) } : undefined,
      children: filhos,
    }],
  });
}

export function montarCsv(r: RelatorioDados): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const linhas = [
    [r.titulo], [`${r.escopo}`], [`Período: ${r.periodo}`], [],
    r.colunas.map((c) => c.titulo),
    ...r.linhas.map((l) => r.colunas.map((c, i) => (c.tipo === "moeda" || c.tipo === "numero" ? (l[i] == null ? "" : String(Number(l[i]).toFixed(2)).replace(".", ",")) : formatar(l[i], c.tipo)))),
    ...(r.total ? [r.colunas.map((c, i) => (c.tipo === "moeda" ? String(Number(r.total![i] || 0).toFixed(2)).replace(".", ",") : formatar(r.total![i], c.tipo)))] : []),
  ];
  return "﻿" + linhas.map((l) => l.map((v) => esc(String(v ?? ""))).join(";")).join("\n");
}

export async function baixarRelatorio(r: RelatorioDados, formato: FormatoRel): Promise<void> {
  if (formato === "pdf") { (await montarPdf(r)).save(nomeArquivo(r, "pdf")); return; }
  if (formato === "xlsx") { const wb = await montarExcel(r); const buf = await wb.xlsx.writeBuffer(); baixarBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArquivo(r, "xlsx")); return; }
  if (formato === "docx") { const { Packer } = await import("docx"); const blob = await Packer.toBlob(await montarWord(r)); baixarBlob(blob, nomeArquivo(r, "docx")); return; }
  baixarBlob(new Blob([montarCsv(r)], { type: "text/csv;charset=utf-8" }), nomeArquivo(r, "csv"));
}
