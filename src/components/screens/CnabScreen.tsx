import React, { useState, useMemo } from "react";
import { BillItem } from "../../types";
import { Download, FileText, AlertTriangle, CheckCircle2 } from "lucide-react";

interface Props {
  bills: BillItem[];
  currentTenantId: string;
  companyName?: string;
  companyCNPJ?: string;
}

function fmt(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function parseDateStr(d: string): Date {
  if (!d) return new Date();
  if (d.includes("/")) {
    const [day, month, year] = d.split("/");
    return new Date(Number(year), Number(month) - 1, Number(day));
  }
  return new Date(d);
}

function dateToCnab(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}${String(d.getMonth() + 1).padStart(2, "0")}${d.getFullYear()}`;
}

function padRight(s: string, len: number, fill = " "): string {
  return String(s || "").slice(0, len).padEnd(len, fill);
}

function padLeft(s: string | number, len: number, fill = "0"): string {
  return String(s || "0").slice(0, len).padStart(len, fill);
}

function generateCnab240(bills: BillItem[], empresa: string, cnpj: string): string {
  const lines: string[] = [];
  const hoje = new Date();

  // Header de arquivo
  const headerArquivo = [
    "341",           // banco
    "0001",          // lote
    "0",             // tipo registro
    " ".repeat(9),   // uso exclusivo
    "2",             // tipo inscrição (2=CNPJ)
    padLeft(cnpj.replace(/\D/g, ""), 14),
    " ".repeat(20),  // conv agencia
    padLeft("0", 6), // agência
    " ",             // dígito agência
    padLeft("0", 12),// conta
    " ",             // dígito conta
    " ",             // dígito ag/conta
    padRight(empresa, 30),
    padRight("BANCO ITAU SA", 30),
    padRight("", 10),
    "1",             // código remessa
    dateToCnab(hoje),
    padLeft(String(hoje.getHours()) + String(hoje.getMinutes()) + String(hoje.getSeconds()), 6),
    padLeft("1", 6), // nseq
    "030",           // versão layout
    padLeft("0", 5), // densidade
    " ".repeat(20),
    " ".repeat(20),
    " ".repeat(29),
  ].join("");
  lines.push(headerArquivo.slice(0, 240));

  // Header de lote
  const headerLote = [
    "341", "0001", "1", "C", "20", "2",
    padLeft(cnpj.replace(/\D/g, ""), 14),
    " ".repeat(4), padLeft("0", 6), " ", padLeft("0", 12), " ", " ",
    padRight(empresa, 30),
    padRight("", 40), padRight("", 40), padRight("", 40),
    padLeft("0", 8), padLeft("0", 6), " ", padLeft("0", 12), " ", " ",
    padLeft("1", 6), padLeft("0", 5), " ".repeat(31),
  ].join("");
  lines.push(headerLote.slice(0, 240));

  let seq = 1;
  for (const b of bills) {
    const vencimento = b.vencimento ? parseDateStr(b.vencimento) : hoje;
    const valor = Math.abs(b.value || 0);
    const valorStr = padLeft(String(Math.round(valor * 100)), 15);
    const descricao = b.desc || b.apelido || "PAGAMENTO";
    // Segmento A
    const segA = [
      "341", "0001", "3", padLeft(String(seq++), 5), "A", "0", "000",
      padLeft("0", 3), padLeft("0", 5), " ", padLeft("0", 12), " ", " ",
      padRight(descricao, 30),
      dateToCnab(vencimento), "BRL", padLeft("0", 15), padLeft("0", 15),
      valorStr, padLeft("0", 15), padLeft("0", 15), padRight("", 25),
      "01", "0", padLeft("0", 15), "0", "0", padLeft("0", 5), " ".repeat(26),
    ].join("");
    lines.push(segA.slice(0, 240));

    // Segmento B
    const segB = [
      "341", "0001", "3", padLeft(String(seq++), 5), "B", " ".repeat(13),
      "2", padLeft(cnpj.replace(/\D/g, ""), 14),
      padRight(descricao, 32),
      dateToCnab(vencimento), valorStr, padLeft("0", 15), padLeft("0", 15),
      padLeft("0", 15), " ".repeat(12), " ".repeat(10), " ".repeat(12),
      padLeft("0", 8), " ".repeat(3),
    ].join("");
    lines.push(segB.slice(0, 240));
  }

  // Trailer de lote
  const totalValor = bills.reduce((acc, b) => acc + Math.abs(b.value || 0), 0);
  const trailerLote = [
    "341", "0001", "5", " ".repeat(9),
    padLeft(String(lines.length - 1), 6),
    padLeft(String(bills.length), 6),
    padLeft(String(Math.round(totalValor * 100)), 18),
    padLeft("0", 6), padLeft("0", 6), padLeft("0", 18),
    padLeft("0", 6), padLeft("0", 6), padLeft("0", 18),
    " ".repeat(8), padLeft("0", 5), " ".repeat(117),
  ].join("");
  lines.push(trailerLote.slice(0, 240));

  // Trailer de arquivo
  const trailerArquivo = [
    "341", "9999", "9", " ".repeat(9),
    padLeft("1", 6), padLeft(String(lines.length + 1), 6),
    " ".repeat(6), padLeft(String(bills.length), 6), " ".repeat(205),
  ].join("");
  lines.push(trailerArquivo.slice(0, 240));

  return lines.join("\n");
}

export const CnabScreen: React.FC<Props> = ({ bills, currentTenantId, companyName = "EMPRESA FRANQUIADORA", companyCNPJ = "00000000000000" }) => {
  const [mesRef, setMesRef] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [formato, setFormato] = useState<"240" | "150">("240");
  const [generated, setGenerated] = useState(false);

  const billsFiltradas = useMemo(() => {
    return (bills || []).filter((b) => {
      if (currentTenantId && currentTenantId !== "all" && b.tenantId !== currentTenantId) return false;
      if (!b.vencimento) return false;
      const d = parseDateStr(b.vencimento);
      const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return mes === mesRef;
    });
  }, [bills, currentTenantId, mesRef]);

  const totalValor = billsFiltradas.reduce((acc, b) => acc + Math.abs(b.value || 0), 0);

  function handleDownload() {
    const conteudo = generateCnab240(billsFiltradas, companyName, companyCNPJ);
    const blob = new Blob([conteudo], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cnab${formato}_${mesRef.replace("-", "")}.rem`;
    a.click();
    URL.revokeObjectURL(url);
    setGenerated(true);
    setTimeout(() => setGenerated(false), 3000);
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-2xl">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb] mb-1">Financeiro</p>
        <h2 className="text-xl font-extrabold text-[#0f2240]">Geração de Arquivo CNAB</h2>
        <p className="text-sm text-[#4b5e7a] mt-1">Exporte remessas bancárias no padrão CNAB para pagamentos em lote</p>
      </div>

      <div className="bg-[#eff6ff] border border-blue-200 rounded-xl p-4 text-xs text-[#334155] space-y-1">
        <p className="font-bold text-[#1d4ed8]">O que é CNAB?</p>
        <p>CNAB (Centro Nacional de Automação Bancária) é o padrão utilizado pelos bancos brasileiros para processar pagamentos em lote. Com o arquivo gerado aqui, você pode importar diretamente no internet banking para pagar múltiplas contas de uma vez.</p>
      </div>

      <div className="bg-white rounded-xl border border-[#e8edf5] p-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[#4b5e7a] block mb-1">Mês de referência</label>
            <input
              type="month"
              value={mesRef}
              onChange={(e) => setMesRef(e.target.value)}
              className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
            />
          </div>
          <div>
            <label className="text-xs text-[#4b5e7a] block mb-1">Formato</label>
            <select
              value={formato}
              onChange={(e) => setFormato(e.target.value as "240" | "150")}
              className="w-full bg-white border border-[#e8edf5] rounded-lg px-3 py-2 text-sm text-[#152238] focus:outline-none focus:border-[#3c63da]"
            >
              <option value="240">CNAB 240 (padrão Febraban)</option>
              <option value="150">CNAB 150 (versão simplificada)</option>
            </select>
          </div>
        </div>

        {/* Resumo */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-[#f8fafd] rounded-lg p-3 text-center">
            <p className="text-xl font-black text-[#0f2240] tabular-nums">{billsFiltradas.length}</p>
            <p className="text-xs text-[#4b5e7a] mt-0.5">registros</p>
          </div>
          <div className="bg-[#f8fafd] rounded-lg p-3 text-center col-span-2">
            <p className="text-xl font-black text-[#2563eb] tabular-nums">{fmt(totalValor)}</p>
            <p className="text-xs text-[#4b5e7a] mt-0.5">valor total</p>
          </div>
        </div>

        {billsFiltradas.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-amber-700 bg-[#fffbeb] border border-amber-200 rounded-lg p-3">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            Nenhum lançamento encontrado para {mesRef}. Verifique os cadastros em Pagamentos e Despesas.
          </div>
        ) : (
          <button
            onClick={handleDownload}
            className="w-full flex items-center justify-center gap-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-[#0f2240] font-bold py-3 rounded-lg cursor-pointer transition-colors"
          >
            {generated ? (
              <><CheckCircle2 className="h-5 w-5" /> Arquivo gerado!</>
            ) : (
              <><Download className="h-5 w-5" /> Gerar e Baixar CNAB {formato}</>
            )}
          </button>
        )}
      </div>

      {/* Preview */}
      {billsFiltradas.length > 0 && (
        <div className="bg-white rounded-xl border border-[#e8edf5] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#e8edf5] flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#4b5e7a]" />
            <span className="text-xs font-bold uppercase tracking-widest text-[#4b5e7a]">
              Prévia dos lançamentos ({billsFiltradas.length})
            </span>
          </div>
          <div className="divide-y divide-[#e8edf5] max-h-64 overflow-y-auto">
            {billsFiltradas.map((b) => (
              <div key={b.id} className="px-4 py-2.5 flex items-center justify-between">
                <div>
                  <p className="text-sm text-[#0f2240]">{b.desc || b.apelido || b.cat || "Sem descrição"}</p>
                  <p className="text-xs text-[#4b5e7a]">{b.vencimento}</p>
                </div>
                <span className="text-sm font-bold text-[#334155] tabular-nums">{fmt(Math.abs(b.value || 0))}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
