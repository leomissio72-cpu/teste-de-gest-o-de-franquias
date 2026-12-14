import React, { useEffect, useMemo, useState } from "react";
import { isEntryInScope } from "../../utils/calculations";
import toast from "react-hot-toast";
import { BillItem, Business, FranchiseUnit, ScreenType } from "../../types";
import { escopoAtual, noEscopo, temUnidade } from "../../utils/escopo";
import { OPCOES_PERIODO, dentroDoPeriodo, intervaloPeriodo, rotuloPeriodo } from "../../utils/periodoContas";
import { FiltroCategoria, FiltroMultiplo, naCategoria, rotuloCategorias } from "../comum/FiltroPeriodoCategoria";
import { OPCOES_STATUS_CONTAS, alternarStatus, contaNoStatus, rotuloStatusContas } from "../../utils/filtroStatusContas";
import { DateMultiFilter, type DateFilterSelection } from "../DateMultiFilter";
import { dataNoPeriodo, descreverPeriodo, selecaoTudo } from "../DateFilterContext";
import { baixarExcelVencimentos, baixarPdfVencimentos, situacaoVencimento } from "../../utils/relatorioVencimentos";
import { formatBrl2, getBillDaysUntilDue, getBillDueStatus, BillDueStatus, parseVencimentoDate, CATEGORIAS_DESPESA, FORMAS_PAGAMENTO, GRUPOS_DRE, ROTULO_GRUPO, classifyExpense } from "../../utils/calculations";
import { detectApelido } from "../../utils/apelidos";
import { dataBr, marcarPaga, quandoMarcou, reabrirConta, rotuloConta } from "../../utils/contas";
import { Anexos, type AnexoRef } from "../comum/Anexos";
import { HistoricoRegistro } from "../comum/HistoricoRegistro";
import { lerLinhaDigitavel, type LeituraBoleto } from "../../utils/leituraBoleto";
import {
  CalendarDays,
  Plus,
  CheckCircle2,
  Clock,
  AlertCircle,
  CalendarClock,
  Trash2,
  CircleDollarSign,
  Loader2,
  ShieldCheck,
  Filter,
  Download,
  Printer,
  FileSpreadsheet,
  Search,
  ArrowUpDown,
  FileText,
  Calendar,
  X,
  Edit3,
  Repeat
} from "lucide-react";

interface RpScreenProps {
  currentTenantId: string;
  /** Franquia (marca) escolhida no menu; "all" = rede toda. */
  currentBusinessId?: string;
  franchises?: FranchiseUnit[];
  businesses?: Business[];
  bills: BillItem[];
  onSaveBills: (bills: BillItem[]) => Promise<void>;
  onNavigate: (screen: ScreenType) => void;
  /** Quem está usando (fica gravado em quem marcou a conta como paga). */
  usuarioNome?: string;
}

type StatusMeta = {
  label: string;
  shortLabel: string;
  tone: string;
  icon: React.ReactNode;
};

const statusMeta: Record<BillDueStatus, StatusMeta> = {
  overdue: {
    label: "Vencida",
    shortLabel: "Vencida",
    tone: "bg-red-50 text-red-700 border-red-200",
    icon: <AlertCircle className="h-3.5 w-3.5" />,
  },
  today: {
    label: "Vence hoje",
    shortLabel: "Hoje",
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  soon: {
    label: "Vence em até 7 dias",
    shortLabel: "Próxima",
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    icon: <CalendarClock className="h-3.5 w-3.5" />,
  },
  scheduled: {
    label: "No prazo",
    shortLabel: "No prazo",
    tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: <ShieldCheck className="h-3.5 w-3.5" />,
  },
  paid: {
    label: "Pago",
    shortLabel: "Pago",
    tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
};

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

const initialBillDraft: BillItem = {
  id: "",
  desc: "",
  vencimento: new Date().toISOString().slice(0, 10),
  value: 0,
  cat: "Aluguel e IPTU",
  status: "open",
  payMethod: "boleto",
};

/** Lista para escolher (como antes) + "Digitar nova…", que salva o que for digitado junto com a conta. Serve para categoria e forma de pagamento. */
const NOVA = "__nova__";
const CampoComNova: React.FC<{ valor: string; onChange: (v: string) => void; opcoes: Array<{ v: string; l: string }>; rotulo: string; novaTexto: string }> = ({ valor, onChange, opcoes, rotulo, novaTexto }) => {
  const lista = valor && !opcoes.some((o) => o.v.toLowerCase() === valor.trim().toLowerCase()) ? [...opcoes, { v: valor, l: valor }] : opcoes;
  const [digitando, setDigitando] = useState(false);
  const cls = "w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none";
  if (digitando) return (
    <div className="flex gap-2">
      <input autoFocus type="text" value={valor} maxLength={60} onChange={(e) => onChange(e.target.value)} onBlur={(e) => { onChange(e.target.value.trim()); }} placeholder={`Digite ${novaTexto}`} aria-label={`Nova ${rotulo.toLowerCase()}`} className={cls} />
      <button type="button" onClick={() => { setDigitando(false); if (!valor.trim()) onChange(opcoes[0]?.v || ""); }} className="shrink-0 rounded-lg border border-[#cfd8e8] px-3 text-xs font-bold text-[#315bc5]">OK</button>
    </div>
  );
  return (
    <select value={valor} onChange={(e) => { if (e.target.value === NOVA) { onChange(""); setDigitando(true); } else onChange(e.target.value); }} aria-label={rotulo} className={cls}>
      {lista.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
      <option value={NOVA}>➕ Digitar {novaTexto}…</option>
    </select>
  );
};
const CategoriaCampo: React.FC<{ valor: string; onChange: (v: string) => void; opcoes: string[]; rotulo: string }> = ({ valor, onChange, opcoes, rotulo }) => (
  <CampoComNova valor={valor} onChange={onChange} opcoes={opcoes.map((o) => ({ v: o, l: o }))} rotulo={rotulo} novaTexto="nova categoria" />
);

/** Categorias sugeridas além das padrão (a pessoa pode digitar outra). */
const CATEGORIAS_EXTRAS = ["Embalagens e descartáveis", "Bebidas", "Hortifruti", "Carnes e proteínas", "Limpeza e higiene", "Manutenção e reparos", "Marketing e publicidade", "Contabilidade e jurídico", "Sistemas e software", "Seguros", "Frete e entregas", "Comissões e taxas de cartão", "Impostos e taxas", "Pró-labore", "Equipamentos e utensílios", "Uniformes", "Treinamento", "Taxas de aplicativos (iFood etc.)", "Empréstimos e financiamentos"];

export const RpScreen: React.FC<RpScreenProps> = ({ bills: incomingBills, currentTenantId, currentBusinessId = "all", franchises = [], businesses = [], onSaveBills, usuarioNome }) => {
  const [bills, setBills] = useState<BillItem[]>(incomingBills || []);
  // O que o menu está mostrando: uma unidade, uma franquia (todas as unidades dela) ou a rede toda.
  const escopo = useMemo(() => escopoAtual(currentTenantId, currentBusinessId, franchises, (id) => businesses.find((b) => b.id === id)?.name), [currentTenantId, currentBusinessId, franchises, businesses]);
  const nomeUnidade = (id?: string) => franchises.find((f) => f.id === id)?.name || "";
  // Unidade da conta nova: a do menu, se for uma loja; senão a pessoa escolhe (obrigatório).
  const [unidadeNova, setUnidadeNova] = useState<string>("");
  // Só reinicia a unidade escolhida quando o filtro do menu muda de verdade (não a cada atualização da tela).
  const chaveEscopo = `${escopo.unidade?.id || ""}|${escopo.marcaId || ""}|${escopo.unidades.map((u) => u.id).join(",")}`;
  useEffect(() => {
    setUnidadeNova(escopo.unidade ? escopo.unidade.id : escopo.unidades.length === 1 ? escopo.unidades[0].id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveEscopo]);
  const [editUnidade, setEditUnidade] = useState("");
  const [favorecido, setFavorecido] = useState("");
  const [anexos, setAnexos] = useState<AnexoRef[]>([]);
  const [linhaDigitavel, setLinhaDigitavel] = useState("");
  const [avisoLeitura, setAvisoLeitura] = useState<string[]>([]);
  const [editAnexos, setEditAnexos] = useState<AnexoRef[]>([]);
  // Preenche o formulário com o que foi lido do boleto (a pessoa confere antes de salvar).
  const aplicarLeitura = (l: LeituraBoleto) => {
    if (l.favorecido && !favorecido.trim()) setFavorecido(l.favorecido);
    if (l.descricao && !desc.trim()) setDesc(l.descricao);
    if (l.valor) setValue(String(l.valor.toFixed(2)).replace(".", ","));
    if (l.vencimento) setVenc(l.vencimento);
    if (l.linha) setLinhaDigitavel(l.linha);
    const achou = [l.favorecido && "favorecido", l.valor && "valor", l.vencimento && "vencimento"].filter(Boolean);
    setAvisoLeitura([achou.length ? `Lido do boleto: ${achou.join(", ")}. Confira antes de agendar.` : "Não consegui ler os dados do boleto; preencha à mão.", ...l.avisos]);
  };
  const [desc, setDesc] = useState("");
  const [value, setValue] = useState("");
  const [venc, setVenc] = useState(initialBillDraft.vencimento);
  const [cat, setCat] = useState(initialBillDraft.cat);
  const [payMethod, setPayMethod] = useState("boleto");
  const [dreGrupo, setDreGrupo] = useState<"" | "cmv" | "cmo" | "outra" | "imposto">("");
  const [editDreGrupo, setEditDreGrupo] = useState<"" | "cmv" | "cmo" | "outra" | "imposto">("");
  
  // Recorrência Mensal
  const [recurrence, setRecurrence] = useState<string>("1");
  const [recurringValue, setRecurringValue] = useState("");

  // Modal de Edição de Conta
  const [editingBill, setEditingBill] = useState<BillItem | null>(null);
  const [editDesc, setEditDesc] = useState("");
  const [editFavorecido, setEditFavorecido] = useState("");
  const [editPaidAt, setEditPaidAt] = useState("");
  // Marcar como paga: pergunta a data em que foi pago (padrão: hoje).
  const [baixando, setBaixando] = useState<BillItem | null>(null);
  const [dataBaixa, setDataBaixa] = useState("");
  const [editValue, setEditValue] = useState("");
  const [editVenc, setEditVenc] = useState("");
  const [editCat, setEditCat] = useState("");
  const [editPayMethod, setEditPayMethod] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  // Categorias: as mesmas de Lançamentos + as que já existem nas contas (para não perder nenhuma).
  const categoriasContas = useMemo(() => {
    const nomes = CATEGORIAS_DESPESA.map((c) => c.name);
    const tem = (n: string) => nomes.some((x) => x.trim().toLowerCase() === n.trim().toLowerCase());
    // Sugestões a mais; a pessoa também pode digitar uma nova (ela fica salva com a conta e passa a aparecer na lista).
    for (const extra of CATEGORIAS_EXTRAS) if (!tem(extra)) nomes.push(extra);
    for (const b of incomingBills || []) if (b.cat && !tem(b.cat)) nomes.push(b.cat);
    return nomes;
  }, [incomingBills]);
  const formasContas = useMemo(() => {
    const lista = [...FORMAS_PAGAMENTO];
    for (const b of incomingBills || []) if (b.payMethod && !lista.some((f) => f.v === b.payMethod)) lista.push({ v: b.payMethod, l: b.payMethod });
    return lista;
  }, [incomingBills]);
  const [saveMessage, setSaveMessage] = useState("");
  // Toda mensagem da tela aparece para a pessoa (antes ficavam escondidas, inclusive erro ao salvar).
  useEffect(() => {
    if (!saveMessage) return;
    if (saveMessage === "Salvo") toast.success("Contas salvas.");
    else if (/^Não|^Escolha|^Nada|já/.test(saveMessage)) toast.error(saveMessage);
    else toast(saveMessage);
  }, [saveMessage]);

  useEffect(() => {
    setBills(incomingBills || []);
  }, [incomingBills]);

  const scopedBills = useMemo(() => {
    return (bills || [])
      .filter((bill) => noEscopo(bill.tenantId, escopo, franchises))
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  }, [bills, escopo, franchises]);

  const counts = useMemo(() => {
    const summary = { overdue: 0, today: 0, soon: 0, scheduled: 0, paid: 0 } as Record<BillDueStatus, number>;
    scopedBills.forEach((bill) => { summary[getBillDueStatus(bill)] += 1; });
    return summary;
  }, [scopedBills]);

  const amounts = useMemo(() => scopedBills.reduce(
    (summary, bill) => {
      const status = getBillDueStatus(bill);
      summary[status] += Number(bill.value) || 0;
      return summary;
    },
    { overdue: 0, today: 0, soon: 0, scheduled: 0, paid: 0 } as Record<BillDueStatus, number>,
  ), [scopedBills]);

  const openAmount = amounts.overdue + amounts.today + amounts.soon + amounts.scheduled;
  const dueSoonAmount = amounts.today + amounts.soon;

  // -------------------------------------------------------------
  // RELATÓRIO DE DESPESAS & DESPESAS FUTURAS COM FILTROS AVANÇADOS
  // -------------------------------------------------------------
  /** Vários status ao mesmo tempo (lista vazia = todos). */
  const [reportFilterStatus, setReportFilterStatus] = useState<string[]>([]);
  const [reportFilterCategory, setReportFilterCategory] = useState<string[]>([]);
  const [anoMesDia, setAnoMesDia] = useState<DateFilterSelection>(selecaoTudo);
  const anoMesDiaFiltra = descreverPeriodo(anoMesDia) !== descreverPeriodo(selecaoTudo());
  const [reportFilterPeriod, setReportFilterPeriod] = useState<string>("all");
  const [reportDateFrom, setReportDateFrom] = useState<string>("");
  const [reportDateTo, setReportDateTo] = useState<string>("");
  const [reportSearchText, setReportSearchText] = useState<string>("");
  const [reportDia, setReportDia] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [reportFilterPayMethod, setReportFilterPayMethod] = useState<string>("all");
  const extraPeriodo = { dia: reportDia, de: reportDateFrom, ate: reportDateTo };
  const rotuloDoPeriodo = rotuloPeriodo(reportFilterPeriod, new Date(), extraPeriodo);
  /** O período filtra pela data de vencimento ou pela data em que foi pago. */
  const [reportBaseData, setReportBaseData] = useState<"vencimento" | "pagamento">("vencimento");

  const statusRelatorio = rotuloStatusContas(reportFilterStatus);
  const filtrosRelatorio = [
    `Status: ${statusRelatorio}`,
    reportFilterCategory.length ? `Categoria: ${reportFilterCategory.join(", ")}` : "",
    anoMesDiaFiltra ? `Ano/mês/dia: ${descreverPeriodo(anoMesDia)}` : "",
    reportSearchText.trim() ? `Busca: "${reportSearchText.trim()}"` : "",
    reportFilterPayMethod !== "all" ? `Forma: ${formasContas.find((f) => f.v === reportFilterPayMethod)?.l || reportFilterPayMethod}` : "",
    reportFilterPeriod !== "all" ? `Período (${reportBaseData === "pagamento" ? "pagamento" : "vencimento"}): ${rotuloDoPeriodo}` : "",
  ].filter(Boolean).join(" · ");

  const filteredBillsForReport = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const currYear = new Date().getFullYear();
    const currMonth = new Date().getMonth(); // 0-11

    return scopedBills.filter((bill) => {
      // 1. Filtro por Busca de Texto
      if (reportSearchText.trim()) {
        const term = reportSearchText.toLowerCase();
        const matchesDesc = (bill.desc || "").toLowerCase().includes(term);
        const matchesCat = (bill.cat || "").toLowerCase().includes(term);
        const matchesApelido = (bill.apelido || "").toLowerCase().includes(term);
        const matchesFav = (bill.favorecido || "").toLowerCase().includes(term);
        if (!matchesDesc && !matchesCat && !matchesApelido && !matchesFav) return false;
      }

      // 2. Filtro por Categoria
      if (!naCategoria(reportFilterCategory, bill.cat)) return false;
      if (reportFilterPayMethod !== "all" && (bill.payMethod || "") !== reportFilterPayMethod) return false;

      // 3. Filtro por Status
      const status = getBillDueStatus(bill);
      const days = getBillDaysUntilDue(bill);
      // Vários status: entra se bater com qualquer um ("A vencer" = não paga e ainda não venceu).
      if (!contaNoStatus(reportFilterStatus, status, bill.status === "paid", days)) return false;

      // 4. Filtro por Período (pela data de vencimento ou pela data do pagamento)
      if (reportBaseData === "pagamento" && reportFilterPeriod !== "all" && !(bill.status === "paid" && bill.paidAt)) return false;
      const billIso = reportBaseData === "pagamento" && bill.paidAt ? String(bill.paidAt).slice(0, 10) : String(bill.vencimento || "").slice(0, 10);
      if (!dataNoPeriodo(billIso, anoMesDia)) return false;
      if (!dentroDoPeriodo(billIso, intervaloPeriodo(reportFilterPeriod, new Date(), { dia: reportDia, de: reportDateFrom, ate: reportDateTo }))) return false;

      return true;
    });
  }, [scopedBills, reportSearchText, reportFilterCategory, reportFilterPayMethod, reportFilterStatus, reportFilterPeriod, reportDateFrom, reportDateTo, reportDia, reportBaseData, anoMesDia]);

  // Totais do Relatório Filtrado
  const reportTotals = useMemo(() => {
    let total = 0;
    let paid = 0;
    let overdue = 0;
    let pending = 0;

    filteredBillsForReport.forEach((b) => {
      const v = Number(b.value) || 0;
      total += v;
      const status = getBillDueStatus(b);
      if (status === "paid") {
        paid += v;
      } else {
        pending += v;
        if (status === "overdue") {
          overdue += v;
        }
      }
    });

    return { total, paid, overdue, pending };
  }, [filteredBillsForReport]);

  const handleExportReportCsv = () => {
    const scopeName = currentTenantId === "dono" || currentTenantId === "equipe" ? "Toda a Rede Consolidada" : `Unidade ${currentTenantId}`;
    const dateStr = new Date().toLocaleDateString("pt-BR");
    const timeStr = new Date().toLocaleTimeString("pt-BR");

    const periodLabel = rotuloDoPeriodo;

    let csv = `\uFEFF`; // BOM UTF-8
    csv += `RELATÓRIO GERENCIAL DE DESPESAS E CONTAS A PAGAR\n`;
    csv += `Escopo / Unidade;${scopeName}\n`;
    csv += `Filtro de Período;${periodLabel}\n`;
    csv += `Filtro de Status;${statusRelatorio}\n`;
    csv += `Filtro de Categoria;${rotuloCategorias(reportFilterCategory) || "Todas"}\n`;
    csv += `Data de Emissão;${dateStr} às ${timeStr}\n`;
    csv += `Total Previsto Filtrado;R$ ${reportTotals.total.toFixed(2)}\n`;
    csv += `Total Já Pago;R$ ${reportTotals.paid.toFixed(2)}\n`;
    csv += `Total Em Aberto / A Vencer;R$ ${reportTotals.pending.toFixed(2)}\n`;
    csv += `Total Vencido;R$ ${reportTotals.overdue.toFixed(2)}\n\n`;

    csv += `Favorecido;Descrição;Vencimento;Data do pagamento;Baixa registrada em;Categoria;Status;Situação / Prazo;Valor (R$);Forma de Pagamento\n`;

    filteredBillsForReport.forEach((b) => {
      const status = getBillDueStatus(b);
      const meta = statusMeta[status];
      const days = getBillDaysUntilDue(b);
      const prazoStr = status === "paid" ? "Baixa Realizada" : days < 0 ? `${Math.abs(days)} dia(s) em atraso` : days === 0 ? "Vence Hoje" : `Em ${days} dia(s)`;
      const dataVenc = new Date(`${b.vencimento}T12:00:00`).toLocaleDateString("pt-BR");
      csv += `"${String(b.favorecido || "").replace(/"/g, '""')}";"${String(b.desc || "").replace(/"/g, '""')}";${dataVenc};${b.status === "paid" ? dataBr(b.paidAt) : ""};${quandoMarcou(b.baixaEm)};"${b.cat}";"${meta.label}";"${prazoStr}";${Number(b.value).toFixed(2)};"${b.payMethod || "Boleto"}"\n`;
    });

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Relatorio_Despesas_${currentTenantId}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintReportPdf = () => {
    const scopeName = currentTenantId === "dono" || currentTenantId === "equipe" ? "Toda a Rede Consolidada" : `Unidade ${currentTenantId}`;
    const dateStr = new Date().toLocaleDateString("pt-BR");
    const timeStr = new Date().toLocaleTimeString("pt-BR");

    const periodLabel = rotuloDoPeriodo;

    let rowsHtml = "";
    filteredBillsForReport.forEach((b) => {
      const status = getBillDueStatus(b);
      const meta = statusMeta[status];
      const days = getBillDaysUntilDue(b);
      const prazoStr = status === "paid" ? "Pago" : days < 0 ? `${Math.abs(days)}d atraso` : days === 0 ? "Hoje" : `Em ${days}d`;
      const dataVenc = new Date(`${b.vencimento}T12:00:00`).toLocaleDateString("pt-BR");

      rowsHtml += `
        <tr>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:600;">${rotuloConta(b).replace(/</g, "&lt;")}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${dataVenc}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${b.cat}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">${meta.label} (${prazoStr})</td>
          <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:bold;">${formatBrl2(b.value)}</td>
        </tr>
      `;
    });

    const htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Relatório de Despesas - ${scopeName}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 15mm; color: #1e293b; font-size: 11px; }
    .header { border-bottom: 2px solid #3c63da; padding-bottom: 8px; margin-bottom: 12px; }
    .title { font-size: 16px; font-weight: 800; color: #0f172a; margin: 0; }
    .meta { display: flex; gap: 15px; font-size: 10px; color: #64748b; margin-top: 4px; flex-wrap: wrap; }
    .summary-grid { display: flex; gap: 10px; margin-bottom: 15px; }
    .summary-box { flex: 1; padding: 8px 12px; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; }
    .summary-box strong { display: block; font-size: 13px; font-family: monospace; color: #0f172a; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th { background: #f1f5f9; padding: 6px 8px; text-align: left; border-bottom: 2px solid #cbd5e1; text-transform: uppercase; font-size: 9px; }
    @media print { @page { size: portrait; margin: 10mm; } body { margin: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="title">Relatório de Despesas & Contas a Pagar</h1>
    <div class="meta">
      <span><strong>Unidade:</strong> ${scopeName}</span>
      <span><strong>Período:</strong> ${periodLabel}</span>
      <span><strong>Emissão:</strong> ${dateStr} às ${timeStr}</span>
      <span><strong>Status:</strong> ${statusRelatorio}</span>
      <span><strong>Quantidade:</strong> ${filteredBillsForReport.length} item(ns)</span>
    </div>
  </div>

  <div class="summary-grid">
    <div class="summary-box"><span>Total no Filtro:</span><strong>${formatBrl2(reportTotals.total)}</strong></div>
    <div class="summary-box"><span>Já Pago:</span><strong style="color:#047857;">${formatBrl2(reportTotals.paid)}</strong></div>
    <div class="summary-box"><span>A Vencer / Futuro:</span><strong style="color:#b45309;">${formatBrl2(reportTotals.pending)}</strong></div>
    <div class="summary-box"><span>Vencido:</span><strong style="color:#b91c1c;">${formatBrl2(reportTotals.overdue)}</strong></div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Descrição</th>
        <th>Vencimento</th>
        <th>Categoria</th>
        <th>Status / Prazo</th>
        <th style="text-align:right;">Valor Nominal (R$)</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;

    const oldFrame = document.getElementById("rp-print-iframe");
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "rp-print-iframe";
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

  const persist = async (nextBills: BillItem[]) => {
    setBills(nextBills);
    setIsSaving(true);
    setSaveMessage("");
    try {
      await onSaveBills(nextBills);
      setSaveMessage("Salvo");
      window.setTimeout(() => setSaveMessage(""), 2400);
    } catch (error: any) {
      console.error("Erro ao salvar compromissos:", error);
      // Mensagem clara e que fica na tela: diz se a alteração ficou guardada para salvar sozinha ou se precisa refazer.
      toast.error(error?.message || "Não foi possível salvar. Confira a internet e tente de novo.", { duration: 12000 });
      setSaveMessage("Não foi possível salvar agora");
    } finally {
      setIsSaving(false);
    }
  };

  const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const handleToggleStatus = (id: string) => {
    const conta = bills.find((b) => b.id === id);
    if (!conta) return;
    if (conta.status === "open") { setBaixando(conta); setDataBaixa(hojeIso()); return; }
    if (!window.confirm(`Voltar "${rotuloConta(conta)}" para em aberto?${conta.paidAt ? `\n\nEla foi paga em ${dataBr(conta.paidAt)}.` : ""}`)) return;
    void persist(bills.map((bill) => (bill.id === id ? reabrirConta(bill) : bill)));
  };
  const confirmarBaixa = () => {
    if (!baixando || !/^\d{4}-\d{2}-\d{2}$/.test(dataBaixa)) return;
    void persist(bills.map((bill) => (bill.id === baixando.id ? marcarPaga(bill, dataBaixa, usuarioNome) : bill)));
    setBaixando(null);
  };

  const handleAddBill = (event: React.FormEvent) => {
    event.preventDefault();
    const numericValue = Number(value.replace(",", "."));
    if (!favorecido.trim()) { setSaveMessage("Não dá para salvar: informe o favorecido (nome que está no boleto)"); window.setTimeout(() => setSaveMessage(""), 3500); return; }
    if (!Number.isFinite(numericValue) || numericValue <= 0 || !venc) return;
    // Sem descrição, a conta é identificada pelo favorecido.
    const descTexto = desc.trim() || favorecido.trim();
    const unidade = franchises.find((f) => f.id === unidadeNova);
    if (!unidade) { setSaveMessage("Escolha a unidade da conta"); window.setTimeout(() => setSaveMessage(""), 3000); return; }

    const numMonths = Math.min(60, Math.max(1, parseInt(recurrence, 10) || 1));
    const recVal = Number(recurringValue.replace(",", ".")) || numericValue;

    const newBillsList: BillItem[] = [];

    if (numMonths > 1) {
      for (let i = 0; i < numMonths; i++) {
        const itemVenc = addMonthsToDate(venc, i);
        const itemDesc = `${descTexto} (${i + 1}/${numMonths})`;
        const anexosParcela = i === 0 && anexos.length ? { anexos } : {};
        const detected = detectApelido(itemDesc, cat);
        newBillsList.push({
          id: `bill_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          ...anexosParcela,
          favorecido: favorecido.trim(),
          desc: itemDesc,
          apelido: detected.apelido,
          value: recVal,
          vencimento: itemVenc,
          cat: cat.trim() || "Outros / Tarifas bancárias",
          status: "open",
          payMethod: payMethod || "boleto",
          ...(dreGrupo ? { dreGrupo } : {}),
          tenantId: unidade.id,
          businessId: unidade.businessId,
          createdAt: new Date().toISOString(),
        });
      }
    } else {
      const detected = detectApelido(`${favorecido.trim()} ${descTexto}`, cat);
      newBillsList.push({
        id: `bill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ...(anexos.length ? { anexos } : {}),
        favorecido: favorecido.trim(),
        desc: descTexto,
        apelido: detected.apelido,
        value: numericValue,
        vencimento: venc,
        cat: cat.trim() || "Outros / Tarifas bancárias",
        status: "open",
        payMethod: payMethod || "boleto",
        ...(dreGrupo ? { dreGrupo } : {}),
        tenantId: unidade.id,
        businessId: unidade.businessId,
        createdAt: new Date().toISOString(),
      });
    }

    // Sem duplicidade: a mesma conta (unidade, descrição, vencimento e valor) não é agendada duas vezes.
    const chave = (b: BillItem) => [b.tenantId, (b.favorecido || "").trim().toLowerCase(), (b.desc || "").trim().toLowerCase(), String(b.vencimento).slice(0, 10), (Number(b.value) || 0).toFixed(2)].join("|");
    const existentes = new Set(bills.map(chave));
    const novas = newBillsList.filter((b) => !existentes.has(chave(b)));
    if (!novas.length) {
      setSaveMessage("Essa conta já está agendada");
      window.setTimeout(() => setSaveMessage(""), 3000);
      return;
    }
    void persist([...bills, ...novas]);
    if (novas.length < newBillsList.length) {
      setSaveMessage(`${newBillsList.length - novas.length} parcela(s) já existiam e não foram duplicadas`);
      window.setTimeout(() => setSaveMessage(""), 4000);
    }
    setDesc("");
    setFavorecido("");
    setAnexos([]);
    setLinhaDigitavel("");
    setAvisoLeitura([]);
    setValue("");
    setRecurringValue("");
    setRecurrence("1");
    setDreGrupo("");
  };

  const handleStartEditBill = (bill: BillItem) => {
    setEditingBill(bill);
    setEditDesc(bill.desc);
    setEditFavorecido(bill.favorecido || "");
    setEditAnexos(bill.anexos || []);
    setEditPaidAt(bill.status === "paid" ? String(bill.paidAt || "").slice(0, 10) : "");
    setEditValue(String(bill.value));
    setEditVenc(bill.vencimento);
    setEditCat(bill.cat);
    setEditPayMethod(bill.payMethod || "boleto");
    setEditDreGrupo((bill.dreGrupo as any) || "");
    setEditUnidade(temUnidade(bill.tenantId, franchises) ? String(bill.tenantId) : "");
  };

  const handleSaveEditBill = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingBill) return;
    const numericValue = Number(editValue.replace(",", "."));
    if (!(editDesc.trim() || editFavorecido.trim()) || !Number.isFinite(numericValue) || numericValue <= 0 || !editVenc) return;
    if (editingBill.status === "paid" && !/^\d{4}-\d{2}-\d{2}$/.test(editPaidAt)) { setSaveMessage("Não dá para salvar: informe a data do pagamento"); window.setTimeout(() => setSaveMessage(""), 3500); return; }

    const detected = detectApelido(`${editFavorecido.trim()} ${editDesc.trim()}`, editCat);
    const updatedBills = bills.map((b) =>
      b.id === editingBill.id
        ? {
            ...b,
            ...(editFavorecido.trim() || b.favorecido ? { favorecido: editFavorecido.trim() } : {}),
            desc: editDesc.trim() || editFavorecido.trim(),
            ...(b.status === "paid" ? { paidAt: editPaidAt } : {}),
            ...(editAnexos.length || b.anexos ? { anexos: editAnexos } : {}),
            apelido: detected.apelido,
            value: numericValue,
            vencimento: editVenc,
            cat: editCat.trim() || "Outros / Tarifas bancárias",
            payMethod: editPayMethod,
            dreGrupo: editDreGrupo || undefined,
            ...(franchises.some((f) => f.id === editUnidade)
              ? { tenantId: editUnidade, businessId: franchises.find((f) => f.id === editUnidade)?.businessId }
              : {}),
          }
        : b
    );

    void persist(updatedBills);
    setEditingBill(null);
  };

  /** PDF/Excel no modelo "Relatório de Extrato de Vencimentos", com o que a lista está mostrando. */
  const baixarModelo = async (tipo: "pdf" | "xlsx") => {
    const lista = filteredBillsForReport;
    if (!lista.length) { setSaveMessage("Nada para exportar com esses filtros"); window.setTimeout(() => setSaveMessage(""), 3000); return; }
    const marcaNome = (id?: string | null) => (id ? businesses.find((b) => b.id === id)?.name || id : "");
    const empresa = escopo.unidade ? marcaNome(escopo.unidade.businessId) || escopo.unidade.name : escopo.marcaId ? marcaNome(escopo.marcaId) : "Rede";
    const itens = lista.map((b) => ({
      vencimento: String(b.vencimento || "").slice(0, 10),
      unidade: nomeUnidade(b.tenantId) || "Sem unidade",
      pagamento: b.status === "paid" && b.paidAt ? b.paidAt.split("-").reverse().join("/") : "-",
      descricao: rotuloConta(b),
      forma: b.payMethod || "-",
      categoria: b.cat || "-",
      valor: Number(b.value) || 0,
      aPagar: b.status === "paid" ? 0 : Number(b.value) || 0,
      situacao: situacaoVencimento(String(b.vencimento || ""), b.status === "paid"),
    }));
    const cab = { empresa, escopo: escopo.unidade ? `${empresa} - ${escopo.unidade.name}` : `${empresa} - Todas as Unidades e Filiais`, inicio: intervaloPeriodo(reportFilterPeriod, new Date(), extraPeriodo).inicio, fim: intervaloPeriodo(reportFilterPeriod, new Date(), extraPeriodo).fim, filtro: filtrosRelatorio };
    try {
      if (tipo === "pdf") await baixarPdfVencimentos(cab, itens, `relatorio_vencimentos_${empresa}`);
      else await baixarExcelVencimentos(cab, itens, `relatorio_vencimentos_${empresa}`);
    } catch (error) {
      console.error(error);
      setSaveMessage("Não foi possível gerar o arquivo");
    }
  };

  const handleDelete = (id: string) => {
    const conta = bills.find((b) => b.id === id);
    if (conta && !window.confirm(`Excluir a conta "${rotuloConta(conta)}" (${formatBrl2(conta.value)}, venc. ${dataBr(conta.vencimento)})?`)) return;
    void persist(bills.filter((bill) => bill.id !== id));
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* 1. Semáforo de Vencimentos - Topo Limpo conforme print */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setReportFilterStatus((prev) => alternarStatus(prev, "overdue"))}
          className={`rounded-2xl border text-left p-4 sm:p-5 shadow-2xs transition-all cursor-pointer ${
            reportFilterStatus.includes("overdue")
              ? "border-red-400 bg-red-50/50 ring-2 ring-red-400"
              : "border-red-200 bg-white hover:border-red-300"
          }`}
        >
          <div className="flex items-center justify-between">

            <span className="text-[10px] font-black uppercase tracking-wider text-red-700">VENCIDAS</span>
          </div>
          <strong className="block mt-2 text-2xl font-black text-[#152238]">{formatBrl2(amounts.overdue)}</strong>
          <span className="text-[11px] font-medium text-red-700">{counts.overdue} compromisso(s) exigem ação</span>
        </button>

        <button
          type="button"
          onClick={() => setReportFilterStatus((prev) => alternarStatus(prev, "futuras"))}
          className={`rounded-2xl border text-left p-4 sm:p-5 shadow-2xs transition-all cursor-pointer ${
            reportFilterStatus.includes("futuras")
              ? "border-amber-400 bg-amber-50/50 ring-2 ring-amber-400"
              : "border-amber-200 bg-white hover:border-amber-300"
          }`}
        >
          <div className="flex items-center justify-between">

            <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">A VENCER</span>
          </div>
          <strong className="block mt-2 text-2xl font-black text-[#152238]">{formatBrl2(dueSoonAmount)}</strong>
          <span className="text-[11px] font-medium text-amber-800">{counts.today + counts.soon} até os próximos 7 dias</span>
        </button>

        <button
          type="button"
          onClick={() => setReportFilterStatus((prev) => alternarStatus(prev, "scheduled"))}
          className={`rounded-2xl border text-left p-4 sm:p-5 shadow-2xs transition-all cursor-pointer ${
            reportFilterStatus.includes("scheduled")
              ? "border-emerald-400 bg-emerald-50/50 ring-2 ring-emerald-400"
              : "border-emerald-200 bg-white hover:border-emerald-300"
          }`}
        >
          <div className="flex items-center justify-between">

            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800">NO PRAZO</span>
          </div>
          <strong className="block mt-2 text-2xl font-black text-[#152238]">{formatBrl2(amounts.scheduled + amounts.paid)}</strong>
          <span className="text-[11px] font-medium text-emerald-700">{counts.scheduled} agendado(s) - {counts.paid} pago(s)</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Formulário Agendar Nova Conta */}
        <div className="rounded-2xl border border-[#e5eaf1] bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-[#152238] border-b border-[#e5eaf1] pb-2">
            Agendar Nova Conta
          </h3>

          <form id="form-conta" onSubmit={handleAddBill} className="space-y-3.5 text-xs">
            {/* Mesmos campos e na mesma ordem do formulário de Lançamentos. */}
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Unidade <span className="text-red-500">*</span></label>
              <select value={unidadeNova} onChange={(e) => setUnidadeNova(e.target.value)} required aria-label="Unidade da conta"
                className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none ${unidadeNova ? "border-[#e5eaf1]" : "border-amber-400"}`}>
                <option value="">Escolha a unidade…</option>
                {escopo.unidades.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}{businesses.length > 1 ? ` — ${businesses.find((b) => b.id === f.businessId)?.name || ""}` : ""}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Data de vencimento</label>
              <input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} aria-label="Data de vencimento" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none" />
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Valor (R$)</label>
              <input type="text" inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Valor da conta" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-mono font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none" />
            </div>
            <div>
              <Anexos anexos={anexos} onChange={setAnexos} tenantId={unidadeNova || undefined} onLeitura={aplicarLeitura} rotulo="Boleto ou nota (opcional) — o sistema lê e preenche" />
              <label className="mt-2 block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Linha digitável (opcional)</label>
              <input type="text" inputMode="numeric" value={linhaDigitavel} onChange={(e) => { setLinhaDigitavel(e.target.value); const l = lerLinhaDigitavel(e.target.value); if (l.valor || l.vencimento) aplicarLeitura(l); }} placeholder="Cole os números do boleto: preenche valor e vencimento" aria-label="Linha digitável do boleto" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 font-mono text-[11px] text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none" />
              {avisoLeitura.length > 0 && <ul className="mt-1 space-y-0.5 rounded-lg bg-[#edf2ff] px-2 py-1.5 text-[10px] text-[#152238]" aria-label="Leitura do boleto">{avisoLeitura.map((a, i) => <li key={i}>• {a}</li>)}</ul>}
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Favorecido <span className="text-red-500">*</span></label>
              <input type="text" placeholder="Nome que está no boleto (ex.: Enel Distribuição SP)" value={favorecido} onChange={(e) => setFavorecido(e.target.value)} aria-label="Favorecido da conta" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none" />
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Descrição</label>
              <input type="text" placeholder="Ex.: fornecedor de carnes, energia da loja, aluguel do mês" value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="Descrição da conta" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none" />
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Categoria</label>
              <CategoriaCampo valor={cat} onChange={setCat} opcoes={categoriasContas} rotulo="Categoria da conta" />
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Classificação no DRE / Analítico</label>
              <select value={dreGrupo} onChange={(e) => setDreGrupo(e.target.value as any)} aria-label="Classificação da conta" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none">
                {GRUPOS_DRE.map((g) => <option key={g.v} value={g.v}>{g.v ? g.l : `Automático — ${ROTULO_GRUPO[classifyExpense({ catId: "", catName: cat, desc })]}`}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Forma de pagamento</label>
              <CampoComNova valor={payMethod} onChange={setPayMethod} opcoes={formasContas} rotulo="Forma de pagamento da conta" novaTexto="nova forma de pagamento" />
            </div>
            {/* Recorrência mensal (igual a Lançamentos) */}
            <div className="pt-2 border-t border-[#f0f4f9]">
              <div className="flex items-center justify-between mb-1.5">
                <label className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-[#3c63da]">
                  <Repeat className="h-3 w-3" />
                  <span>Recorrência mensal</span>
                </label>
                <span className="text-[10px] font-bold text-[#69778c]">{!(Number(recurrence) > 1) ? "Conta avulsa" : `${recurrence} parcelas mensais`}</span>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-[#48566a]">Repetir por quantos meses?
                <input type="number" inputMode="numeric" min={1} max={60} value={recurrence} placeholder="1" onChange={(e) => setRecurrence(e.target.value === "" ? "" : String(Math.min(60, Math.max(0, Math.floor(Number(e.target.value) || 0)))))} onBlur={() => { if (!(Number(recurrence) >= 1)) setRecurrence("1"); }} aria-label="Quantidade de meses da recorrência" className="w-24 rounded-lg border border-[#cfd8e8] bg-white px-2 py-2 text-center text-sm font-bold text-[#152238] focus:border-[#3c63da] focus:outline-none" />
                <span className="font-normal text-[#69778c]">digite o número (1 = conta avulsa; até 60)</span>
              </label>
              {Number(recurrence) > 1 && (
                <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#3c63da]/25 bg-[#edf2ff] p-3 text-[11px]">
                  <span className="font-bold text-[#3c63da]">Valor de cada parcela (R$)</span>
                  <input type="text" inputMode="decimal" placeholder={value || "0,00"} value={recurringValue} onChange={(e) => setRecurringValue(e.target.value)} aria-label="Valor de cada parcela" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-mono font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none" />
                  <span className="block text-[10px] text-[#526078]">Em branco: usa o valor acima. Vencimentos mês a mês a partir da data escolhida.</span>
                </div>
              )}
            </div>
            <button type="submit" disabled={isSaving} className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#3c63da] py-2.5 text-xs font-bold text-white hover:bg-[#2f52c0] shadow-xs disabled:opacity-60 cursor-pointer">
              <Plus className="h-4 w-4" />
              <span>{Number(recurrence) > 1 ? `Agendar ${recurrence} contas mensais` : "Agendar conta"}</span>
            </button>
          </form>
        </div>

        {/* Lista de compromissos agendados */}
        <div className="lg:col-span-2 rounded-2xl border border-[#e5eaf1] bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5eaf1] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#152238]">Lista de compromissos agendados</h3>
              <p className="text-[11px] text-[#69778c] mt-0.5">Clique no status para registrar a baixa ou em editar para alterar informações.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void baixarModelo("pdf")}
              className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 transition cursor-pointer shadow-2xs shrink-0"
              title="Baixar PDF (Relatório de Extrato de Vencimentos) com os filtros da lista"
            >
              <Download className="h-4 w-4 text-red-600" />
              <span>Baixar PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void baixarModelo("xlsx")}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition cursor-pointer shadow-2xs shrink-0"
              title="Exportar compromissos em planilha Excel"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span>Exportar Excel</span>
            </button>
            </div>
          </div>

          {/* Barra de Filtros Interna */}
          <div className="p-3 bg-[#f8faff] rounded-xl border border-[#e5eaf1]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1 font-bold text-[#3c63da] shrink-0">
                <Filter className="h-3.5 w-3.5" />
                <span>Filtrar Lista:</span>
              </div>

              <FiltroMultiplo valor={reportFilterStatus} onChange={setReportFilterStatus} opcoes={OPCOES_STATUS_CONTAS} rotulo="Status" rotuloTodos="Todos os Status" plural="status" />

              <select
                value={reportBaseData}
                onChange={(e) => setReportBaseData(e.target.value as any)}
                aria-label="Período pela data de"
                title="O período olha a data de vencimento ou a data em que foi pago"
                className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none"
              >
                <option value="vencimento">Por vencimento</option>
                <option value="pagamento">Por data do pagamento</option>
              </select>

              <select
                value={reportFilterPeriod}
                onChange={(e) => setReportFilterPeriod(e.target.value)}
                className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none"
              >
                {OPCOES_PERIODO.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select>
              {reportFilterPeriod === "dia" && (
                <input type="date" aria-label="Dia" value={reportDia} onChange={(e) => setReportDia(e.target.value)} className="rounded-lg border border-[#cbd5e1] bg-white px-2 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none" />
              )}
              {reportFilterPeriod === "custom" && (
                <>
                  <input type="date" aria-label="De" value={reportDateFrom} onChange={(e) => setReportDateFrom(e.target.value)} className="rounded-lg border border-[#cbd5e1] bg-white px-2 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none" />
                  <span className="text-[#69778c]">até</span>
                  <input type="date" aria-label="Até" value={reportDateTo} onChange={(e) => setReportDateTo(e.target.value)} className="rounded-lg border border-[#cbd5e1] bg-white px-2 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none" />
                </>
              )}

              <FiltroCategoria valor={reportFilterCategory} onChange={setReportFilterCategory} categorias={categoriasContas} />

              <select
                value={reportFilterPayMethod}
                onChange={(e) => setReportFilterPayMethod(e.target.value)}
                aria-label="Forma de pagamento"
                className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none"
              >
                <option value="all">Todas as formas</option>
                {formasContas.map((f) => <option key={f.v} value={f.v}>{f.l}</option>)}
              </select>

              <div className="relative flex-1 min-w-[130px]">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-[#94a3b8]" />
                <input
                  type="text"
                  placeholder="Buscar..."
                  value={reportSearchText}
                  onChange={(e) => setReportSearchText(e.target.value)}
                  className="w-full rounded-lg border border-[#cbd5e1] bg-white pl-8 pr-2.5 py-1.5 text-xs font-semibold text-[#152238] focus:border-[#3c63da] outline-none"
                />
              </div>

              {(reportFilterStatus.length > 0 || reportFilterPeriod !== "all" || reportFilterCategory.length > 0 || anoMesDiaFiltra || reportFilterPayMethod !== "all" || reportSearchText.trim() !== "") && (
                <button
                  type="button"
                  onClick={() => {
                    setReportFilterStatus([]);
                    setReportFilterPeriod("all");
                    setReportFilterCategory([]);
                    setAnoMesDia(selecaoTudo());
                    setReportFilterPayMethod("all");
                    setReportSearchText("");
                  }}
                  className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#991b1b] hover:bg-red-50 transition cursor-pointer shrink-0"
                  title="Limpar todos os filtros"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Limpar</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#e5eaf1] bg-[#f8faff] p-3" aria-label="Ano, mês e dia"><DateMultiFilter selection={anoMesDia} onChange={setAnoMesDia} /></div>
          <div role="status" aria-atomic="true" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-[#dce5fa] bg-[#f5f8ff] px-3 py-2.5 text-xs text-[#334765]">
            <span className="min-w-0 flex-1 basis-60 break-words leading-5">{filtrosRelatorio}</span>
            <strong className="tabular-nums text-[#152238]">
              {filteredBillsForReport.length} {filteredBillsForReport.length === 1 ? "conta" : "contas"} · {formatBrl2(reportTotals.total)}
            </strong>
          </div>
          {/* Listagem de Compromissos ou Estado Vazio */}
          {filteredBillsForReport.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#cbd5e1] bg-[#f8faff] p-12 text-center text-xs font-medium text-[#69778c]">
              {scopedBills.length ? "Nenhum compromisso corresponde aos filtros selecionados." : "Nenhum compromisso neste escopo. Cadastre a primeira conta ao lado."}
            </div>
          ) : (
            <div className="max-h-[460px] overflow-auto">
              <table className="w-full min-w-[720px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8f9fc] text-[#69778c] uppercase text-[9px] tracking-wider border-b border-[#e5eaf1]">
                    <th className="p-3">Semáforo</th>
                    <th className="p-3">Favorecido / Descrição</th>
                    <th className="p-3">Vencimento</th>
                    <th className="p-3">Pagamento</th>
                    <th className="p-3">Categoria</th>
                    <th className="p-3 text-right">Valor</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5eaf1]">
                  {filteredBillsForReport.map((bill) => {
                    const status = getBillDueStatus(bill);
                    const meta = statusMeta[status];
                    const days = getBillDaysUntilDue(bill);
                    return (
                      <tr key={bill.id} className="hover:bg-[#f8faff]">
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(bill.id)}
                            title={status === "paid" ? "Reabrir compromisso" : "Marcar como pago"}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded-full border cursor-pointer ${meta.tone}`}
                          >
                            {meta.icon}
                            <span>{meta.shortLabel}</span>
                          </button>
                          <span className="block text-[10px] text-[#69778c] mt-1">
                            {status === "paid" ? "Baixa registrada" : days < 0 ? `${Math.abs(days)} dia(s) em atraso` : days === 0 ? "Vence hoje" : `Em ${days} dia(s)`}
                          </span>
                        </td>
                        <td className="p-3">
                          <b className="text-[#152238] block">{bill.favorecido || bill.desc}</b>
                          {bill.favorecido && bill.desc && bill.desc.toLowerCase() !== bill.favorecido.toLowerCase() && <span className="block text-[11px] text-[#526078]">{bill.desc}</span>}
                          {!!bill.anexos?.length && <span className="inline-block rounded-md bg-[#f1f5f9] px-1.5 py-0.5 text-[9px] font-bold text-[#334155]" title={bill.anexos.map((a) => a.nome).join(", ")}>📎 {bill.anexos.length} anexo(s)</span>}
                          {temUnidade(bill.tenantId, franchises)
                            ? <span className="block text-[10px] font-bold text-[#526078]">{nomeUnidade(bill.tenantId)}</span>
                            : <button type="button" onClick={() => handleStartEditBill(bill)} className="mb-0.5 block rounded-md bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-800 hover:bg-amber-200" title="Esta conta foi gravada sem unidade. Clique para escolher a unidade certa.">⚠ Sem unidade — definir</button>}
                          {bill.apelido && <span className="inline-block bg-[#edf2ff] text-[#3c63da] text-[9px] font-extrabold px-1.5 py-0.5 rounded-md mr-1">{bill.apelido}</span>}
                          <span className="text-[10px] text-[#69778c]">{bill.payMethod || "Não informado"}</span>
                        </td>
                        <td className="p-3 text-[#69778c] font-medium">
                          {new Date(`${bill.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="p-3" aria-label="Data do pagamento">
                          {bill.status === "paid" ? (
                            <>
                              <b className="block text-emerald-700">{bill.paidAt ? `Pago em ${dataBr(bill.paidAt)}` : "Pago (sem data)"}</b>
                              <span className="block text-[10px] text-[#69778c]">{bill.pagoPor === "conciliacao" ? "Achado no extrato" : bill.baixaEm ? `Marcado em ${quandoMarcou(bill.baixaEm)}${bill.baixaPor ? ` por ${bill.baixaPor}` : ""}` : "Baixa manual"}</span>
                            </>
                          ) : <span className="text-[10px] text-[#94a3b8]">Em aberto</span>}
                        </td>
                        <td className="p-3">
                          <span className="bg-[#f0f4f9] text-[#152238] px-2 py-0.5 text-[10px] font-bold rounded-full border border-[#e5eaf1]">{bill.cat}</span>
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-[#152238]">{formatBrl2(bill.value)}</td>
                        <td className="p-3 text-right flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartEditBill(bill)}
                            disabled={isSaving}
                            title="Editar compromisso"
                            className="text-[#3c63da] hover:text-[#2f52c0] p-1.5 rounded-lg hover:bg-blue-50 transition-all cursor-pointer inline-flex items-center gap-1 font-semibold text-xs"
                          >
                            <Edit3 className="h-4 w-4" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(bill.id)}
                            disabled={isSaving}
                            title={`Excluir ${rotuloConta(bill)}`}
                            className="text-[#991b1b] hover:text-red-800 p-1.5 rounded-lg hover:bg-red-50 transition-all cursor-pointer inline-flex items-center"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Marcar como paga: data do pagamento */}
      {baixando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Marcar como paga">
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-extrabold text-[#152238]">Marcar como paga</h3>
            <p className="text-xs text-[#526078]"><b>{rotuloConta(baixando)}</b> · {formatBrl2(baixando.value)} · vence {dataBr(baixando.vencimento)}</p>
            <label className="block"><span className="mb-1 block text-[10px] font-extrabold uppercase text-[#69778c]">Data em que foi pago</span>
              <input type="date" value={dataBaixa} max={hojeIso()} onChange={(e) => setDataBaixa(e.target.value)} aria-label="Data em que foi pago" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold" /></label>
            <p className="text-[10px] text-[#69778c]">Fica registrado também quando e por quem a baixa foi feita.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBaixando(null)} className="rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-bold text-[#526078]">Cancelar</button>
              <button type="button" disabled={!dataBaixa} onClick={confirmarBaixa} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Confirmar pagamento</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edição de Conta / Compromisso */}
      {editingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="max-h-[92vh] overflow-y-auto w-full max-w-md rounded-2xl border border-[#e5eaf1] bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#e5eaf1] pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3c63da]/10 text-[#3c63da]">
                  <Edit3 className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-[#152238]">
                  Editar Compromisso
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingBill(null)}
                className="rounded-lg p-1 text-[#69778c] hover:bg-slate-100 transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditBill} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Favorecido</label>
                <input type="text" value={editFavorecido} onChange={(e) => setEditFavorecido(e.target.value)} placeholder="Nome que está no boleto" aria-label="Favorecido (edição)" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none" />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Descrição
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  aria-label="Descrição (edição)"
                  className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none"
                />
              </div>
              {editingBill.status === "paid" && (
                <div>
                  <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Data do pagamento</label>
                  <input type="date" value={editPaidAt} onChange={(e) => setEditPaidAt(e.target.value)} aria-label="Data do pagamento (edição)" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none" />
                  {editingBill.baixaEm && <span className="mt-0.5 block text-[10px] text-[#69778c]">Marcada como paga em {quandoMarcou(editingBill.baixaEm)}{editingBill.baixaPor ? ` por ${editingBill.baixaPor}` : ""}</span>}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Valor (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-mono font-bold text-[#152238] focus:border-[#3c63da] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Data de Vencimento
                </label>
                <input
                  type="date"
                  value={editVenc}
                  onChange={(e) => setEditVenc(e.target.value)}
                  className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Categoria
                </label>
                <CategoriaCampo valor={editCat} onChange={setEditCat} opcoes={categoriasContas} rotulo="Categoria da conta (edição)" />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">Classificação no DRE / Analítico</label>
                <select value={editDreGrupo} onChange={(e) => setEditDreGrupo(e.target.value as any)} aria-label="Classificação da conta (edição)" className="w-full rounded-lg border border-[#e5eaf1] px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none">
                  {GRUPOS_DRE.map((g) => <option key={g.v} value={g.v}>{g.v ? g.l : `Automático — ${ROTULO_GRUPO[classifyExpense({ catId: "", catName: editCat, desc: editDesc })]}`}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Unidade
                </label>
                <select
                  value={editUnidade}
                  onChange={(e) => setEditUnidade(e.target.value)}
                  aria-label="Unidade da conta (edição)"
                  className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold text-[#152238] bg-white focus:border-[#3c63da] focus:outline-none ${editUnidade ? "border-[#e5eaf1]" : "border-amber-400"}`}
                >
                  <option value="">{editingBill && !temUnidade(editingBill.tenantId, franchises) ? "Sem unidade — escolha a correta" : "Escolha a unidade…"}</option>
                  {franchises.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}{businesses.length > 1 ? ` — ${businesses.find((b) => b.id === f.businessId)?.name || ""}` : ""}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#69778c] mb-1">
                  Forma de Pagamento
                </label>
                <CampoComNova valor={editPayMethod} onChange={setEditPayMethod} opcoes={formasContas} rotulo="Forma de pagamento (edição)" novaTexto="nova forma de pagamento" />
              </div>

              <Anexos anexos={editAnexos} onChange={setEditAnexos} tenantId={editUnidade || editingBill.tenantId} />
              <HistoricoRegistro registroId={editingBill.id} />

              <div className="flex justify-end gap-2 pt-2 border-t border-[#e5eaf1]">
                <button
                  type="button"
                  onClick={() => setEditingBill(null)}
                  className="px-4 py-2 rounded-lg border border-[#e5eaf1] bg-white text-xs font-bold text-[#526078] hover:bg-slate-50 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-[#3c63da] text-xs font-bold text-white hover:bg-[#2f52c0] transition-all cursor-pointer shadow-xs disabled:opacity-60"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
