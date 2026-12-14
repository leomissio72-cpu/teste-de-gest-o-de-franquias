import React, { useEffect, useState } from "react";
import { Anexos, type AnexoRef } from "../comum/Anexos";
import { HistoricoRegistro } from "../comum/HistoricoRegistro";
import { useGlobalDateFilter, dataNoPeriodo, descreverPeriodo } from "../DateFilterContext";
import { DateMultiFilter } from "../DateMultiFilter";
import { ExportBar } from "../ExportBar";
import { FiltroCategoria, PeriodoRapido, naCategoria, rotuloCategorias } from "../comum/FiltroPeriodoCategoria";
import toast from "react-hot-toast";
import { ManualEntry, ScreenType, FranchiseUnit, Business } from "../../types";
import { CATEGORIAS_DESPESA, GRUPOS_DRE, ROTULO_GRUPO, classifyExpense, explicarClassificacao, formatBrl, formatBrl2 } from "../../utils/calculations";
import { isIntercompanyEntry } from "../../utils/intercompany";
import { detectApelido } from "../../utils/apelidos";
import { escopoAtual, noEscopo } from "../../utils/escopo";
import { unidadeEfetiva } from "../../utils/lancamentosVisao";
import {
  FilePenLine,
  Plus,
  Trash2,
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Layers,
  Sparkles,
  Repeat,
  CalendarRange,
  CheckCircle2,
  Download
} from "lucide-react";

interface LancamentosScreenProps {
  currentTenantId: string;
  /** Franquia (marca) escolhida no menu; "all" = rede toda. */
  currentBusinessId?: string;
  franchises: FranchiseUnit[];
  businesses: Business[];
  manualEntries: ManualEntry[];
  onCreateEntry: (entry: Partial<ManualEntry>) => Promise<void>;
  onCreateBulkEntries?: (entries: Array<Partial<ManualEntry>>) => Promise<void>;
  onUpdateEntry?: (id: string, patch: Partial<ManualEntry>) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onNavigate: (screen: ScreenType) => void;
}

function addMonthsToDate(baseDateStr: string, monthsToAdd: number): string {
  try {
    const parts = baseDateStr.split("-");
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);

    const targetDate = new Date(year, month + monthsToAdd, day);
    if (targetDate.getDate() !== day) {
      targetDate.setDate(0);
    }
    const y = targetDate.getFullYear();
    const m = String(targetDate.getMonth() + 1).padStart(2, "0");
    const d = String(targetDate.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  } catch (e) {
    return baseDateStr;
  }
}

export const LancamentosScreen: React.FC<LancamentosScreenProps> = ({
  currentTenantId,
  currentBusinessId = "all",
  franchises,
  businesses,
  manualEntries,
  onCreateEntry,
  onCreateBulkEntries,
  onUpdateEntry,
  onDeleteEntry,
  onNavigate,
}) => {
  const [entryType, setEntryType] = useState<"entrada" | "despesa">("entrada");
  const [filterType, setFilterType] = useState<"all" | "entrada" | "despesa">("all");
  const [filterCompany, setFilterCompany] = useState<string>("all");
  // Unidade do lançamento novo: a do menu, se for uma loja; senão a pessoa escolhe (obrigatório).
  const escopoMenu = escopoAtual(currentTenantId, currentBusinessId, franchises);
  const lojasNoFiltro = escopoMenu.unidades;
  const [unidadeNova, setUnidadeNova] = useState<string>("");
  useEffect(() => {
    setUnidadeNova(escopoMenu.unidade ? escopoMenu.unidade.id : escopoMenu.unidades.length === 1 ? escopoMenu.unidades[0].id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTenantId, currentBusinessId, franchises.length]);
  // Trocar o filtro lateral volta o seletor da página para "todas do filtro".
  useEffect(() => { setFilterCompany("all"); }, [currentTenantId]);
  const [datas, setDatas] = useGlobalDateFilter();

  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [value, setValue] = useState<string>("");
  const [desc, setDesc] = useState<string>("");
  const [catId, setCatId] = useState<string>("receita");
  const [dreGrupo, setDreGrupo] = useState<"" | "cmv" | "cmo" | "outra" | "imposto">("");
  const [payMethod, setPayMethod] = useState<string>("pix");
  const [note, setNote] = useState<string>("");
  const [recurrence, setRecurrence] = useState<string>("1");
  const [recurringValue, setRecurringValue] = useState<string>("");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [anexos, setAnexos] = useState<AnexoRef[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const handleStartEdit = (e: ManualEntry) => {
    setEditingEntryId(e.id);
    setEntryType(e.type);
    setDate(e.date);
    setValue(String(e.value));
    setDesc(e.desc.replace(/\s\(\d+\/\d+\)$/, ""));
    setCatId(e.catId || (e.type === "entrada" ? "receita" : "outros"));
    setDreGrupo((e.dreGrupo as any) || "");
    // Unidade atual do lançamento (se estiver sem unidade, a pessoa escolhe aqui).
    const u = unidadeEfetiva(e.tenant, franchises);
    setUnidadeNova(franchises.some((f) => f.id === u) ? u : "");
    setTimeout(() => { try { document.getElementById("form-lancamento")?.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {} }, 50);
    setPayMethod(e.pay || "pix");
    setNote(e.note || "");
    setAnexos(e.anexos || []);
    setRecurrence("1");
  };

  const isRede = currentTenantId === "dono" || currentTenantId === "equipe" || currentTenantId.startsWith("biz") || businesses.some((b) => b.id === currentTenantId);

  const entradaCategories = [
    { id: "receita", name: "Receita operacional" },
    { id: "servicos", name: "Serviços e eventos avulsos" },
    { id: "outros_in", name: "Outras entradas operacionais" },
  ];

  const despesaCategories = CATEGORIAS_DESPESA;

  const currentCategories = entryType === "entrada" ? entradaCategories : despesaCategories;

  const [filterCat, setFilterCat] = useState<string[]>([]);
  const visibleEntries = manualEntries.filter((e) => {
    if (!naCategoria(filterCat, e.catName)) return false;
    if (!noEscopo(e.tenant, escopoMenu, franchises)) return false;

    // Filter by Company / Business / Unit
    if (filterCompany !== "all") {
      if (e.tenant !== filterCompany) {
        const u = franchises.find((f) => f.id === e.tenant);
        if (!u || u.businessId !== filterCompany) return false;
      }
    }

    // Filter by Type (Entrada / Despesa)
    if (filterType !== "all" && e.type !== filterType) return false;

    // Período global (anos, meses, dias e intervalo de datas)
    if (!dataNoPeriodo(e.date, datas)) return false;

    return true;
  });

  const totalEntradas = manualEntries
    .filter((e) => noEscopo(e.tenant, escopoMenu, franchises) && e.type === "entrada" && !isIntercompanyEntry(e))
    .reduce((s, e) => s + (Number(e.value) || 0), 0);

  const totalDespesas = manualEntries
    .filter((e) => noEscopo(e.tenant, escopoMenu, franchises) && e.type === "despesa" && !isIntercompanyEntry(e))
    .reduce((s, e) => s + (Number(e.value) || 0), 0);

  const saldoManual = totalEntradas - totalDespesas;

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const numVal = parseFloat(value || "0");
    if (!desc.trim() || numVal <= 0 || !date) {
      alert("Por favor, preencha a data, descrição e um valor positivo.");
      return;
    }

    const catObj = currentCategories.find((c) => c.id === catId) || currentCategories[0];
    setIsSubmitting(true);
    try {
      if (editingEntryId && onUpdateEntry) {
        const detected = detectApelido(desc.trim(), catObj?.name);
        if (unidadeNova && !franchises.some((f) => f.id === unidadeNova)) { toast.error("Escolha a unidade do lançamento."); setIsSubmitting(false); return; }
        await onUpdateEntry(editingEntryId, {
          ...(unidadeNova ? { tenant: unidadeNova } : {}),
          type: entryType,
          date,
          value: numVal,
          desc: desc.trim(),
          apelido: detected.apelido,
          catId: catObj?.id || (entryType === "entrada" ? "receita" : "outros"),
          catName: catObj?.name || (entryType === "entrada" ? "Receita operacional" : "Outros / Tarifas"),
          pay: payMethod,
          note: note.trim(),
          dreGrupo: entryType === "despesa" && dreGrupo ? dreGrupo : undefined,
          ...(anexos.length ? { anexos } : { anexos: undefined }),
        });
        setSuccessToast(`✓ Lançamento atualizado com sucesso!`);
        setEditingEntryId(null);
      } else {
        const numMonths = Math.min(60, Math.max(1, parseInt(recurrence, 10) || 1));
        const targetTenant = unidadeNova;
        if (!franchises.some((f) => f.id === targetTenant)) {
          toast.error("Escolha a unidade do lançamento.");
          setIsSubmitting(false);
          return;
        }

        if (numMonths > 1) {
          const recVal = parseFloat(recurringValue.trim() || value || "0");
          const recurringList: Array<Partial<ManualEntry>> = [];
          for (let i = 0; i < numMonths; i++) {
            const entryDate = addMonthsToDate(date, i);
            const entryDesc = `${desc.trim()} (${i + 1}/${numMonths})`;
            const detected = detectApelido(entryDesc, catObj?.name);
            recurringList.push({
              tenant: targetTenant,
              type: entryType,
              date: entryDate,
              value: recVal,
              desc: entryDesc,
              apelido: detected.apelido,
              catId: catObj?.id || (entryType === "entrada" ? "receita" : "outros"),
              catName: catObj?.name || (entryType === "entrada" ? "Receita operacional" : "Outros / Tarifas"),
              pay: payMethod,
              ...(entryType === "despesa" && dreGrupo ? { dreGrupo } : {}),
              note: note.trim() ? `${note.trim()} [Recorrente ${i + 1}/${numMonths} - R$ ${recVal.toFixed(2)}]` : `[Recorrente ${i + 1}/${numMonths} - R$ ${recVal.toFixed(2)}]`,
            });
          }

          if (onCreateBulkEntries) {
            await onCreateBulkEntries(recurringList);
          } else {
            for (const item of recurringList) {
              await onCreateEntry(item);
            }
          }

          setSuccessToast(`✓ ${numMonths} lançamentos recorrentes no valor de R$ ${recVal.toFixed(2)} gerados com sucesso!`);
        } else {
          const detected = detectApelido(desc.trim(), catObj?.name);
          await onCreateEntry({
            tenant: targetTenant,
            type: entryType,
            date,
            value: numVal,
            desc: desc.trim(),
            apelido: detected.apelido,
            catId: catObj?.id || (entryType === "entrada" ? "receita" : "outros"),
            catName: catObj?.name || (entryType === "entrada" ? "Receita operacional" : "Outros / Tarifas"),
            pay: payMethod,
            note: note.trim(),
            ...(entryType === "despesa" && dreGrupo ? { dreGrupo } : {}),
            ...(anexos.length ? { anexos } : {}),
          });

          toast.success("Lançamento salvo com sucesso no banco de dados!");
        }
      }

      setValue("");
      setDesc("");
      setNote("");
      setAnexos([]);
      setRecurrence("1");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar lançamento");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadPdf = () => {
    const dateStr = new Date().toLocaleDateString("pt-BR");
    let rowsHtml = "";
    let totalEntradasFiltered = 0;
    let totalDespesasFiltered = 0;

    visibleEntries.forEach((e) => {
      const isEntrada = e.type === "entrada";
      // Transferência entre empresas aparece na lista, mas não soma nos totais.
      const onlyRecord = isIntercompanyEntry(e);
      if (onlyRecord) { /* apenas registro */ }
      else if (isEntrada) totalEntradasFiltered += e.value;
      else totalDespesasFiltered += e.value;

      rowsHtml += `
        <tr>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${new Date(e.date + "T12:00:00").toLocaleDateString("pt-BR")}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:bold;color:${isEntrada ? "#047857" : "#991b1b"};">${isEntrada ? "Entrada" : "Despesa"}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${e.desc} ${onlyRecord ? `<br/><small style="color:#6d28d9;font-weight:bold;">Entre empresas — apenas registro, fora dos totais</small>` : ""} ${e.note ? `<br/><small style="color:#64748b;">${e.note}</small>` : ""}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${e.apelido || "-"}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-transform:uppercase;">${e.pay || "-"}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:bold;color:${isEntrada ? "#047857" : "#991b1b"};">${isEntrada ? "+" : "-"} ${formatBrl2(e.value)}</td>
        </tr>
      `;
    });

    const saldoFiltered = totalEntradasFiltered - totalDespesasFiltered;

    const htmlContent = `<!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <title>Relatório de Lançamentos Manuais</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 20px; color: #1e293b; font-size: 11px; }
        .header { border-bottom: 2px solid #3c63da; padding-bottom: 8px; margin-bottom: 14px; }
        .title { font-size: 16px; font-weight: 800; color: #0f172a; margin: 0; }
        .meta { font-size: 10px; color: #475569; margin-top: 4px; display: flex; gap: 12px; flex-wrap: wrap; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th { background: #f8fafc; color: #64748b; text-transform: uppercase; font-size: 9px; padding: 6px 8px; border-bottom: 2px solid #cbd5e1; text-align: left; }
        .summary { margin-top: 15px; padding: 10px; background: #f8faff; border: 1px solid #e2e8f0; border-radius: 6px; display: flex; justify-content: space-between; font-weight: bold; }
        @media print { body { margin: 10mm; } @page { size: landscape; margin: 10mm; } }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 class="title">Relatório de Lançamentos Manuais</h1>
        <div class="meta">
          <span><strong>Empresa/Unidade:</strong> ${filterCompany === "all" ? "Todas" : filterCompany}</span>
          <span><strong>Tipo:</strong> ${filterType === "all" ? "Todos" : filterType}</span>
          <span><strong>Período:</strong> ${descreverPeriodo(datas)}</span>${filterCat.length ? `<span><strong>Categoria:</strong> ${rotuloCategorias(filterCat)}</span>` : ""}
          <span><strong>Emissão:</strong> ${dateStr}</span>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Tipo</th>
            <th>Descrição</th>
            <th>Apelido</th>
            <th>Pagamento</th>
            <th style="text-align:right;">Valor (R$)</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;padding:12px;">Nenhum lançamento encontrado para os filtros selecionados.</td></tr>'}</tbody>
      </table>
      <div class="summary">
        <span>Total Entradas: ${formatBrl2(totalEntradasFiltered)}</span>
        <span>Total Despesas: ${formatBrl2(totalDespesasFiltered)}</span>
        <span>Saldo Líquido: ${formatBrl2(saldoFiltered)}</span>
      </div>
    </body>
    </html>`;

    const oldFrame = document.getElementById("lancamentos-print-iframe");
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "lancamentos-print-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "none";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(htmlContent);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      }, 350);
    }
  };

  return (
    <div className="space-y-3.5 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs text-[#69778c]">
            Registre entradas e saídas avulsas. Lançamentos alimentam diretamente o DRE.
          </p>
        </div>

      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[#e5eaf1] bg-white p-4.5 shadow-xs">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c] block">
            Entradas Manuais
          </span>
          <strong className="text-2xl font-extrabold text-[#118464] block mt-1">
            {formatBrl(totalEntradas)}
          </strong>
          <small className="text-[11px] text-[#69778c] block mt-0.5">Lançadas no período</small>
        </div>

        <div className="rounded-xl border border-[#e5eaf1] bg-white p-4.5 shadow-xs">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c] block">
            Despesas Manuais
          </span>
          <strong className="text-2xl font-extrabold text-[#991b1b] block mt-1">
            {formatBrl(totalDespesas)}
          </strong>
          <small className="text-[11px] text-[#69778c] block mt-0.5">Contas e saídas avulsas</small>
        </div>

        <div className="rounded-xl border border-[#e5eaf1] bg-white p-4.5 shadow-xs">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c] block">
            Saldo Líquido Manual
          </span>
          <strong
            className={`text-2xl font-extrabold block mt-1 ${
              saldoManual >= 0 ? "text-[#3c63da]" : "text-[#991b1b]"
            }`}
          >
            {formatBrl(saldoManual)}
          </strong>
          <small className="text-[11px] text-[#69778c] block mt-0.5">Entradas − Despesas</small>
        </div>

        <div className="rounded-xl border border-[#e5eaf1] bg-white p-4.5 shadow-xs">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c] block">
            Total de Registros
          </span>
          <strong className="text-2xl font-extrabold text-[#152238] block mt-1">
            {manualEntries.length}
          </strong>
          <small className="text-[11px] text-[#69778c] block mt-0.5">Persistidos</small>
        </div>
      </div>

      {/* Form + List Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Form Card */}
        <div className="rounded-2xl border border-[#e5eaf1] bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#e5eaf1] pb-3">
            <h3 className="text-sm font-bold text-[#152238]">
              {editingEntryId ? "Editar Lançamento" : "Novo Lançamento"}
            </h3>
            {editingEntryId && (
              <button
                type="button"
                onClick={() => {
                  setEditingEntryId(null); setAnexos([]);
                  setValue("");
                  setDesc("");
                  setNote("");
                }}
                className="text-[11px] font-bold text-[#3c63da] hover:underline cursor-pointer"
              >
                Cancelar Edição
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setEntryType("entrada");
                setCatId("receita");
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                entryType === "entrada"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "border border-[#e5eaf1] bg-[#f8faff] text-[#69778c]"
              }`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Entrada</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryType("despesa");
                setCatId("aluguel");
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                entryType === "despesa"
                  ? "bg-red-600 text-white shadow-xs"
                  : "border border-[#e5eaf1] bg-[#f8faff] text-[#69778c]"
              }`}
            >
              <ArrowDownRight className="h-3.5 w-3.5" />
              <span>Despesa</span>
            </button>
          </div>

          <form id="form-lancamento" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {(
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Unidade <span className="text-red-500">*</span>
                </label>
                <select
                  value={unidadeNova}
                  onChange={(e) => setUnidadeNova(e.target.value)}
                  aria-label="Unidade do lançamento"
                  className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none ${unidadeNova ? "border-[#e5eaf1]" : "border-amber-400"}`}
                >
                  <option value="">Escolha a unidade…</option>
                  {(editingEntryId && unidadeNova && !escopoMenu.unidades.some((f) => f.id === unidadeNova) ? [...escopoMenu.unidades, ...franchises.filter((f) => f.id === unidadeNova)] : editingEntryId && !unidadeNova ? franchises : escopoMenu.unidades).map((f) => (
                    <option key={f.id} value={f.id}>{f.name}{businesses.length > 1 ? ` — ${businesses.find((b) => b.id === f.businessId)?.name || ""}` : ""}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                Data do Lançamento
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                Valor (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-mono font-bold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                Descrição
              </label>
              <input
                type="text"
                placeholder="Ex.: Aluguel do mês / Venda corporativa"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-medium text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none"
              />
            </div>



            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Categoria</label>
              <select value={catId} onChange={(e) => setCatId(e.target.value)} aria-label="Categoria do lançamento" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none">
                {currentCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {entryType === "despesa" && (
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Classificação no DRE / Analítico</label>
                <select value={dreGrupo} onChange={(e) => setDreGrupo(e.target.value as any)} aria-label="Classificação no DRE" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none">
                  {GRUPOS_DRE.map((g) => <option key={g.v} value={g.v}>{g.v ? g.l : `Automático — ${ROTULO_GRUPO[classifyExpense({ catId, catName: currentCategories.find((c) => c.id === catId)?.name || "", desc })]}`}</option>)}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                Forma de Pagamento
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none"
              >
                <option value="pix">PIX</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="debito">Cartão Débito</option>
                <option value="credito">Cartão Crédito</option>
                <option value="boleto">Boleto Bancário</option>
                <option value="transferencia">Transferência / TED</option>
              </select>
            </div>

            {/* Recorrência */}
            <div className="pt-2 border-t border-[#f0f4f9]">
              <div className="flex items-center justify-between mb-1.5">
                <label className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-[#3c63da]">
                  <Repeat className="h-3 w-3" />
                  <span>Recorrência Mensal</span>
                </label>
                <span className="text-[10px] font-bold text-[#69778c]">
                  {!(Number(recurrence) > 1) ? "Lançamento Avulso" : `${recurrence} parcelas mensais`}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-[#48566a]">Repetir por quantos meses?
                <input type="number" inputMode="numeric" min={1} max={60} value={recurrence} placeholder="1" onChange={(e) => setRecurrence(e.target.value === "" ? "" : String(Math.min(60, Math.max(0, Math.floor(Number(e.target.value) || 0)))))} onBlur={() => { if (!(Number(recurrence) >= 1)) setRecurrence("1"); }} aria-label="Quantidade de meses da recorrência" className="w-24 rounded-lg border border-[#cfd8e8] bg-white px-2 py-2 text-center text-sm font-bold text-[#152238] focus:border-[#3c63da] focus:outline-none" />
                <span className="font-normal text-[#69778c]">digite o número (1 = avulso; até 60)</span>
              </label>

              {Number(recurrence) > 1 && (
                <div className="mt-2.5 p-3 rounded-xl bg-[#edf2ff] border border-[#3c63da]/25 space-y-2 text-[11px] animate-in fade-in duration-150">
                  <div className="flex items-center justify-between font-bold text-[#3c63da]">
                    <span className="flex items-center gap-1.5">
                      <CalendarRange className="h-3.5 w-3.5" />
                      <span>Configurar Valor da Recorrência</span>
                    </span>
                    <span className="text-[10px] bg-[#3c63da] text-white px-2 py-0.5 rounded-full font-bold">
                      {recurrence} meses
                    </span>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-[#152238] mb-1">
                      Valor de Cada Parcela Recorrente (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={value || "0,00"}
                      value={recurringValue}
                      onChange={(e) => setRecurringValue(e.target.value)}
                      className="w-full rounded-lg border border-[#3c63da]/40 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-[#152238] focus:border-[#3c63da] focus:outline-none shadow-2xs"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                Observações (Opcional)
              </label>
              <textarea
                rows={2}
                placeholder="Detalhes ou número do documento"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-medium text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none resize-none"
              />
            </div>

            <Anexos anexos={anexos} onChange={setAnexos} tenantId={unidadeNova || undefined} rotulo="Comprovante, nota ou boleto (opcional)" />
            {editingEntryId && <HistoricoRegistro registroId={editingEntryId} />}

            {successToast && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                <span>{successToast}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#3c63da] py-2.5 text-xs font-bold text-white hover:bg-[#2f52c0] shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>
                {isSubmitting
                  ? "Salvando..."
                  : editingEntryId
                  ? "Atualizar Lançamento"
                  : Number(recurrence) > 1
                  ? `Salvar ${recurrence} Lançamentos Recorrentes`
                  : "Salvar Lançamento"}
              </span>
            </button>
          </form>
        </div>

        {/* History Table with Advanced Filters & PDF Export */}
        <div className="lg:col-span-2 rounded-2xl border border-[#e5eaf1] bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e5eaf1]">
            <div>
              <h3 className="text-sm font-bold text-[#152238]">Histórico de Lançamentos</h3>
              <p className="text-[11px] text-[#69778c]">Filtre por empresa, período, dia, mês, ano ou tipo e baixe o relatório em PDF.</p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="flex items-center gap-1.5 rounded-xl border border-[#3c63da]/30 bg-[#edf2ff] px-3 py-1.5 text-xs font-bold text-[#3c63da] hover:bg-[#dfe8fe] transition-all cursor-pointer shadow-2xs"
                title="Baixar PDF considerando os filtros aplicados"
              >
                <Download className="h-3.5 w-3.5 text-[#3c63da]" />
                <span>Baixar PDF</span>
              </button>
            </div>
          </div>

          {/* Advanced Filters Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 bg-[#f8faff] rounded-xl border border-[#e5eaf1] text-xs">
            {/* Empresa / Unidade: só o que está dentro do filtro lateral */}
            {lojasNoFiltro.length > 1 && <div>
              <label className="block text-[9px] font-extrabold uppercase text-[#69778c] mb-1">Empresa / Unidade</label>
              <select
                value={filterCompany}
                onChange={(e) => setFilterCompany(e.target.value)}
                className="w-full rounded-lg border border-[#e5eaf1] bg-white px-2 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none"
              >
                <option value="all">Todas as unidades do filtro</option>
                {businesses.filter((b) => lojasNoFiltro.some((f) => f.businessId === b.id)).length > 1 && businesses.filter((b) => lojasNoFiltro.some((f) => f.businessId === b.id)).map((b) => (
                  <option key={b.id} value={b.id}>Marca: {b.name}</option>
                ))}
                {lojasNoFiltro.map((f) => (
                  <option key={f.id} value={f.id}>Unidade: {f.name} ({f.code})</option>
                ))}
              </select>
            </div>}

            {/* Tipo */}
            <div>
              <label className="block text-[9px] font-extrabold uppercase text-[#69778c] mb-1">Tipo</label>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as any)}
                className="w-full rounded-lg border border-[#e5eaf1] bg-white px-2 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none"
              >
                <option value="all">Entradas & Despesas</option>
                <option value="entrada">Somente Entradas</option>
                <option value="despesa">Somente Despesas</option>
              </select>
            </div>

          </div>

          <div className="mb-3 rounded-xl border border-[#eef2f8] bg-[#fbfcff] p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <PeriodoRapido selection={datas} onChange={setDatas} />
              <FiltroCategoria valor={filterCat} onChange={setFilterCat} categorias={manualEntries.map((e) => e.catName || "")} />
            </div>
            <DateMultiFilter selection={datas} onChange={setDatas} />
            <div className="mt-2 flex justify-end">
              <ExportBar
                nome="Lançamentos"
                subtitulo={`Período: ${descreverPeriodo(datas)}${filterCat.length ? ` · Categoria: ${rotuloCategorias(filterCat)}` : ""}`}
                linhas={visibleEntries}
                colunas={[
                  { titulo: "Data", valor: (e: any) => (e.date ? e.date.split("-").reverse().join("/") : "") },
                  { titulo: "Unidade", valor: (e: any) => franchises.find((f) => f.id === e.tenant)?.name || (e.tenant === "dono" ? "Matriz" : e.tenant) },
                  { titulo: "Tipo", valor: (e: any) => (e.type === "entrada" ? "Entrada" : "Despesa") },
                  { titulo: "Descrição", valor: (e: any) => e.desc || "" },
                  { titulo: "Categoria", valor: (e: any) => e.catName || "" },
                  { titulo: "Forma de pagamento", valor: (e: any) => e.pay || "" },
                  { titulo: "Valor", valor: (e: any) => Number(e.value) || 0, numero: true },
                ]}
              />
            </div>
          </div>

          <div className="max-h-[460px] overflow-y-auto pr-1">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#f8f9fc] text-[#69778c] uppercase text-[9px] tracking-wider border-b border-[#e5eaf1]">
                  <th className="p-3">Data</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Descrição</th>
                  <th className="p-3">Apelido / Tag</th>
                  <th className="p-3">Pagamento</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5eaf1]">
                {visibleEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#69778c]">
                      Nenhum lançamento manual encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  visibleEntries.map((e) => {
                    const isEntrada = e.type === "entrada";
                    const apelidoVal = e.apelido || detectApelido(e.desc, e.catName).apelido;
                    return (
                      <tr key={e.id} className="hover:bg-[#f8faff] transition-colors">
                        <td className="p-3 text-[#69778c] whitespace-nowrap">
                          {new Date(e.date + "T12:00:00").toLocaleDateString("pt-BR")}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                              isEntrada
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {isEntrada ? "Entrada" : "Despesa"}
                          </span>
                          {!isEntrada && !isIntercompanyEntry(e) && (() => {
                            const cl = explicarClassificacao(e);
                            const cor = cl.grupo === "cmv" ? "bg-orange-100 text-orange-800 border-orange-300" : cl.grupo === "cmo" ? "bg-purple-100 text-purple-800 border-purple-300" : cl.grupo === "imposto" ? "bg-slate-200 text-slate-700 border-slate-300" : "bg-sky-50 text-sky-800 border-sky-200";
                            return (
                              <div className="mt-1 space-y-1">
                                <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${cor}`} title={`Por quê: ${cl.motivo}`} aria-label={`Grupo de ${e.desc}`}>
                                  {ROTULO_GRUPO[cl.grupo]}
                                  <span className="font-semibold opacity-75">· {cl.origem === "escolhido" ? "escolhido" : "automático"}</span>
                                </span>
                                <select
                                  aria-label={`Classificação de ${e.desc}`}
                                  title={`Automático = ${ROTULO_GRUPO[classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc })]} (${explicarClassificacao({ catId: e.catId, catName: e.catName, desc: e.desc }).motivo})`}
                                  value={e.dreGrupo || ""}
                                  disabled={!onUpdateEntry}
                                  onChange={async (ev) => {
                                    const v = ev.target.value as "" | "cmv" | "cmo" | "outra" | "imposto";
                                    try { await onUpdateEntry?.(e.id, { dreGrupo: v || undefined }); toast.success(`"${e.desc}" agora conta como ${v ? ROTULO_GRUPO[v] : ROTULO_GRUPO[classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc })] + " (automático)"}.`); }
                                    catch (err: any) { toast.error(err?.message || "Não foi possível salvar."); }
                                  }}
                                  className="block w-full min-w-[150px] rounded-md border border-[#e5eaf1] bg-white px-1.5 py-1 text-[10px] font-bold text-[#334155]"
                                >
                                  <option value="">Automático ({ROTULO_GRUPO[classifyExpense({ catId: e.catId, catName: e.catName, desc: e.desc })]})</option>
                                  <option value="cmv">CMV — mercadoria</option>
                                  <option value="cmo">CMO — mão de obra</option>
                                  <option value="outra">Despesa operacional</option>
                                  <option value="imposto">Imposto</option>
                                </select>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <b className="text-[#152238]">{e.desc}</b>
                            {!franchises.some((f) => f.id === unidadeEfetiva(e.tenant, franchises)) && (
                              <button type="button" onClick={() => handleStartEdit(e)} className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-800 hover:bg-amber-100" title="Este lançamento foi gravado sem unidade e não entra nos gráficos por unidade. Clique para escolher a unidade.">⚠ Sem unidade — definir</button>
                            )}
                            {isIntercompanyEntry(e) && (
                              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-800" title="Mantido no histórico, excluído dos totais do DRE">
                                Não entra no DRE
                              </span>
                            )}
                            {/\(\d+\/\d+\)/.test(e.desc) && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#edf2ff] text-[#3c63da] text-[9px] font-extrabold border border-[#3c63da]/20">
                                <Repeat className="h-2.5 w-2.5" />
                                <span>{e.desc.match(/\(\d+\/\d+\)/)?.[0]}</span>
                              </span>
                            )}
                          </div>
                          {e.note && <span className="text-[10px] text-[#69778c] block mt-0.5">{e.note}</span>}
                        </td>
                        <td className="p-3">
                          <span className="inline-flex items-center rounded-md bg-blue-50 border border-blue-200/60 px-2 py-0.5 text-[10px] font-extrabold text-blue-700 whitespace-nowrap">
                            {apelidoVal}
                          </span>
                        </td>
                        <td className="p-3 text-[#69778c] uppercase text-[10px] font-bold font-mono">
                          {e.pay}
                        </td>
                        <td
                          className={`p-3 text-right font-mono font-bold ${
                            isEntrada ? "text-emerald-700" : "text-red-700"
                          }`}
                        >
                          {isEntrada ? "+" : "-"} {formatBrl2(e.value)}
                        </td>
                        <td className="p-3 text-right flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleStartEdit(e)}
                            className="text-[#3c63da] hover:text-[#2f52c0] p-1 rounded hover:bg-[#edf2ff] transition-all cursor-pointer font-semibold text-xs flex items-center gap-1"
                            title="Editar lançamento"
                          >
                            <FilePenLine className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            onClick={async () => {
                              try {
                                await onDeleteEntry(e.id);
                                toast.success("Lançamento excluído com sucesso.");
                              } catch (err: any) {
                                toast.error(err?.message || "Erro ao excluir lançamento.");
                              }
                            }}
                            className="text-[#991b1b] hover:text-red-800 p-1 rounded hover:bg-red-50 transition-all cursor-pointer"
                            title="Remover lançamento"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
