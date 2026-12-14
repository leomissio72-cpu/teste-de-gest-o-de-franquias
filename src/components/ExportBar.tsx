import React, { useState } from "react";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import toast from "react-hot-toast";

export interface ColunaExport<T> {
  titulo: string;
  valor: (linha: T) => string | number | null | undefined;
  /** Números saem como número no Excel (somáveis). */
  numero?: boolean;
}

const nomeArquivo = (nome: string) => `${nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}`;

function baixar(blob: Blob, arquivo: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = arquivo;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function exportarCsv<T>(nome: string, colunas: ColunaExport<T>[], linhas: T[]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const fmt = (c: ColunaExport<T>, l: T) => {
    const v = c.valor(l);
    return c.numero && typeof v === "number" ? v.toFixed(2).replace(".", ",") : v;
  };
  const texto = [colunas.map((c) => esc(c.titulo)).join(";"), ...linhas.map((l) => colunas.map((c) => esc(fmt(c, l))).join(";"))].join("\r\n");
  baixar(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }), `${nomeArquivo(nome)}.csv`);
}

export async function exportarExcel<T>(nome: string, colunas: ColunaExport<T>[], linhas: T[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(nome.slice(0, 31) || "Planilha");
  ws.columns = colunas.map((c) => ({ header: c.titulo, key: c.titulo, width: Math.max(12, Math.min(48, c.titulo.length + 6)) }));
  linhas.forEach((l) => ws.addRow(Object.fromEntries(colunas.map((c) => [c.titulo, c.valor(l) ?? ""]))));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
  colunas.forEach((c, i) => { if (c.numero) ws.getColumn(i + 1).numFmt = "#,##0.00"; });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colunas.length } };
  const buffer = await wb.xlsx.writeBuffer();
  baixar(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${nomeArquivo(nome)}.xlsx`);
}

const escHtml = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string));

export function imprimir<T>(titulo: string, subtitulo: string, colunas: ColunaExport<T>[], linhas: T[]) {
  const janela = window.open("", "_blank", "width=1100,height=800");
  if (!janela) { toast.error("Libere as janelas pop-up para imprimir."); return; }
  const fmt = (c: ColunaExport<T>, l: T) => {
    const v = c.valor(l);
    return c.numero && typeof v === "number" ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v;
  };
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escHtml(titulo)}</title>
<style>body{font-family:Arial,sans-serif;color:#0f2240;margin:24px}h1{font-size:18px;margin:0}p{color:#64748b;font-size:11px;margin:4px 0 14px}
table{border-collapse:collapse;width:100%;font-size:11px}th{background:#eef2f8;text-align:left}th,td{border:1px solid #d8e0ec;padding:5px 7px}
td.n{text-align:right;white-space:nowrap}@media print{button{display:none}}</style></head><body>
<button id="botao-imprimir" style="float:right;padding:6px 12px">Imprimir</button>
<h1>${escHtml(titulo)}</h1><p>${escHtml(subtitulo)} · gerado em ${escHtml(new Date().toLocaleString("pt-BR"))} · ${linhas.length} linha(s)</p>
<table><thead><tr>${colunas.map((c) => `<th>${escHtml(c.titulo)}</th>`).join("")}</tr></thead><tbody>
${linhas.map((l) => `<tr>${colunas.map((c) => `<td${c.numero ? ' class="n"' : ""}>${escHtml(fmt(c, l))}</td>`).join("")}</tr>`).join("")}
</tbody></table></body></html>`);
  janela.document.close();
  // O clique é ligado daqui (não por onclick no HTML): a política de segurança (CSP) bloqueia script escrito na página.
  janela.document.getElementById("botao-imprimir")?.addEventListener("click", () => janela.print());
  janela.focus();
}

interface ExportBarProps<T> {
  nome: string;
  subtitulo?: string;
  colunas: ColunaExport<T>[];
  linhas: T[];
}

/** Botões Excel, CSV e Imprimir para a lista que está na tela (já filtrada). */
export function ExportBar<T>({ nome, subtitulo = "", colunas, linhas }: ExportBarProps<T>) {
  const [gerando, setGerando] = useState(false);
  const vazio = () => { toast("Nada para exportar no filtro atual."); };
  const btn = "flex items-center gap-1.5 rounded-xl border border-[#e5eaf1] bg-white px-3 py-2 text-xs font-bold text-[#4b5e7a] hover:bg-[#f8faff] disabled:opacity-50";
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={btn} disabled={gerando} onClick={async () => {
        if (!linhas.length) return vazio();
        setGerando(true);
        try { await exportarExcel(nome, colunas, linhas); } catch { toast.error("Não foi possível gerar o Excel."); } finally { setGerando(false); }
      }}><FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel</button>
      <button type="button" className={btn} onClick={() => (linhas.length ? exportarCsv(nome, colunas, linhas) : vazio())}><Download className="h-3.5 w-3.5" /> CSV</button>
      <button type="button" className={btn} onClick={() => (linhas.length ? imprimir(nome, subtitulo, colunas, linhas) : vazio())}><Printer className="h-3.5 w-3.5" /> Imprimir</button>
    </div>
  );
}
