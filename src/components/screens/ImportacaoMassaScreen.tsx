import React, { useState, useRef } from "react";
import { ManualEntry, FranchiseUnit } from "../../types";
import { Upload, Download, CheckCircle2, AlertTriangle, FileText, X } from "lucide-react";

interface Props {
  franchises: FranchiseUnit[];
  onImport: (entries: Partial<ManualEntry>[]) => Promise<{ imported: number; errors: string[] }>;
}

interface ParsedRow {
  date: string; description: string; amount: number; tenantId: string; categoria?: string; valid: boolean; error?: string;
}

const CSV_TEMPLATE = `data,descricao,valor,unidade_id,categoria
2024-01-15,Receita de Vendas,5000.00,tenant_id_aqui,receita
2024-01-15,Aluguel,1500.00,tenant_id_aqui,despesa
2024-01-20,Royalties,800.00,tenant_id_aqui,despesa`;

export const ImportacaoMassaScreen: React.FC<Props> = ({ franchises, onImport }) => {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const [step, setStep] = useState<"upload" | "preview" | "done">("upload");
  const inputRef = useRef<HTMLInputElement>(null);

  function parseCsv(text: string): ParsedRow[] {
    const lines = text.trim().split("\n");
    if (lines.length < 2) return [];
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    return lines.slice(1).map((line, i) => {
      const cols = line.split(",").map((c) => c.trim());
      const row: Record<string, string> = {};
      headers.forEach((h, j) => { row[h] = cols[j] || ""; });

      const amount = parseFloat(row["valor"] || row["amount"] || "0");
      const date = row["data"] || row["date"] || "";
      const description = row["descricao"] || row["description"] || "";
      const tenantId = row["unidade_id"] || row["tenant_id"] || "";

      const errors: string[] = [];
      if (!date) errors.push("data obrigatória");
      if (!description) errors.push("descrição obrigatória");
      if (isNaN(amount) || amount === 0) errors.push("valor inválido");
      if (!tenantId) errors.push("unidade_id obrigatório");
      else if (tenantId !== "tenant_id_aqui" && !franchises.find((f) => f.id === tenantId)) {
        errors.push(`unidade '${tenantId}' não encontrada`);
      }

      return {
        date, description, amount, tenantId,
        categoria: row["categoria"] || row["category"] || "",
        valid: errors.length === 0,
        error: errors.join(", "),
      };
    });
  }

  function handleFile(f: File) {
    setFile(f);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const parsed = parseCsv(text);
      setRows(parsed);
      setStep("preview");
      setResult(null);
    };
    reader.readAsText(f, "utf-8");
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f && (f.name.endsWith(".csv") || f.type === "text/csv")) handleFile(f);
  }

  async function handleImport() {
    const valid = rows.filter((r) => r.valid);
    if (valid.length === 0) return;
    setImporting(true);
    const entries: Partial<ManualEntry>[] = valid.map((r) => ({
      date: r.date, description: r.description, amount: r.amount,
      tenantId: r.tenantId, categoria: r.categoria || "importação",
      type: r.amount >= 0 ? "receita" : "despesa",
    }));
    try {
      const r = await onImport(entries);
      setResult(r);
      setStep("done");
    } catch {
      setResult({ imported: 0, errors: ["Erro ao importar. Tente novamente."] });
      setStep("done");
    }
    setImporting(false);
  }

  function downloadTemplate() {
    const blob = new Blob([CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo_importacao.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function reset() {
    setFile(null); setRows([]); setResult(null); setStep("upload");
  }

  const validCount = rows.filter((r) => r.valid).length;
  const invalidCount = rows.length - validCount;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-3xl">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Gestão Operacional</p>
        <h2 className="text-xl font-extrabold text-[#0f2240]">Importação em Massa</h2>
        <p className="text-sm text-[#4b5e7a] mt-1">Importe múltiplos lançamentos financeiros via arquivo CSV</p>
      </div>

      {/* Template */}
      <div className="flex items-center justify-between bg-white rounded-xl border border-[#e8edf5] p-4">
        <div>
          <p className="text-sm font-bold text-[#0f2240]">Modelo de planilha CSV</p>
          <p className="text-xs text-[#4b5e7a] mt-0.5">Baixe o modelo, preencha e faça o upload</p>
        </div>
        <button onClick={downloadTemplate} className="flex items-center gap-2 text-xs font-bold bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] px-3 py-2 rounded-lg cursor-pointer">
          <Download className="h-3.5 w-3.5" /> Baixar Modelo
        </button>
      </div>

      {/* Unidades disponíveis */}
      <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#e8edf5]">
          <p className="text-xs font-bold uppercase tracking-widest text-[#4b5e7a]">IDs de unidades disponíveis</p>
        </div>
        <div className="p-3 flex flex-wrap gap-2 max-h-32 overflow-y-auto">
          {franchises.map((f) => (
            <div key={f.id} className="bg-[#f8fafd] rounded-lg px-2 py-1">
              <p className="text-xs font-mono text-[#334155]">{f.id}</p>
              <p className="text-xs text-[#4b5e7a]">{f.name}</p>
            </div>
          ))}
        </div>
      </div>

      {step === "upload" && (
        <div
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => inputRef.current?.click()}
          className="border-2 border-dashed border-[#e8edf5] hover:border-blue-500 rounded-xl p-10 text-center cursor-pointer transition-colors"
        >
          <Upload className="h-10 w-10 text-[#4b5e7a] mx-auto mb-3" />
          <p className="text-sm font-bold text-[#0f2240]">Arraste e solte o CSV aqui</p>
          <p className="text-xs text-[#4b5e7a] mt-1">ou clique para selecionar o arquivo</p>
          <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </div>
      )}

      {step === "preview" && rows.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <div className="flex gap-3">
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-center">
                <p className="text-xl font-black text-emerald-600">{validCount}</p>
                <p className="text-xs text-[#4b5e7a]">válidos</p>
              </div>
              {invalidCount > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-center">
                  <p className="text-xl font-black text-red-600">{invalidCount}</p>
                  <p className="text-xs text-[#4b5e7a]">com erro</p>
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={reset} className="text-xs text-[#4b5e7a] hover:text-[#0f2240] cursor-pointer flex items-center gap-1"><X className="h-3.5 w-3.5" />Cancelar</button>
              <button
                onClick={handleImport}
                disabled={importing || validCount === 0}
                className="bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-50 text-[#0f2240] font-bold px-4 py-2 rounded-lg text-sm cursor-pointer"
              >
                {importing ? "Importando..." : `Importar ${validCount} registros`}
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
            <div className="divide-y divide-[#e8edf5] max-h-80 overflow-y-auto">
              {rows.map((r, i) => (
                <div key={i} className={`px-4 py-2.5 flex items-center gap-3 ${!r.valid ? "bg-red-50" : ""}`}>
                  {r.valid ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[#0f2240] truncate">{r.description}</p>
                    <p className="text-xs text-[#4b5e7a]">{r.date} · {r.tenantId}</p>
                    {!r.valid && <p className="text-xs text-red-600">{r.error}</p>}
                  </div>
                  <span className={`text-sm font-bold tabular-nums flex-shrink-0 ${r.amount >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    {r.amount >= 0 ? "+" : ""}{r.amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {step === "done" && result && (
        <div className="space-y-3">
          <div className={`flex items-start gap-3 rounded-xl border p-4 ${result.imported > 0 ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"}`}>
            {result.imported > 0 ? <CheckCircle2 className="h-5 w-5 text-emerald-600 mt-0.5" /> : <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />}
            <div>
              <p className="text-sm font-bold text-[#0f2240]">{result.imported} registros importados com sucesso!</p>
              {result.errors.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {result.errors.map((e, i) => <li key={i} className="text-xs text-red-600">{e}</li>)}
                </ul>
              )}
            </div>
          </div>
          <button onClick={reset} className="text-sm bg-[#f8fafd] hover:bg-[#e8edf5] text-[#0f2240] px-4 py-2 rounded-lg cursor-pointer">
            Nova Importação
          </button>
        </div>
      )}
    </div>
  );
};
