import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { FileSpreadsheet, Scale } from "lucide-react";
import type { PaymentMethod } from "../../types";
import { casarComContratado, lerLinhasAdquirente, resumirTaxas, type LinhaTaxa } from "../../utils/auditoriaTaxas";
import { baixarRelatorio } from "../../utils/exportarRelatorio";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v?: number) => (v == null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

async function lerArquivo(file: File): Promise<unknown[][]> {
  if (/\.(csv|txt)$/i.test(file.name)) {
    const texto = await file.text();
    const sep = (texto.split("\n")[0].match(/;/g) || []).length >= (texto.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
    return texto.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "").trim()));
  }
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out: unknown[][] = [];
  wb.worksheets[0]?.eachRow({ includeEmpty: false }, (row) => { const v = Array.isArray(row.values) ? row.values.slice(1) : []; out.push(v.map((c: any) => (c && typeof c === "object" && "result" in c ? c.result : c && typeof c === "object" && "text" in c ? c.text : c))); });
  return out;
}

/** Confere a taxa cobrada pela adquirente com a taxa contratada (cadastrada acima). Não grava nada. */
export const AuditoriaTaxas: React.FC<{ meios: PaymentMethod[]; escopo: string }> = ({ meios, escopo }) => {
  const [linhas, setLinhas] = useState<LinhaTaxa[]>([]);
  const [arquivo, setArquivo] = useState("");
  const [ignoradas, setIgnoradas] = useState(0);
  const [soDivergentes, setSoDivergentes] = useState(true);
  const resumo = useMemo(() => resumirTaxas(linhas), [linhas]);
  const totalAMais = resumo.reduce((t, r) => t + r.aMais, 0);
  const divergentes = linhas.filter((l) => (l.aMais || 0) > 0);
  const semMeio = linhas.filter((l) => !l.meioId).length;
  const abrir = async (f?: File) => {
    if (!f) return;
    try {
      const r = lerLinhasAdquirente(await lerArquivo(f));
      if (r.erro) { toast.error(r.erro); return; }
      setLinhas(casarComContratado(r.linhas, meios)); setIgnoradas(r.ignoradas); setArquivo(f.name);
      toast.success(`${r.linhas.length} venda(s) lida(s) de ${f.name}.`);
    } catch (e: any) { toast.error(`Não consegui ler o arquivo: ${e?.message || e}`); }
  };
  const exportar = (formato: "pdf" | "xlsx") => void baixarRelatorio({
    titulo: "Auditoria de taxas", escopo, periodo: linhas.length ? `${linhas.map((l) => l.data).filter(Boolean).sort()[0] || "?"} a ${linhas.map((l) => l.data).filter(Boolean).sort().slice(-1)[0] || "?"}`.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3/$2/$1") : "—", filtros: `Arquivo: ${arquivo}`,
    resumo: [{ rotulo: "Cobrado a mais", valor: totalAMais, tipo: "moeda", tom: totalAMais > 0 ? "vermelho" : "verde" }, { rotulo: "Vendas conferidas", valor: linhas.length, tipo: "numero" }, { rotulo: "Vendas com taxa acima", valor: divergentes.length, tipo: "numero", tom: "vermelho" }],
    colunas: [{ titulo: "Forma" }, { titulo: "Bandeira" }, { titulo: "Vendas", tipo: "numero" }, { titulo: "Bruto", tipo: "moeda" }, { titulo: "Taxa cobrada (média)", tipo: "percentual" }, { titulo: "Taxa contratada", tipo: "percentual" }, { titulo: "Cobrado a mais", tipo: "moeda" }],
    linhas: resumo.map((r) => [r.forma, r.bandeira, r.vendas, r.bruto, r.taxaMedia, r.contratada ?? null, r.aMais]),
    total: ["Total", "", linhas.length, resumo.reduce((t, r) => t + r.bruto, 0), null, null, totalAMais],
  }, formato);
  return (
    <div className="space-y-3 rounded-2xl border border-[#e5eaf1] bg-white p-4" aria-label="Auditoria de taxas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#152238]"><Scale className="h-4 w-4 text-[#3c63da]" />Taxa cobrada × taxa contratada</h3>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#3c63da] px-3 py-1.5 text-xs font-bold text-white"><FileSpreadsheet className="h-3.5 w-3.5" />Abrir extrato da adquirente (Excel ou CSV)<input type="file" accept=".csv,.txt,.xlsx" className="hidden" aria-label="Extrato da adquirente" onChange={(e) => { void abrir(e.target.files?.[0]); e.target.value = ""; }} /></label>
      </div>
      <p className="text-[11px] text-[#69778c]">Baixe o extrato de vendas no portal da Cielo, Stone, Rede, PagSeguro, iFood etc. (colunas como Data, Bandeira, Produto, Valor bruto, Valor líquido ou Taxa). O sistema compara cada venda com a taxa cadastrada acima e mostra quanto foi cobrado a mais. Nada é gravado.</p>
      {linhas.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl bg-[#f8fafd] p-3"><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Cobrado a mais</span><b className={`text-lg ${totalAMais > 0 ? "text-red-700" : "text-emerald-700"}`} aria-label="Total cobrado a mais">{brl(totalAMais)}</b></div>
            <div className="rounded-xl bg-[#f8fafd] p-3"><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Vendas conferidas</span><b className="text-lg">{linhas.length}</b>{ignoradas > 0 && <span className="block text-[10px] text-[#8ea1be]">{ignoradas} linha(s) sem valor ignorada(s)</span>}</div>
            <div className="rounded-xl bg-[#f8fafd] p-3"><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Com taxa acima</span><b className="text-lg text-red-700">{divergentes.length}</b></div>
            <div className="rounded-xl bg-[#f8fafd] p-3"><span className="block text-[10px] font-extrabold uppercase text-[#4b5e7a]">Sem taxa cadastrada</span><b className="text-lg text-amber-700">{semMeio}</b>{semMeio > 0 && <span className="block text-[10px] text-[#8ea1be]">cadastre a forma acima</span>}</div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#e5eaf1]">
            <table className="w-full min-w-[640px] text-xs" aria-label="Resumo por forma e bandeira">
              <thead className="bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Forma</th><th className="px-3 py-2 text-left">Bandeira</th><th className="px-3 py-2 text-right">Vendas</th><th className="px-3 py-2 text-right">Bruto</th><th className="px-3 py-2 text-right">Taxa cobrada</th><th className="px-3 py-2 text-right">Contratada</th><th className="px-3 py-2 text-right">A mais</th></tr></thead>
              <tbody className="divide-y divide-[#f0f4f9]">{resumo.map((r) => <tr key={r.chave}><td className="px-3 py-1.5 font-semibold">{r.forma}</td><td className="px-3 py-1.5">{r.bandeira || "—"}</td><td className="px-3 py-1.5 text-right">{r.vendas}</td><td className="px-3 py-1.5 text-right font-mono">{brl(r.bruto)}</td><td className={`px-3 py-1.5 text-right font-mono ${r.contratada != null && r.taxaMedia > r.contratada + 0.05 ? "font-bold text-red-700" : ""}`}>{pct(r.taxaMedia)}</td><td className="px-3 py-1.5 text-right font-mono">{pct(r.contratada)}</td><td className={`px-3 py-1.5 text-right font-mono font-bold ${r.aMais > 0 ? "text-red-700" : "text-emerald-700"}`}>{brl(r.aMais)}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold"><input type="checkbox" checked={soDivergentes} onChange={(e) => setSoDivergentes(e.target.checked)} />Mostrar só as vendas com taxa acima</label>
            <div className="flex gap-2"><button type="button" onClick={() => exportar("pdf")} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">PDF</button><button type="button" onClick={() => exportar("xlsx")} className="rounded-lg bg-[#107c41] px-3 py-1.5 text-xs font-bold text-white">Excel</button></div>
          </div>
          <div className="max-h-72 overflow-auto rounded-xl border border-[#e5eaf1]">
            <table className="w-full min-w-[640px] text-xs" aria-label="Vendas conferidas">
              <thead className="sticky top-0 bg-[#f8fafd] text-[10px] uppercase text-[#4b5e7a]"><tr><th className="px-3 py-2 text-left">Data</th><th className="px-3 py-2 text-left">Forma / bandeira</th><th className="px-3 py-2 text-right">Bruto</th><th className="px-3 py-2 text-right">Líquido</th><th className="px-3 py-2 text-right">Cobrada</th><th className="px-3 py-2 text-right">Contratada</th><th className="px-3 py-2 text-right">A mais</th></tr></thead>
              <tbody className="divide-y divide-[#f0f4f9]">{(soDivergentes ? divergentes : linhas).slice(0, 500).map((l, i) => <tr key={i}><td className="px-3 py-1.5">{l.data.split("-").reverse().join("/")}</td><td className="px-3 py-1.5">{l.forma} {l.bandeira && `· ${l.bandeira}`}</td><td className="px-3 py-1.5 text-right font-mono">{brl(l.bruto)}</td><td className="px-3 py-1.5 text-right font-mono">{brl(l.liquido)}</td><td className="px-3 py-1.5 text-right font-mono">{pct(l.taxaCobrada)}</td><td className="px-3 py-1.5 text-right font-mono">{pct(l.taxaContratada)}</td><td className={`px-3 py-1.5 text-right font-mono ${(l.aMais || 0) > 0 ? "font-bold text-red-700" : ""}`}>{brl(l.aMais || 0)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
