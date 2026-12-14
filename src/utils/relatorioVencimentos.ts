import { aplicarMarcaDaguaPdf } from "./marcaDagua";
/**
 * "Relatório de Extrato de Vencimentos" em PDF e Excel:
 * cabeçalho (escopo, período, emissão), filtros aplicados, cartões de resumo
 * (Vencidas · Vencem hoje · A vencer · Pagas · Total em aberto), resumo por unidade e por categoria,
 * detalhamento agrupado por situação (Vencimento · Prazo · Unidade · Descrição · Categoria ·
 * Forma de pagamento · Pago em · Valor · Situação) e "Totais do período" no fim.
 * Recebe as linhas JÁ filtradas pela tela: o relatório segue exatamente o que está sendo visto.
 */

export type SituacaoVenc = "Em Atraso" | "Vence Hoje" | "A Vencer" | "Pago";

export interface LinhaVencimento {
  vencimento: string; // AAAA-MM-DD
  unidade: string;
  pagamento: string; // data da baixa ou "-"
  descricao: string;
  /** Não vai mais para o relatório (a descrição já traz o fornecedor); mantido por compatibilidade. */
  fornecedor?: string;
  categoria: string;
  /** Forma de pagamento (boleto, Pix…). */
  forma?: string;
  valor: number;
  aPagar: number;
  situacao: SituacaoVenc;
}

export interface CabecalhoVencimento {
  empresa: string;
  escopo: string;
  inicio?: string; // AAAA-MM-DD
  fim?: string;
  filtro: string;
}

const br = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d || "");
const num = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v: number) => `R$ ${num(v)}`;
const agoraBr = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** Situação de uma conta em relação a hoje (fuso local). */
export function situacaoVencimento(vencimento: string, pago: boolean, hoje = new Date()): SituacaoVenc {
  if (pago) return "Pago";
  const h = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  const v = String(vencimento || "").slice(0, 10);
  if (!v) return "A Vencer";
  return v < h ? "Em Atraso" : v === h ? "Vence Hoje" : "A Vencer";
}

export function resumoVencimentos(linhas: LinhaVencimento[]) {
  const soma = (s: SituacaoVenc) => linhas.filter((l) => l.situacao === s).reduce((t, l) => t + (Number(l.valor) || 0), 0);
  const total = linhas.reduce((t, l) => t + (Number(l.valor) || 0), 0);
  return {
    vencidos: soma("Em Atraso"),
    venceHoje: soma("Vence Hoje"),
    aVencer: soma("A Vencer"),
    saidas: soma("Pago"),
    total,
    emAberto: linhas.reduce((t, l) => t + (Number(l.aPagar) || 0), 0),
    registros: linhas.length,
  };
}

function periodoTexto(cab: CabecalhoVencimento, linhas: LinhaVencimento[]) {
  const datas = linhas.map((l) => l.vencimento).filter(Boolean).sort();
  const ini = cab.inicio || datas[0];
  const fim = cab.fim || datas[datas.length - 1];
  return ini || fim ? `${br(ini)} a ${br(fim)}` : "todo o período";
}

const nomeArquivo = (base: string, ext: string) => `${base.replace(/[^\w-]+/g, "_").slice(0, 60)}_${new Date().toISOString().slice(0, 10)}.${ext}`;

function baixar(blob: Blob, arquivo: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = arquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

type RGB = [number, number, number];
const VERDE: RGB = [11, 107, 69];
const NAVY: RGB = [21, 34, 56];
const CINZA: RGB = [105, 119, 140];
const COR_SIT: Record<SituacaoVenc, { forte: RGB; claro: RGB; rotulo: string }> = {
  "Em Atraso": { forte: [185, 28, 28], claro: [254, 236, 236], rotulo: "Vencidas" },
  "Vence Hoje": { forte: [194, 65, 12], claro: [255, 240, 225], rotulo: "Vencem hoje" },
  "A Vencer": { forte: [37, 84, 199], claro: [232, 239, 255], rotulo: "A vencer" },
  Pago: { forte: [4, 120, 87], claro: [225, 247, 236], rotulo: "Pagas" },
};
const ORDEM_SIT: SituacaoVenc[] = ["Em Atraso", "Vence Hoje", "A Vencer", "Pago"];

/** "2 dias de atraso", "vence hoje", "em 6 dias" ou "pago". */
export function prazoTexto(l: LinhaVencimento, hoje = new Date()): string {
  if (l.situacao === "Pago") return "pago";
  const h = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const [a, m, d] = String(l.vencimento || "").slice(0, 10).split("-").map(Number);
  if (!a) return "-";
  const dias = Math.round((Date.UTC(a, m - 1, d) - h) / 86400000);
  if (dias < 0) return `${-dias} dia${dias === -1 ? "" : "s"} de atraso`;
  if (dias === 0) return "vence hoje";
  return `em ${dias} dia${dias === 1 ? "" : "s"}`;
}

/** Subtotais por unidade ou categoria (em aberto, pagas e total), do maior para o menor. */
export function agruparVencimentos(linhas: LinhaVencimento[], chave: (l: LinhaVencimento) => string) {
  const mapa = new Map<string, { nome: string; aberto: number; pago: number; total: number; qtd: number }>();
  for (const l of linhas) {
    const nome = chave(l) || "-";
    const g = mapa.get(nome) || { nome, aberto: 0, pago: 0, total: 0, qtd: 0 };
    const v = Number(l.valor) || 0;
    if (l.situacao === "Pago") g.pago += v; else g.aberto += v;
    g.total += v; g.qtd += 1;
    mapa.set(nome, g);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

const COLUNAS = [
  { t: "Vencimento", w: 20 },
  { t: "Prazo", w: 24 },
  { t: "Unidade / Filial", w: 28 },
  { t: "Descrição", w: 64 },
  { t: "Categoria", w: 34 },
  { t: "Forma de pagamento", w: 32 },
  { t: "Pago em", w: 18 },
  { t: "Valor (R$)", w: 24, dir: true },
  { t: "Situação", w: 22 },
];

/** Monta o PDF (paisagem A4) e devolve o documento. */
export async function montarPdfVencimentos(cab: CabecalhoVencimento, linhas: LinhaVencimento[]) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 12;
  const emissao = agoraBr();
  const r = resumoVencimentos(linhas);
  const periodo = periodoTexto(cab, linhas);
  const LIM = H - 14; // abaixo disso vai o rodapé
  const cor = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const fundo = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);

  // ── Cabeçalho (faixa escura) ──
  fundo(NAVY); doc.rect(0, 0, W, 27, "F");
  fundo(VERDE); doc.rect(0, 27, W, 1.2, "F");
  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(255);
  doc.text("Relatório de Extrato de Vencimentos", M, 12);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(205, 215, 235);
  doc.text(`${cab.escopo}  ·  Teste de Gestão de Franquias`, M, 19);
  doc.setFontSize(8);
  doc.text(`Emitido em ${emissao}`, W - M, 11, { align: "right" });
  doc.setFont("helvetica", "bold").setTextColor(255);
  doc.text(`Período: ${periodo}`, W - M, 17, { align: "right" });
  doc.setFont("helvetica", "normal").setTextColor(205, 215, 235);
  doc.text(`${r.registros} conta${r.registros === 1 ? "" : "s"} no relatório`, W - M, 22, { align: "right" });

  let y = 35;
  doc.setFont("helvetica", "normal").setFontSize(8.5); cor(CINZA);
  const filtroLinhas: string[] = doc.splitTextToSize(`Filtros aplicados: ${cab.filtro}`, W - 2 * M);
  for (const linha of filtroLinhas) {
    if (y > LIM) { doc.addPage(); y = 14; }
    doc.text(linha, M, y);
    y += 4;
  }
  y += 1;
  // Reserva espaço para os cartões e os dois resumos, mesmo com muitos filtros.
  if (y + 85 > LIM) { doc.addPage(); y = 14; }

  // ── Cartões de resumo ──
  const qtd = (s: SituacaoVenc) => linhas.filter((l) => l.situacao === s).length;
  const emAbertoQtd = linhas.filter((l) => l.situacao !== "Pago").length;
  const cartoes: Array<{ rot: string; valor: number; n: number; forte: RGB; claro: RGB }> = [
    { rot: "Vencidas", valor: r.vencidos, n: qtd("Em Atraso"), ...COR_SIT["Em Atraso"] },
    { rot: "Vencem hoje", valor: r.venceHoje, n: qtd("Vence Hoje"), ...COR_SIT["Vence Hoje"] },
    { rot: "A vencer", valor: r.aVencer, n: qtd("A Vencer"), ...COR_SIT["A Vencer"] },
    { rot: "Pagas", valor: r.saidas, n: qtd("Pago"), ...COR_SIT.Pago },
    { rot: "Total em aberto", valor: r.emAberto, n: emAbertoQtd, forte: NAVY, claro: [236, 240, 247] },
  ];
  const gap = 4;
  const cw = (W - 2 * M - gap * (cartoes.length - 1)) / cartoes.length;
  cartoes.forEach((c, i) => {
    const x = M + i * (cw + gap);
    fundo(c.claro); doc.roundedRect(x, y, cw, 21, 2, 2, "F");
    fundo(c.forte); doc.rect(x, y + 2, 1.4, 17, "F");
    doc.setFont("helvetica", "bold").setFontSize(7); cor(c.forte);
    doc.text(c.rot.toUpperCase(), x + 5, y + 6);
    doc.setFontSize(13.5); doc.text(brl(c.valor), x + 5, y + 13.5);
    doc.setFont("helvetica", "normal").setFontSize(7.5); cor(CINZA);
    doc.text(`${c.n} conta${c.n === 1 ? "" : "s"}`, x + 5, y + 18.2);
  });
  y += 27;

  // ── Resumo por unidade e por categoria (lado a lado) ──
  const blocoResumo = (titulo: string, grupos: ReturnType<typeof agruparVencimentos>, x: number, largura: number, y0: number) => {
    const max = 7;
    const lista = grupos.length > max
      ? [...grupos.slice(0, max - 1), grupos.slice(max - 1).reduce((t, g) => ({ nome: `Outras (${grupos.length - max + 1})`, aberto: t.aberto + g.aberto, pago: t.pago + g.pago, total: t.total + g.total, qtd: t.qtd + g.qtd }), { nome: "", aberto: 0, pago: 0, total: 0, qtd: 0 })]
      : grupos;
    let yy = y0;
    doc.setFont("helvetica", "bold").setFontSize(9); cor(NAVY);
    doc.text(titulo, x, yy); yy += 2.5;
    const cols = [{ t: "", w: largura * 0.43 }, { t: "Em aberto", w: largura * 0.19 }, { t: "Pagas", w: largura * 0.19 }, { t: "Total", w: largura * 0.19 }];
    fundo([241, 245, 250]); doc.rect(x, yy, largura, 5.5, "F");
    doc.setFontSize(7); cor(CINZA);
    let xx = x;
    cols.forEach((c, i) => { if (c.t) doc.text(c.t, xx + c.w - 1.5, yy + 3.8, { align: "right" }); xx += c.w; void i; });
    yy += 5.5;
    const maior = Math.max(1, ...lista.map((g) => g.total));
    doc.setFont("helvetica", "normal").setFontSize(7.5);
    for (const g of lista) {
      xx = x;
      fundo([226, 232, 245]); doc.rect(x + 1.5, yy + 4.3, Math.max(0.5, (cols[0].w - 3) * (g.total / maior)), 0.8, "F");
      cor(NAVY); doc.text(doc.splitTextToSize(g.nome, cols[0].w - 3)[0], x + 1.5, yy + 3.4);
      xx += cols[0].w;
      cor(g.aberto ? [185, 28, 28] : CINZA); doc.text(num(g.aberto), xx + cols[1].w - 1.5, yy + 3.4, { align: "right" }); xx += cols[1].w;
      cor(g.pago ? [4, 120, 87] : CINZA); doc.text(num(g.pago), xx + cols[2].w - 1.5, yy + 3.4, { align: "right" }); xx += cols[2].w;
      doc.setFont("helvetica", "bold"); cor(NAVY); doc.text(num(g.total), xx + cols[3].w - 1.5, yy + 3.4, { align: "right" }); doc.setFont("helvetica", "normal");
      yy += 6;
    }
    return yy;
  };
  const meia = (W - 2 * M - 8) / 2;
  const fimA = blocoResumo("Resumo por unidade", agruparVencimentos(linhas, (l) => l.unidade), M, meia, y);
  const fimB = blocoResumo("Resumo por categoria", agruparVencimentos(linhas, (l) => l.categoria), M + meia + 8, meia, y);
  y = Math.max(fimA, fimB) + 6;

  // ── Detalhamento agrupado por situação ──
  const largura = COLUNAS.reduce((t, c) => t + c.w, 0);
  const escala = (W - 2 * M) / largura;
  const cols = COLUNAS.map((c) => ({ ...c, w: c.w * escala }));
  const pad = 1.6;
  const cabecalhoTabela = () => {
    fundo(NAVY); doc.rect(M, y, W - 2 * M, 6.5, "F");
    doc.setFont("helvetica", "bold").setFontSize(7.3).setTextColor(255);
    let x = M;
    cols.forEach((c) => { doc.text(c.t, c.dir ? x + c.w - pad : x + pad, y + 4.4, { align: c.dir ? "right" : "left" }); x += c.w; });
    y += 6.5;
  };
  const novaPagina = () => { doc.addPage(); y = 14; cabecalhoTabela(); };
  if (y + 20 > LIM) { doc.addPage(); y = 14; }
  doc.setFont("helvetica", "bold").setFontSize(10); cor(NAVY);
  doc.text("Detalhamento das contas", M, y); y += 3;
  cabecalhoTabela();

  for (const sit of ORDEM_SIT) {
    const grupo = linhas.filter((l) => l.situacao === sit);
    if (!grupo.length) continue;
    const c = COR_SIT[sit];
    const totalGrupo = grupo.reduce((t, l) => t + (Number(l.valor) || 0), 0);
    if (y + 14 > LIM) novaPagina();
    fundo(c.claro); doc.rect(M, y, W - 2 * M, 6, "F");
    fundo(c.forte); doc.rect(M, y, 1.2, 6, "F");
    doc.setFont("helvetica", "bold").setFontSize(8); cor(c.forte);
    doc.text(`${c.rotulo.toUpperCase()}  ·  ${grupo.length} conta${grupo.length === 1 ? "" : "s"}`, M + 3, y + 4.1);
    doc.text(brl(totalGrupo), W - M - pad, y + 4.1, { align: "right" });
    y += 6;
    grupo.forEach((l, idx) => {
      const valores = [br(l.vencimento), prazoTexto(l), l.unidade || "-", l.descricao || "-", l.categoria || "-", l.forma || "-", l.situacao === "Pago" ? (l.pagamento && l.pagamento !== "-" ? l.pagamento : "-") : "-", num(l.valor), c.rotulo.replace(/s$/, "").replace("Vencem hoje", "Vence hoje")];
      doc.setFont("helvetica", "normal").setFontSize(7.5);
      const textos = valores.map((v, i) => doc.splitTextToSize(String(v), cols[i].w - 2 * pad));
      const h = Math.max(...textos.map((t) => t.length)) * 3.3 + 2 * pad + 0.6;
      if (y + h > LIM) novaPagina();
      if (idx % 2 === 1) { fundo([248, 250, 253]); doc.rect(M, y, W - 2 * M, h, "F"); }
      let x = M;
      cols.forEach((col, i) => {
        if (i === 8) {
          fundo(c.claro); doc.roundedRect(x + pad, y + pad - 0.2, col.w - 2 * pad, 4.6, 1.2, 1.2, "F");
          doc.setFont("helvetica", "bold").setFontSize(6.8); cor(c.forte);
          doc.text(textos[i][0], x + col.w / 2, y + pad + 3, { align: "center" });
        } else {
          doc.setFont("helvetica", i === 3 || i === 7 ? "bold" : "normal").setFontSize(7.5);
          cor(i === 1 && sit === "Em Atraso" ? c.forte : i === 1 ? CINZA : NAVY);
          doc.text(textos[i], col.dir ? x + col.w - pad : x + pad, y + pad + 3, { align: col.dir ? "right" : "left" });
        }
        x += col.w;
      });
      doc.setDrawColor(232, 237, 245).setLineWidth(0.15).line(M, y + h, W - M, y + h);
      y += h;
    });
    y += 2;
  }

  // ── Totais do período ──
  if (y + 26 > LIM) { doc.addPage(); y = 16; }
  y += 3;
  fundo([241, 245, 250]); doc.roundedRect(M, y, W - 2 * M, 20, 2, 2, "F");
  doc.setFont("helvetica", "bold").setFontSize(10); cor(NAVY);
  doc.text("Totais do período", M + 5, y + 7);
  doc.setFont("helvetica", "normal").setFontSize(8.5); cor(CINZA);
  doc.text(`De ${periodo}  ·  ${r.registros} conta${r.registros === 1 ? "" : "s"}`, M + 5, y + 13);
  const tot = [["Valor total", r.total, NAVY], ["Pago", r.saidas, COR_SIT.Pago.forte], ["Em aberto", r.emAberto, COR_SIT["Em Atraso"].forte]] as Array<[string, number, RGB]>;
  tot.forEach(([rot, v, c], i) => {
    const x = W - M - 5 - (2 - i) * 52;
    doc.setFont("helvetica", "normal").setFontSize(7.5); cor(CINZA);
    doc.text(rot.toUpperCase(), x, y + 7, { align: "right" });
    doc.setFont("helvetica", "bold").setFontSize(12); cor(c);
    doc.text(brl(v), x, y + 14, { align: "right" });
  });

  // ── Rodapé em todas as páginas ──
  const pags = doc.getNumberOfPages();
  for (let i = 1; i <= pags; i++) {
    doc.setPage(i);
    doc.setDrawColor(220, 226, 236).setLineWidth(0.2).line(M, H - 9, W - M, H - 9);
    doc.setFont("helvetica", "normal").setFontSize(7); cor(CINZA);
    doc.text(`Teste de Gestão de Franquias · Relatório de Extrato de Vencimentos · ${cab.escopo}`, M, H - 5);
    doc.text(`Emitido em ${emissao}  ·  Página ${i} de ${pags}`, W - M, H - 5, { align: "right" });
  }
  aplicarMarcaDaguaPdf(doc);
  return doc;
}

export async function baixarPdfVencimentos(cab: CabecalhoVencimento, linhas: LinhaVencimento[], base = "relatorio_vencimentos") {
  const doc = await montarPdfVencimentos(cab, linhas);
  baixar(doc.output("blob"), nomeArquivo(base, "pdf"));
}

/** Monta o Excel com o mesmo cabeçalho, colunas e totais do PDF (e abas de resumo por unidade e categoria). */
export async function montarExcelVencimentos(cab: CabecalhoVencimento, linhas: LinhaVencimento[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Vencimentos", { views: [{ state: "frozen", ySplit: 11 }] });
  const r = resumoVencimentos(linhas);
  const periodo = periodoTexto(cab, linhas);
  const verde = "FF0B6B45";
  const navy = "FF152238";
  ws.columns = [
    { width: 13 }, { width: 18 }, { width: 20 }, { width: 44 }, { width: 24 }, { width: 18 }, { width: 12 }, { width: 15 }, { width: 15 }, { width: 13 },
  ];
  ws.addRow(["Relatório de Extrato de Vencimentos"]).font = { bold: true, size: 16, color: { argb: navy } };
  ws.addRow([`Empresa: ${cab.empresa} | Teste de Gestão de Franquias`, "", "", "", "", "", "", "", `Emissão: ${agoraBr()}`]).font = { size: 9 };
  ws.addRow([`Relatório de extrato ${periodo}`]).font = { bold: true, size: 13, color: { argb: verde } };
  ws.addRow([cab.escopo]).font = { bold: true, size: 9 };
  const filtroTexto = `Filtros aplicados: ${cab.filtro} • Total de ${r.registros} registros localizados.`;
  const linhaFiltros = ws.addRow([filtroTexto]);
  ws.mergeCells(linhaFiltros.number, 1, linhaFiltros.number, ws.columns.length);
  linhaFiltros.getCell(1).alignment = { vertical: "middle", wrapText: true };
  // O Excel não ajusta automaticamente a altura das células mescladas.
  linhaFiltros.height = Math.min(405, 18 * Math.ceil(filtroTexto.length / 135) + 6);
  const resumoLinhas: Array<[string, number, string]> = [
    ["Vencidas (R$)", r.vencidos, "FFB91C1C"], ["Vencem hoje (R$)", r.venceHoje, "FFC2410C"], ["A vencer (R$)", r.aVencer, "FF2554C7"],
    ["Pagas (R$)", r.saidas, "FF047857"], ["Total em aberto (R$)", r.emAberto, navy],
  ];
  resumoLinhas.forEach(([rot, v, corTxt]) => { const row = ws.addRow([rot, v]); row.getCell(1).font = { bold: true, color: { argb: corTxt } }; row.getCell(2).numFmt = '#,##0.00'; row.getCell(2).font = { bold: true, color: { argb: corTxt } }; });
  const titulos = COLUNAS.map((c) => c.t);
  titulos.splice(8, 0, "A pagar (R$)");
  const cab2 = ws.addRow(titulos);
  cab2.font = { bold: true, color: { argb: "FFFFFFFF" } };
  cab2.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } }; c.alignment = { vertical: "middle", wrapText: true }; });
  ws.autoFilter = { from: { row: 11, column: 1 }, to: { row: 11, column: titulos.length } };
  const corSit: Record<SituacaoVenc, string> = { "Em Atraso": "FFB91C1C", "Vence Hoje": "FFC2410C", "A Vencer": "FF2554C7", Pago: "FF047857" };
  const ordenadas = [...linhas].sort((a, b) => ORDEM_SIT.indexOf(a.situacao) - ORDEM_SIT.indexOf(b.situacao) || String(a.vencimento).localeCompare(String(b.vencimento)));
  for (const l of ordenadas) {
    const row = ws.addRow([
      br(l.vencimento), prazoTexto(l), l.unidade || "-", l.descricao, l.categoria || "-", l.forma || "-",
      l.situacao === "Pago" && l.pagamento && l.pagamento !== "-" ? l.pagamento : "-", Number(l.valor) || 0, Number(l.aPagar) || 0, l.situacao,
    ]);
    row.getCell(8).numFmt = '#,##0.00';
    row.getCell(9).numFmt = '#,##0.00';
    row.alignment = { vertical: "top", wrapText: true };
    row.getCell(10).font = { color: { argb: corSit[l.situacao] }, bold: true };
    if (l.situacao === "Em Atraso") row.getCell(2).font = { color: { argb: corSit["Em Atraso"] } };
  }
  ws.addRow([]);
  ws.addRow(["Totais do período"]).font = { bold: true };
  ws.addRow([`De ${periodo}`]);
  ws.addRow(["Total de registros", r.registros]);
  const t1 = ws.addRow(["Valor total das parcelas", r.total]); t1.getCell(2).numFmt = '"R$" #,##0.00';
  const t3 = ws.addRow(["Valor pago", r.saidas]); t3.getCell(2).numFmt = '"R$" #,##0.00';
  const t2 = ws.addRow(["Valor total em aberto", r.emAberto]); t2.getCell(2).numFmt = '"R$" #,##0.00';

  const abaResumo = (nome: string, rotulo: string, grupos: ReturnType<typeof agruparVencimentos>) => {
    const aba = wb.addWorksheet(nome);
    aba.columns = [{ width: 34 }, { width: 10 }, { width: 16 }, { width: 16 }, { width: 16 }];
    const h = aba.addRow([rotulo, "Contas", "Em aberto (R$)", "Pagas (R$)", "Total (R$)"]);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } }; });
    for (const g of grupos) {
      const row = aba.addRow([g.nome, g.qtd, g.aberto, g.pago, g.total]);
      [3, 4, 5].forEach((i) => { row.getCell(i).numFmt = '#,##0.00'; });
    }
    const t = aba.addRow(["Total", r.registros, r.emAberto, r.saidas, r.total]);
    t.font = { bold: true };
    [3, 4, 5].forEach((i) => { t.getCell(i).numFmt = '#,##0.00'; });
  };
  abaResumo("Por unidade", "Unidade / Filial", agruparVencimentos(linhas, (l) => l.unidade));
  abaResumo("Por categoria", "Categoria", agruparVencimentos(linhas, (l) => l.categoria));
  return wb;
}

export async function baixarExcelVencimentos(cab: CabecalhoVencimento, linhas: LinhaVencimento[], base = "relatorio_vencimentos") {
  const wb = await montarExcelVencimentos(cab, linhas);
  const buffer = await wb.xlsx.writeBuffer();
  baixar(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArquivo(base, "xlsx"));
}
