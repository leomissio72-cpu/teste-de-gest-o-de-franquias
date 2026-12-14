import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  NotaFiscal,
  NfStatus,
  BillItem,
  FranchiseUnit,
  Business,
  ScreenType,
  UserSession,
  SystemSettings,
} from "../../types";
import {
  FileText,
  Upload,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  ShieldCheck,
  ArrowDownToLine,
  Trash2,
  Eye,
  X,
  RefreshCw,
  Key,
  Building2,
  Download,
  AlertTriangle,
  BarChart3,
  Settings,
  History,
  PlusCircle,
  RotateCcw,
  Copy,
} from "lucide-react";
import toast from "react-hot-toast";
import { apiFetch, apiPost } from "../../api";
import { formatCnpj } from "../FiscalFields";
import { CertificadoDigital } from "../CertificadoDigital";
import { DateMultiFilter } from "../DateMultiFilter";
import { ExportBar, ColunaExport } from "../ExportBar";
import { FiltroCategoria, PeriodoRapido, naCategoria, rotuloCategorias } from "../comum/FiltroPeriodoCategoria";
import { useGlobalDateFilter, dataNoPeriodo, descreverPeriodo } from "../DateFilterContext";
import {
  mapRecebida,
  onlyDigits,
  parseXmlNf,
  isMesmaNota,
  encontrarDuplicada,
  validarNotaLocal,
  contaDaNota,
  cnpjValido,
} from "../../utils/nfe";

type NfTab = "validar" | "historico" | "buscar" | "analise" | "configurar";

interface NotasFiscaisScreenProps {
  currentTenantId: string;
  currentBusinessId?: string;
  franchises: FranchiseUnit[];
  businesses: Business[];
  notas: NotaFiscal[];
  bills: BillItem[];
  userSession: UserSession;
  systemSettings?: SystemSettings;
  onSaveNotas: (notas: NotaFiscal[]) => Promise<void>;
  onSaveBills: (bills: BillItem[]) => Promise<void>;
  onNavigate: (screen: ScreenType) => void;
  onSaveSettings?: (settings: SystemSettings) => Promise<void>;
  onSaveFranchises?: (franchises: FranchiseUnit[]) => Promise<void>;
  nfeCertVault?: string;
  onServerState?: (state: any) => void;
}

interface CertResumo { cnpj: string; titular: string; validade: string; enviadoEm: string; proximaConsulta: number; ultimaMensagem: string; ultimaConsulta: string }
interface SefazStatus { certificadoGuardadoComSeguranca: boolean; armazenamentoPermanente: boolean; certificados: Record<string, CertResumo> }

const TOKEN_MASK = "__configurado__";
const SYNC_KEY = "nfe_auto_sync_v1";
const AUTO_SYNC_MS = 30 * 60 * 1000;

const statusMeta: Record<NfStatus, { label: string; icon: React.ReactNode; cls: string }> = {
  pendente: { label: "A validar", icon: <Clock className="h-3.5 w-3.5" />, cls: "bg-amber-50 text-amber-700 border-amber-200" },
  confirmada: { label: "A validar", icon: <Clock className="h-3.5 w-3.5" />, cls: "bg-amber-50 text-amber-700 border-amber-200" },
  rejeitada: { label: "Inválida", icon: <XCircle className="h-3.5 w-3.5" />, cls: "bg-red-50 text-red-700 border-red-200" },
  importada: { label: "Em Contas a Pagar", icon: <ArrowDownToLine className="h-3.5 w-3.5" />, cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const formatBrl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatDate = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d || "—");
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function readSyncState(): { at: number; versoes: Record<string, string> } {
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { at: 0, versoes: {} };
}

function writeSyncState(state: { at: number; versoes: Record<string, string> }) {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(state)); } catch {}
}

const emptyManual = { unidade: "", nomeEmitente: "", cnpjEmitente: "", numero: "", serie: "1", dataEmissao: "", vencimento: "", valor: "", chaveAcesso: "" };

export const NotasFiscaisScreen: React.FC<NotasFiscaisScreenProps> = ({
  currentTenantId,
  currentBusinessId = "all",
  franchises,
  businesses,
  notas,
  bills,
  userSession,
  systemSettings,
  onSaveNotas,
  onSaveBills,
  onNavigate,
  onSaveSettings,
  onSaveFranchises,
  nfeCertVault,
  onServerState,
}) => {
  const [activeTab, setActiveTab] = useState<NfTab>(() => {
    try {
      const pedido = sessionStorage.getItem("nfe_open_tab");
      sessionStorage.removeItem("nfe_open_tab");
      if (pedido === "configurar") return "configurar";
    } catch {}
    return "validar";
  });
  const [search, setSearch] = useState("");
  const [datas, setDatas] = useGlobalDateFilter();
  const [historicoFiltro, setHistoricoFiltro] = useState<"todos" | "importada" | "rejeitada">("todos");
  const [detailNf, setDetailNf] = useState<NotaFiscal | null>(null);
  const [saving, setSaving] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [consultaChave, setConsultaChave] = useState("");
  const [manual, setManual] = useState(emptyManual);
  const xmlInputRef = useRef<HTMLInputElement>(null);
  const notasRef = useRef(notas);
  notasRef.current = notas;
  const billsRef = useRef(bills);
  billsRef.current = bills;

  const hasNfeToken = Boolean(systemSettings?.nfeApiToken);
  const [sefazStatus, setSefazStatus] = useState<SefazStatus | null>(null);
  const certificados = sefazStatus?.certificados || {};
  const temCertificado = Object.keys(certificados).length > 0;
  const carregarStatus = async () => {
    try { setSefazStatus(await apiPost("/api/nfe/sefaz/status", { vault: nfeCertVault })); } catch {}
  };
  useEffect(() => { void carregarStatus(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const profile = String(userSession?.profile || "").toLowerCase();
  const canConfigure = ["dono", "equipe", "admin"].includes(profile);
  const meusIds = String(userSession?.tenant || "").split(",").map((v) => v.trim()).filter(Boolean);
  /** Administradores configuram todas as lojas; o franqueado, só as dele. */
  const podeGerir = (u: FranchiseUnit) => canConfigure || (profile === "franqueado" && meusIds.includes(u.id));
  const autor = userSession?.name || userSession?.login || "Sistema";

  // ── Escopo do filtro lateral (Franquia / Franqueado) ──────────────────────
  const isUnitSelected = franchises.some((f) => f.id === currentTenantId);
  const selectedBiz = businesses.find((b) => b.id === currentTenantId)?.id || (currentBusinessId !== "all" ? currentBusinessId : "");
  const scopeUnits = franchises.filter((f) => (isUnitSelected ? f.id === currentTenantId : selectedBiz ? f.businessId === selectedBiz : true));
  const scopeIds = new Set(scopeUnits.map((f) => f.id));
  // Configurar segue o filtro lateral; o franqueado vê só as lojas dele.
  const unidadesConfig = canConfigure ? scopeUnits : franchises.filter((u) => meusIds.includes(u.id));
  const isWholeNetwork = !isUnitSelected && !selectedBiz;
  const scopeLabel = isUnitSelected ? scopeUnits[0]?.name : selectedBiz ? `Marca ${businesses.find((b) => b.id === selectedBiz)?.name || ""}` : "Toda a rede";
  const unitByCnpj = useMemo(() => new Map(franchises.filter((f) => onlyDigits(f.fiscal?.cnpj).length === 14).map((f) => [onlyDigits(f.fiscal?.cnpj), f])), [franchises]);
  const unitName = (id: string) => franchises.find((f) => f.id === id)?.name || (id === "dono" ? "Matriz" : "Sem unidade");
  const unitsWithCnpj = scopeUnits.filter((f) => onlyDigits(f.fiscal?.cnpj).length === 14);


  const inScope = (n: NotaFiscal) => (scopeIds.has(n.tenantId) || (isWholeNetwork && !franchises.some((f) => f.id === n.tenantId)))
    && dataNoPeriodo(n.dataEmissao, datas);
  const scopeNotas = notas.filter(inScope);
  const [filtroCusto, setFiltroCusto] = useState<string[]>([]);
  const categoriaNota = (n: NotaFiscal) => (n.tipoCusto ? n.tipoCusto.toUpperCase() : "Sem classificação");
  const matchSearch = (n: NotaFiscal) => {
    if (!naCategoria(filtroCusto, categoriaNota(n))) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return [n.numero, n.nomeEmitente, n.cnpjEmitente, n.chaveAcesso, unitName(n.tenantId)].some((v) => String(v || "").toLowerCase().includes(q));
  };
  const aValidar = scopeNotas.filter((n) => (n.status === "pendente" || n.status === "confirmada") && matchSearch(n));
  const historico = scopeNotas.filter((n) => (n.status === "importada" || n.status === "rejeitada") && (historicoFiltro === "todos" || n.status === historicoFiltro) && matchSearch(n));

  // ── Gravação ───────────────────────────────────────────────────────────────
  /** Acrescenta notas novas ignorando as duplicadas (mesma chave ou mesmo emitente+número+série). */
  const adicionarNotas = async (candidatas: NotaFiscal[]) => {
    const base = [...notasRef.current];
    const novas: NotaFiscal[] = [];
    let duplicadas = 0;
    for (const nf of candidatas) {
      if (base.some((n) => isMesmaNota(n, nf)) || novas.some((n) => isMesmaNota(n, nf))) { duplicadas++; continue; }
      novas.push(nf);
    }
    if (novas.length) await onSaveNotas([...novas, ...base]);
    return { novas: novas.length, duplicadas };
  };

  const avisarResultado = (r: { novas: number; duplicadas: number }, origem: string) => {
    const partes = [`${r.novas} nota${r.novas === 1 ? "" : "s"} nova${r.novas === 1 ? "" : "s"} (${origem})`];
    if (r.duplicadas) partes.push(`${r.duplicadas} duplicada${r.duplicadas === 1 ? "" : "s"} ignorada${r.duplicadas === 1 ? "" : "s"}`);
    (r.novas ? toast.success : toast)(partes.join(" · "));
  };

  // ── Forma 1: busca automática pelos CNPJs das unidades (Focus NFe) ────────
  const [ultimaSync, setUltimaSync] = useState<number>(() => readSyncState().at);
  const syncRunning = useRef(false);
  const sincronizar = async (units: FranchiseUnit[], silent = false) => {
    if (syncRunning.current) return;
    const comCertificado = units.filter((u) => certificados[u.id]);
    if (comCertificado.length || (!hasNfeToken && temCertificado)) {
      syncRunning.current = true;
      setBuscando(true);
      try {
        const r = await apiPost("/api/nfe/sefaz/sincronizar", { unitIds: comCertificado.map((u) => u.id), vault: nfeCertVault });
        if (r?.state?.notasFiscais) await onSaveNotas(r.state.notasFiscais);
        if (r?.certificados) setSefazStatus((prev) => (prev ? { ...prev, certificados: r.certificados } : prev));
        const state = readSyncState(); state.at = Date.now(); writeSyncState(state); setUltimaSync(state.at);
        const falhas = (r?.unidades || []).filter((u: any) => !u.ok);
        if (falhas.length) toast.error(falhas.map((u: any) => `${unitName(u.unitId)}: ${u.mensagem}`).join("\n"), { duration: 9000 });
        if (!silent || r?.novas) {
          const partes = [`${r?.novas || 0} nota${r?.novas === 1 ? "" : "s"} nova${r?.novas === 1 ? "" : "s"} da Receita`];
          if (r?.duplicadas) partes.push(`${r.duplicadas} duplicada${r.duplicadas === 1 ? "" : "s"} ignorada${r.duplicadas === 1 ? "" : "s"}`);
          if (r?.canceladas) partes.push(`${r.canceladas} cancelada${r.canceladas === 1 ? "" : "s"} na Receita`);
          const espera = (r?.unidades || []).find((u: any) => /pausa/i.test(u.mensagem));
          if (espera && !r?.novas) partes.push(espera.mensagem);
          (r?.novas ? toast.success : toast)(partes.join(" · "), { duration: 6000 });
        }
      } catch (err: any) {
        if (!silent) toast.error(err?.message || "Erro ao consultar a Receita.");
      } finally {
        syncRunning.current = false;
        setBuscando(false);
      }
      if (!hasNfeToken) return;
      units = units.filter((u) => !certificados[u.id]);
      if (!units.length) return;
    }
    if (!hasNfeToken) {
      if (!silent) { toast.error("Envie o certificado digital das unidades na aba Configurar."); setActiveTab("configurar"); }
      return;
    }
    if (!units.length) {
      if (!silent) { toast.error("Nenhuma unidade com CNPJ. Cadastre na aba Configurar."); setActiveTab("configurar"); }
      return;
    }
    syncRunning.current = true;
    setBuscando(true);
    const state = readSyncState();
    const candidatas: NotaFiscal[] = [];
    const erros: string[] = [];
    try {
      for (const unit of units) {
        const cnpj = onlyDigits(unit.fiscal?.cnpj);
        try {
          const v = state.versoes[cnpj] ? `&versao=${encodeURIComponent(state.versoes[cnpj])}` : "";
          const data = await apiFetch(`/api/nfe/buscar?cnpj=${cnpj}${v}`);
          for (const item of data?.notas || []) {
            const nf = mapRecebida(item, unit.id, autor);
            if (nf) candidatas.push(nf);
          }
          if (data?.ultimaVersao) state.versoes[cnpj] = String(data.ultimaVersao);
        } catch (err: any) {
          erros.push(`${unit.name}: ${err?.message || "erro"}`);
        }
      }
      state.at = Date.now();
      writeSyncState(state);
      setUltimaSync(state.at);
      const r = await adicionarNotas(candidatas);
      if (erros.length) toast.error(erros.slice(0, 3).join("\n"), { duration: 8000 });
      if (!silent || r.novas) avisarResultado(r, `Receita, ${units.length} unidade${units.length === 1 ? "" : "s"}`);
    } finally {
      syncRunning.current = false;
      setBuscando(false);
    }
  };

  useEffect(() => {
    if (!hasNfeToken && !temCertificado) return;
    if (Date.now() - readSyncState().at < AUTO_SYNC_MS) return;
    const all = franchises.filter((f) => onlyDigits(f.fiscal?.cnpj).length === 14 || certificados[f.id]);
    if (all.length) void sincronizar(all, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasNfeToken, temCertificado]);

  // ── Forma 2: chave de acesso ──────────────────────────────────────────────
  const consultarChave = async () => {
    const chave = onlyDigits(consultaChave);
    if (chave.length !== 44) { toast.error("A chave tem 44 números."); return; }
    if (notasRef.current.some((n) => onlyDigits(n.chaveAcesso) === chave)) { toast("Esta nota já está no sistema (duplicada ignorada)."); return; }
    if (temCertificado) {
      setBuscando(true);
      try {
        await apiPost("/api/nfe/sefaz/status", { vault: nfeCertVault });
        const r = await apiFetch(`/api/nfe/sefaz/chave?chave=${chave}`);
        if (!r?.encontrada) { toast.error(r?.mensagem || "Nota não encontrada na Receita."); return; }
        const nf = mapRecebida({ ...r.nota, situacao: r.cancelada ? "cancelada" : r.nota.situacao }, r.nota.unitId, autor);
        if (!nf) { toast.error("Resposta da Receita sem os dados da nota."); return; }
        if (r.nota.xml) nf.xmlRaw = r.nota.xml;
        avisarResultado(await adicionarNotas([nf]), "chave de acesso");
        setConsultaChave("");
        setActiveTab("validar");
      } catch (err: any) {
        toast.error(err?.message || "Erro ao consultar a chave.");
      } finally {
        setBuscando(false);
      }
      return;
    }
    if (!hasNfeToken) { toast.error("Para buscar pela chave, envie o certificado digital de uma unidade (aba Configurar)."); setActiveTab("configurar"); return; }
    setBuscando(true);
    try {
      const data = await apiFetch(`/api/nfe/validar?chave=${chave}`);
      if (!data?.data || data.status !== 200) { toast.error("Nota não encontrada na Receita para os CNPJs cadastrados na Focus."); return; }
      const dest = unitByCnpj.get(onlyDigits(data.data.cnpj_destinatario));
      const nf = mapRecebida({ ...data.data, chave_nfe: chave }, dest?.id || currentTenantId, autor);
      if (!nf) { toast.error("Resposta da Receita sem os dados da nota."); return; }
      avisarResultado(await adicionarNotas([nf]), "chave de acesso");
      setConsultaChave("");
      setActiveTab("validar");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao consultar a chave.");
    } finally {
      setBuscando(false);
    }
  };

  // ── Forma 3: arquivos XML ────────────────────────────────────────────────
  const importarXml = async (files: FileList | null) => {
    if (!files?.length) return;
    setSaving(true);
    const candidatas: NotaFiscal[] = [];
    try {
      for (const file of Array.from(files)) {
        const parsed = parseXmlNf(await file.text(), currentTenantId, autor);
        if (!parsed) { toast.error(`${file.name}: não é um XML de NF-e válido.`); continue; }
        const dest = unitByCnpj.get(onlyDigits(parsed.cnpjDestinatario));
        if (dest) parsed.tenantId = dest.id;
        else if (!franchises.some((f) => f.id === parsed.tenantId)) {
          // Sem unidade com esse CNPJ e o menu não está numa loja: não grava em unidade errada.
          toast.error(`${file.name}: o CNPJ de destino (${parsed.cnpjDestinatario || "sem CNPJ"}) não é de nenhuma unidade. Cadastre o CNPJ da unidade ou escolha a loja no menu e importe de novo.`);
          continue;
        }
        candidatas.push({ id: `nfe-${parsed.chaveAcesso || `${parsed.cnpjEmitente}-${parsed.numero}-${Date.now()}-${candidatas.length}`}`, ...parsed });
      }
      if (candidatas.length) {
        avisarResultado(await adicionarNotas(candidatas), "XML");
        setActiveTab("validar");
      }
    } finally {
      setSaving(false);
      if (xmlInputRef.current) xmlInputRef.current.value = "";
    }
  };

  // ── Forma 4: lançamento manual ───────────────────────────────────────────
  const lancarManual = async () => {
    const valor = parseFloat(String(manual.valor).replace(/\./g, "").replace(",", "."));
    if (!manual.nomeEmitente.trim() || !manual.numero.trim() || !(valor > 0) || !manual.dataEmissao || !manual.unidade) {
      toast.error("Preencha unidade, fornecedor, número, data e valor.");
      return;
    }
    const unit = franchises.find((f) => f.id === manual.unidade);
    const chave = onlyDigits(manual.chaveAcesso);
    const nf: NotaFiscal = {
      id: `nfe-man-${Date.now()}`,
      chaveAcesso: chave.length === 44 ? chave : undefined,
      numero: manual.numero.trim(),
      serie: manual.serie.trim() || "1",
      dataEmissao: manual.dataEmissao,
      vencimento: manual.vencimento || undefined,
      cnpjEmitente: onlyDigits(manual.cnpjEmitente),
      nomeEmitente: manual.nomeEmitente.trim(),
      cnpjDestinatario: onlyDigits(unit?.fiscal?.cnpj),
      tenantId: manual.unidade,
      valor,
      status: "pendente",
      origem: "manual",
      createdAt: new Date().toISOString(),
      createdBy: autor,
      itens: [],
    };
    const r = await adicionarNotas([nf]);
    avisarResultado(r, "manual");
    if (r.novas) { setManual({ ...emptyManual, unidade: manual.unidade }); setActiveTab("validar"); }
  };

  // ── Validação: passou → Contas a Pagar; não passou → Histórico ───────────
  // Classificação de cada nota ao dar "de acordo" (CMV é o padrão).
  const [tipoNota, setTipoNota] = useState<Record<string, "cmv" | "cmo">>({});
  const tipoDe = (nf: NotaFiscal) => tipoNota[nf.id] || nf.tipoCusto || "cmv";

  /** "Não está de acordo": nota/boleto não reconhecido ou falso. Fica no Histórico e NÃO vira conta a pagar. */
  const recusar = async (nf: NotaFiscal) => {
    if (!window.confirm(`Marcar a NF ${nf.numero} de ${nf.nomeEmitente} como NÃO está de acordo?\n\nEla não entra em Contas a Pagar nem nos indicadores; fica no Histórico.`)) return;
    await onSaveNotas(notasRef.current.map((n) => (n.id === nf.id ? { ...n, status: "rejeitada" as NfStatus, recusadaManualmente: true, validadaEm: new Date().toISOString(), motivosInvalida: ["Não está de acordo: nota/boleto não reconhecido pela unidade (possível nota falsa)"] } : n)));
    if (detailNf?.id === nf.id) setDetailNf(null);
    toast.success("Nota marcada como não está de acordo. Ela ficou no Histórico e não entrou na plataforma.");
  };

  const validarUma = async (nf: NotaFiscal, lista: NotaFiscal[]) => {
    const motivos = validarNotaLocal(nf, franchises, lista);
    let validaNaReceita: boolean | undefined = nf.validaNaReceita;
    if (hasNfeToken && nf.chaveAcesso) {
      try {
        const data = await apiFetch(`/api/nfe/validar?chave=${onlyDigits(nf.chaveAcesso)}`);
        validaNaReceita = data?.valida === true;
        if (!validaNaReceita) motivos.push("Cancelada, denegada ou não encontrada na Receita Federal");
      } catch (err: any) {
        motivos.push(`Não foi possível consultar a Receita agora (${err?.message || "erro"})`);
      }
    } else if (nf.validaNaReceita === false) {
      motivos.push("Cancelada ou denegada na Receita Federal");
    }
    const validadaEm = new Date().toISOString();
    if (motivos.length) return { nota: { ...nf, status: "rejeitada" as NfStatus, validaNaReceita, validadaEm, motivosInvalida: motivos }, conta: null };
    const tipo = tipoDe(nf);
    const base = contaDaNota(nf, franchises.find((f) => f.id === nf.tenantId));
    // De acordo: vira conta a pagar na categoria escolhida (CMO ou CMV) e segue o fluxo de pagamento.
    const conta = { ...base, cat: tipo === "cmo" ? "CMO / Mão de obra" : "CMV / Fornecedor" };
    return { nota: { ...nf, status: "importada" as NfStatus, tipoCusto: tipo, recusadaManualmente: false, validaNaReceita, validadaEm, motivosInvalida: undefined, billId: conta.id }, conta };
  };

  const validar = async (alvos: NotaFiscal[]) => {
    if (!alvos.length) return;
    setSaving(true);
    try {
      let lista = [...notasRef.current];
      const novasContas: BillItem[] = [];
      let ok = 0;
      let invalidas = 0;
      for (const alvo of alvos) {
        const atual = lista.find((n) => n.id === alvo.id) || alvo;
        const { nota, conta } = await validarUma(atual, lista);
        lista = lista.map((n) => (n.id === nota.id ? nota : n));
        if (conta) {
          if (!billsRef.current.some((b) => b.id === conta.id) && !novasContas.some((b) => b.id === conta.id)) novasContas.push(conta);
          ok++;
        } else invalidas++;
        if (detailNf?.id === nota.id) setDetailNf(nota);
      }
      await onSaveNotas(lista);
      if (novasContas.length) await onSaveBills([...billsRef.current, ...novasContas]);
      if (ok) toast.success(`${ok} nota${ok === 1 ? "" : "s"} de acordo e enviada${ok === 1 ? "" : "s"} para Contas a Pagar (${alvos.length === 1 ? (tipoDe(alvos[0]) === "cmo" ? "CMO" : "CMV") : "classificação escolhida em cada uma"}).`);
      if (invalidas) toast.error(`${invalidas} nota${invalidas === 1 ? "" : "s"} inválida${invalidas === 1 ? "" : "s"}: guardada${invalidas === 1 ? "" : "s"} no Histórico com o motivo.`, { duration: 6000 });
    } finally {
      setSaving(false);
    }
  };

  const reabrir = async (nf: NotaFiscal) => {
    await onSaveNotas(notasRef.current.map((n) => (n.id === nf.id ? { ...n, status: "pendente" as NfStatus, motivosInvalida: undefined } : n)));
    toast.success("Nota voltou para A validar.");
  };

  const excluir = async (nf: NotaFiscal) => {
    if (!window.confirm(`Excluir a NF ${nf.numero} de ${nf.nomeEmitente}?`)) return;
    await onSaveNotas(notasRef.current.filter((n) => n.id !== nf.id));
    if (detailNf?.id === nf.id) setDetailNf(null);
    toast.success("Nota excluída.");
  };

  const baixarXml = async (nf: NotaFiscal) => {
    setSaving(true);
    try {
      const data = await apiFetch(`/api/nfe/xml?chave=${onlyDigits(nf.chaveAcesso)}`);
      const parsed = parseXmlNf(data.xml, nf.tenantId, nf.createdBy);
      if (!parsed) { toast.error("XML recebido, mas não foi possível ler os itens."); return; }
      const merged: NotaFiscal = { ...nf, itens: parsed.itens, xmlRaw: data.xml, vencimento: parsed.vencimento || nf.vencimento, numero: parsed.numero || nf.numero, serie: parsed.serie || nf.serie };
      await onSaveNotas(notasRef.current.map((n) => (n.id === nf.id ? merged : n)));
      setDetailNf(merged);
      toast.success("XML baixado: itens carregados.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao baixar o XML.");
    } finally {
      setSaving(false);
    }
  };

  // ── Configuração ─────────────────────────────────────────────────────────
  const [cnpjDraft, setCnpjDraft] = useState<Record<string, string>>({});
  const [tokenDraft, setTokenDraft] = useState("");
  const [ambienteDraft, setAmbienteDraft] = useState<"homologacao" | "producao">(systemSettings?.nfeApiAmbiente || "producao");
  const [teste, setTeste] = useState<{ tokenConfigurado: boolean; ambiente: string; resultados: Array<{ cnpj: string; ok: boolean; notas: number; mensagem: string }> } | null>(null);
  useEffect(() => { if (systemSettings?.nfeApiAmbiente) setAmbienteDraft(systemSettings.nfeApiAmbiente); }, [systemSettings?.nfeApiAmbiente]);

  const cnpjDe = (u: FranchiseUnit) => cnpjDraft[u.id] ?? (u.fiscal?.cnpj || "");
  const cnpjsAlterados = franchises.filter((u) => cnpjDraft[u.id] !== undefined && onlyDigits(cnpjDraft[u.id]) !== onlyDigits(u.fiscal?.cnpj));

  const salvarCnpjs = async () => {
    const invalidos = cnpjsAlterados.filter((u) => onlyDigits(cnpjDraft[u.id]) && !cnpjValido(cnpjDraft[u.id]));
    if (invalidos.length) { toast.error(`CNPJ inválido em: ${invalidos.map((u) => u.name).join(", ")}`); return; }
    setSaving(true);
    try {
      if (canConfigure && onSaveFranchises) {
        await onSaveFranchises(franchises.map((u) => (cnpjDraft[u.id] === undefined ? u : { ...u, fiscal: { ...(u.fiscal || {}), cnpj: formatCnpj(cnpjDraft[u.id]) } })));
      } else {
        for (const u of cnpjsAlterados.filter(podeGerir)) {
          const r = await apiPost("/api/nfe/unidade-fiscal", { unitId: u.id, fiscal: { cnpj: cnpjDraft[u.id] } });
          if (r?.state) onServerState?.(r.state);
        }
      }
      setCnpjDraft({});
      toast.success("CNPJs das unidades salvos.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível salvar os CNPJs.");
    } finally {
      setSaving(false);
    }
  };

  const salvarToken = async () => {
    if (!onSaveSettings || !systemSettings) return;
    const token = tokenDraft.trim();
    if (!token && !hasNfeToken) { toast.error("Cole o token da Focus NFe."); return; }
    setSaving(true);
    try {
      await onSaveSettings({ ...systemSettings, nfeApiToken: token || TOKEN_MASK, nfeApiAmbiente: ambienteDraft });
      setTokenDraft("");
      toast.success("Integração salva. Agora clique em Testar conexão.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível salvar o token.");
    } finally {
      setSaving(false);
    }
  };

  const testarConexao = async () => {
    setBuscando(true);
    try {
      const cnpjs = franchises.map((u) => onlyDigits(u.fiscal?.cnpj)).filter((c) => c.length === 14);
      setTeste(await apiFetch(`/api/nfe/testar?cnpjs=${cnpjs.join(",")}`));
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar a conexão.");
    } finally {
      setBuscando(false);
    }
  };

  const unidadesComCnpj = unidadesConfig.filter((u) => cnpjValido(u.fiscal?.cnpj)).length;
  const comCertificadoNoEscopo = unidadesConfig.filter((u) => certificados[u.id]).length;
  const passos = [
    { ok: unidadesComCnpj > 0, label: `CNPJ das unidades (${unidadesComCnpj}/${unidadesConfig.length})` },
    { ok: temCertificado || hasNfeToken, label: temCertificado ? `Certificado digital (${comCertificadoNoEscopo}/${unidadesConfig.length})` : hasNfeToken ? "Token Focus NFe" : "Certificado digital" },
    { ok: Object.values(certificados).some((c) => c.ultimaConsulta && !/falha|não foi possível|diferente/i.test(c.ultimaMensagem)) || Boolean(teste?.resultados?.length && teste.resultados.every((r) => r.ok)), label: "Consulta à Receita feita" },
  ];
  const integracaoPronta = passos[0].ok && passos[1].ok;

  // ── Envio do certificado A1 ──────────────────────────────────────────────
  const [certArquivo, setCertArquivo] = useState<Record<string, File | null>>({});
  const [certSenha, setCertSenha] = useState<Record<string, string>>({});
  const enviarCertificado = async (u: FranchiseUnit) => {
    const arquivo = certArquivo[u.id];
    if (!arquivo) { toast.error("Escolha o arquivo .pfx do certificado."); return; }
    if (!certSenha[u.id]) { toast.error("Digite a senha do certificado."); return; }
    setSaving(true);
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      let bin = "";
      bytes.forEach((b) => { bin += String.fromCharCode(b); });
      const r = await apiPost("/api/nfe/certificado", { unitId: u.id, pfxBase64: btoa(bin), senha: certSenha[u.id] });
      setSefazStatus((prev) => ({ certificadoGuardadoComSeguranca: prev?.certificadoGuardadoComSeguranca ?? false, armazenamentoPermanente: prev?.armazenamentoPermanente ?? false, certificados: r.certificados }));
      setCertArquivo({ ...certArquivo, [u.id]: null });
      setCertSenha({ ...certSenha, [u.id]: "" });
      toast.success(`Certificado de ${u.name} guardado.`);
      if (r.aviso) toast(r.aviso, { duration: 9000, icon: "⚠️" });
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o certificado.");
    } finally {
      setSaving(false);
    }
  };
  const removerCertificado = async (u: FranchiseUnit) => {
    if (!window.confirm(`Remover o certificado de ${u.name}?`)) return;
    try {
      const r = await apiPost(`/api/nfe/certificado/${encodeURIComponent(u.id)}`, {}, "DELETE");
      setSefazStatus((prev) => (prev ? { ...prev, certificados: r.certificados } : prev));
      toast.success("Certificado removido.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível remover.");
    }
  };

  // ── Análise ──────────────────────────────────────────────────────────────
  const analise = useMemo(() => {
    const validas = scopeNotas.filter((n) => n.status === "importada");
    const invalidas = scopeNotas.filter((n) => n.status === "rejeitada");
    const pendentes = scopeNotas.filter((n) => n.status === "pendente" || n.status === "confirmada");
    const soma = (l: NotaFiscal[]) => l.reduce((s, n) => s + (Number(n.valor) || 0), 0);
    const agrupar = (key: (n: NotaFiscal) => string) => {
      const map = new Map<string, { valor: number; qtd: number }>();
      scopeNotas.filter((n) => n.status !== "rejeitada").forEach((n) => {
        const k = key(n);
        const cur = map.get(k) || { valor: 0, qtd: 0 };
        map.set(k, { valor: cur.valor + (Number(n.valor) || 0), qtd: cur.qtd + 1 });
      });
      return Array.from(map.entries()).map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.valor - a.valor);
    };
    const motivos = new Map<string, number>();
    invalidas.forEach((n) => (n.motivosInvalida || ["Sem motivo registrado"]).forEach((m) => motivos.set(m, (motivos.get(m) || 0) + 1)));
    const duplicadasNaBase = scopeNotas.filter((n) => encontrarDuplicada(n, scopeNotas)).length;
    return {
      total: scopeNotas.length,
      valorTotal: soma(scopeNotas.filter((n) => n.status !== "rejeitada")),
      validas: { qtd: validas.length, valor: soma(validas) },
      invalidas: { qtd: invalidas.length, valor: soma(invalidas) },
      pendentes: { qtd: pendentes.length, valor: soma(pendentes) },
      fornecedores: agrupar((n) => n.nomeEmitente || "—").slice(0, 8),
      unidades: agrupar((n) => unitName(n.tenantId)),
      meses: agrupar((n) => (n.dataEmissao || "").slice(0, 7)).sort((a, b) => a.nome.localeCompare(b.nome)).slice(-6),
      motivos: Array.from(motivos.entries()).sort((a, b) => b[1] - a[1]),
      duplicadasNaBase,
      ticketMedio: (() => { const v = scopeNotas.filter((n) => n.status !== "rejeitada"); return v.length ? soma(v) / v.length : 0; })(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeNotas.map((n) => `${n.id}:${n.status}:${n.valor}`).join("|"), franchises]);

  const colunasExport: ColunaExport<NotaFiscal>[] = [
    { titulo: "Unidade", valor: (n) => unitName(n.tenantId) },
    { titulo: "Fornecedor", valor: (n) => n.nomeEmitente },
    { titulo: "CNPJ fornecedor", valor: (n) => (n.cnpjEmitente ? formatCnpj(n.cnpjEmitente) : "") },
    { titulo: "Número", valor: (n) => n.numero },
    { titulo: "Série", valor: (n) => n.serie || "" },
    { titulo: "Emissão", valor: (n) => formatDate(n.dataEmissao) },
    { titulo: "Vencimento", valor: (n) => formatDate(n.vencimento) },
    { titulo: "Valor", valor: (n) => Number(n.valor) || 0, numero: true },
    { titulo: "Situação", valor: (n) => statusMeta[n.status].label },
    { titulo: "Motivo", valor: (n) => (n.motivosInvalida || []).join(" / ") },
    { titulo: "Origem", valor: (n) => n.origem },
    { titulo: "Chave de acesso", valor: (n) => n.chaveAcesso || "" },
  ];

  // ── UI ───────────────────────────────────────────────────────────────────
  const card = "rounded-2xl border border-[#e5eaf1] bg-white shadow-xs";
  const input = "w-full rounded-xl border border-[#e5eaf1] bg-[#f8faff] px-3 py-2 text-xs font-semibold text-[#152238] focus:border-[#3c63da] focus:outline-none";

  const tabelaNotas = (lista: NotaFiscal[], modo: "validar" | "historico") => (
    <div className={`${card} overflow-hidden`}>
      {lista.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 text-[#94a3b8]">
          <FileText className="h-10 w-10 mb-3 opacity-30" />
          <p className="font-bold text-sm">{modo === "validar" ? "Nenhuma nota esperando validação" : "Nenhuma nota no histórico"}</p>
          <p className="text-xs mt-1">{modo === "validar" ? "Use a aba Buscar notas para trazer da Receita, por XML ou manualmente." : "Notas validadas e inválidas aparecem aqui."}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#e5eaf1] bg-[#f8faff] text-[10px] font-extrabold uppercase tracking-wider text-[#8ea1be]">
                <th className="px-4 py-3 text-left">Fornecedor</th>
                <th className="px-4 py-3 text-left">Unidade</th>
                <th className="px-4 py-3 text-left">Nº / Série</th>
                <th className="px-4 py-3 text-left">Emissão</th>
                <th className="px-4 py-3 text-right">Valor</th>
                <th className="px-4 py-3 text-left">{modo === "validar" ? "Origem" : "Situação"}</th>
                <th className="px-4 py-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f4fb]">
              {lista.map((nf) => {
                const dup = modo === "validar" && encontrarDuplicada(nf, notas);
                return (
                  <tr key={nf.id} className="hover:bg-[#f8faff]">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#152238] truncate max-w-[200px]">{nf.nomeEmitente}</p>
                      <p className="text-[10px] text-[#8ea1be] font-mono">{nf.cnpjEmitente ? formatCnpj(nf.cnpjEmitente) : "—"}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#4b5e7a]">{unitName(nf.tenantId)}</td>
                    <td className="px-4 py-3 font-bold text-[#152238]">{nf.numero}<span className="text-[10px] text-[#8ea1be] font-semibold"> / {nf.serie || "—"}</span></td>
                    <td className="px-4 py-3 text-[#4b5e7a]">{formatDate(nf.dataEmissao)}</td>
                    <td className="px-4 py-3 text-right font-extrabold text-[#152238]">{formatBrl(nf.valor)}</td>
                    <td className="px-4 py-3">
                      {modo === "validar" ? (
                        <span className="flex flex-wrap items-center gap-1">
                          <span className="rounded-full bg-[#eff4ff] px-2 py-0.5 text-[10px] font-bold text-[#3c63da] capitalize">{nf.origem === "receita" ? "Receita" : nf.origem === "xml" ? "XML" : "Manual"}</span>
                          {dup && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600"><Copy className="inline h-3 w-3" /> duplicada</span>}
                        </span>
                      ) : (
                        <span>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta[nf.status].cls}`}>{statusMeta[nf.status].icon}{statusMeta[nf.status].label}</span>
                          {nf.status === "rejeitada" && nf.motivosInvalida?.length ? <span className="mt-1 block max-w-[220px] text-[10px] text-red-600">{nf.motivosInvalida.join(" · ")}</span> : null}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button onClick={() => setDetailNf(nf)} title="Ver detalhes" className="flex h-7 w-7 items-center justify-center rounded-lg text-[#69778c] hover:bg-[#eff4ff] hover:text-[#3c63da]"><Eye className="h-3.5 w-3.5" /></button>
                        {modo === "validar" && (
                          <>
                            <select value={tipoDe(nf)} onChange={(e) => setTipoNota((p) => ({ ...p, [nf.id]: e.target.value as "cmv" | "cmo" }))} aria-label={`Classificação da NF ${nf.numero}`} title="Classificação do custo" className="rounded-lg border border-[#dce4f0] bg-white px-1.5 py-1 text-[10px] font-bold text-[#152238]">
                              <option value="cmv">CMV</option>
                              <option value="cmo">CMO</option>
                            </select>
                            <button onClick={() => validar([nf])} disabled={saving} title="Estou de acordo: vira conta a pagar (CMV ou CMO)" className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                              <ShieldCheck className="h-3.5 w-3.5" /> De acordo
                            </button>
                            <button onClick={() => void recusar(nf)} disabled={saving} title="Não está de acordo (nota/boleto falso ou não reconhecido): não entra na plataforma" className="flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">
                              Não está de acordo
                            </button>
                          </>
                        )}
                        {modo === "historico" && nf.status === "rejeitada" && (
                          <button onClick={() => reabrir(nf)} title="Voltar para A validar" className="flex h-7 w-7 items-center justify-center rounded-lg text-amber-600 hover:bg-amber-50"><RotateCcw className="h-3.5 w-3.5" /></button>
                        )}
                        {nf.status !== "importada" && (
                          <button onClick={() => excluir(nf)} title="Excluir" className="flex h-7 w-7 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-red-50 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const detalhe = () => {
    if (!detailNf) return null;
    const nf = notas.find((n) => n.id === detailNf.id) || detailNf;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setDetailNf(null)}>
        <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog">
          <div className="flex items-center justify-between border-b border-[#e5eaf1] px-5 py-4">
            <div>
              <p className="text-xs font-semibold text-[#8ea1be]">NF-e nº {nf.numero} · Série {nf.serie || "—"}</p>
              <h3 className="text-base font-extrabold text-[#152238]">{nf.nomeEmitente}</h3>
            </div>
            <button onClick={() => setDetailNf(null)} className="text-[#94a3b8] hover:text-[#152238]" aria-label="Fechar"><X className="h-5 w-5" /></button>
          </div>
          <div className="space-y-3 px-5 py-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-[#8ea1be]">CNPJ fornecedor</p><p className="font-mono font-bold">{nf.cnpjEmitente ? formatCnpj(nf.cnpjEmitente) : "—"}</p></div>
              <div><p className="text-[#8ea1be]">Unidade (destinatário)</p><p className="font-bold">{unitName(nf.tenantId)}</p></div>
              <div><p className="text-[#8ea1be]">Emissão</p><p className="font-bold">{formatDate(nf.dataEmissao)}</p></div>
              <div><p className="text-[#8ea1be]">Vencimento</p><p className="font-bold">{formatDate(nf.vencimento)}</p></div>
              <div><p className="text-[#8ea1be]">Valor</p><p className="text-sm font-extrabold">{formatBrl(nf.valor)}</p></div>
              <div><p className="text-[#8ea1be]">Situação</p><span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta[nf.status].cls}`}>{statusMeta[nf.status].icon}{statusMeta[nf.status].label}</span></div>
            </div>
            {nf.chaveAcesso && <div className="rounded-xl border border-[#e5eaf1] bg-[#f8faff] px-3 py-2"><p className="text-[#8ea1be]">Chave de acesso</p><p className="break-all font-mono text-[10px]">{nf.chaveAcesso}</p></div>}
            {nf.motivosInvalida?.length ? <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700"><p className="font-bold">Motivos da invalidação</p>{nf.motivosInvalida.map((m) => <p key={m}>• {m}</p>)}</div> : null}
            {(nf.itens || []).length > 0 && (
              <div>
                <p className="mb-1 font-semibold text-[#8ea1be]">Itens ({nf.itens!.length})</p>
                <div className="max-h-32 space-y-1 overflow-y-auto">
                  {nf.itens!.map((it, i) => <div key={i} className="flex justify-between rounded bg-[#f8faff] px-2 py-1"><span className="truncate">{it.descricao}</span><span className="ml-2 shrink-0 font-bold">{formatBrl(it.valorTotal)}</span></div>)}
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-[#e5eaf1] px-5 py-3">
            {hasNfeToken && nf.origem === "receita" && !(nf.itens || []).length && (
              <button onClick={() => baixarXml(nf)} disabled={saving} className="flex items-center gap-1.5 rounded-lg border border-[#c4d3f0] px-3 py-1.5 text-xs font-bold hover:bg-[#f8faff] disabled:opacity-50"><Download className="h-3.5 w-3.5" /> Baixar XML e itens</button>
            )}
            {(nf.status === "pendente" || nf.status === "confirmada") && (
              <>
                <select value={tipoDe(nf)} onChange={(e) => setTipoNota((p) => ({ ...p, [nf.id]: e.target.value as "cmv" | "cmo" }))} aria-label="Classificação do custo" className="rounded-lg border border-[#dce4f0] bg-white px-2 py-1.5 text-xs font-bold text-[#152238]">
                  <option value="cmv">CMV — mercadoria / insumo</option>
                  <option value="cmo">CMO — mão de obra / serviço</option>
                </select>
                <button onClick={() => validar([nf])} disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><ShieldCheck className="h-3.5 w-3.5" /> De acordo — enviar para Contas a Pagar</button>
                <button onClick={() => void recusar(nf)} disabled={saving} className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">Não está de acordo (falsa)</button>
              </>
            )}
            {nf.status === "importada" && (
              <button onClick={() => onNavigate("pagamentos_despesas")} className="flex items-center gap-1.5 rounded-lg bg-[#3c63da] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2f52c0]"><ArrowDownToLine className="h-3.5 w-3.5" /> Ver em Contas a Pagar</button>
            )}
            {nf.status === "rejeitada" && (
              <button onClick={() => reabrir(nf)} className="flex items-center gap-1.5 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-50"><RotateCcw className="h-3.5 w-3.5" /> Validar de novo</button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const tabs: Array<{ key: NfTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { key: "validar", label: "A validar", icon: <Clock className="h-3.5 w-3.5" />, badge: scopeNotas.filter((n) => n.status === "pendente" || n.status === "confirmada").length },
    { key: "historico", label: "Histórico", icon: <History className="h-3.5 w-3.5" /> },
    { key: "buscar", label: "Buscar notas", icon: <Search className="h-3.5 w-3.5" /> },
    { key: "analise", label: "Análise", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { key: "configurar", label: "Configurar", icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  const barra = (valor: number, max: number, cor: string) => (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[#eef2f8]"><div className={`h-full rounded-full ${cor}`} style={{ width: `${max > 0 ? Math.max(3, (valor / max) * 100) : 0}%` }} /></div>
  );

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {detalhe()}

      <div className={`${card} px-5 py-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eff4ff]"><FileText className="h-5 w-5 text-[#3c63da]" /></div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-[#152238]">Notas Fiscais</h2>
              <p className="text-xs text-[#8ea1be]">Escopo: <b className="text-[#4b5e7a]">{scopeLabel}</b> · use o filtro lateral para trocar a franquia ou unidade</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => sincronizar(unitsWithCnpj)} disabled={buscando} className="flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60">
              <RefreshCw className={`h-3.5 w-3.5 ${buscando ? "animate-spin" : ""}`} /> {buscando ? "Buscando..." : "Buscar na Receita agora"}
            </button>
          </div>
        </div>

        <div className={`mt-3 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${integracaoPronta ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50"}`}>
          {integracaoPronta ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-500" />}
          <span className={`font-bold ${integracaoPronta ? "text-emerald-800" : "text-amber-800"}`}>{integracaoPronta ? "Busca automática ligada" : "Busca automática ainda não configurada"}</span>
          {passos.map((p) => <span key={p.label} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.ok ? "bg-emerald-100 text-emerald-700" : "bg-white text-[#94a3b8] border border-[#e5eaf1]"}`}>{p.ok ? "✓" : "○"} {p.label}</span>)}
          {integracaoPronta && ultimaSync ? <span className="text-[10px] text-[#69778c]">Última busca: {new Date(ultimaSync).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span> : null}
          {!integracaoPronta && (canConfigure || profile === "franqueado") && <button onClick={() => setActiveTab("configurar")} className="ml-auto rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-amber-700">{profile === "franqueado" ? "Configurar minha loja" : "Configurar agora"}</button>}
        </div>

        <div className="mt-4 flex gap-1 overflow-x-auto border-b border-[#e5eaf1]">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => setActiveTab(t.key)} className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-bold transition-colors ${activeTab === t.key ? "border-[#3c63da] text-[#3c63da]" : "border-transparent text-[#69778c] hover:text-[#152238]"}`}>
              {t.icon} {t.label}
              {t.badge ? <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-700">{t.badge}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {/* Envio do certificado sempre à vista, em todas as abas. */}
      {(canConfigure || profile === "franqueado") && (
        <CertificadoDigital
          unidades={unidadesConfig}
          userSession={userSession}
          vault={nfeCertVault}
          onAtualizado={(certs) => setSefazStatus((prev) => ({ certificadoGuardadoComSeguranca: prev?.certificadoGuardadoComSeguranca ?? false, armazenamentoPermanente: prev?.armazenamentoPermanente ?? false, certificados: certs as any }))}
        />
      )}

      {activeTab !== "configurar" && activeTab !== "buscar" && (
        <div className={`${card} px-4 py-3`}>
          <p className="mb-2 text-[10px] font-extrabold uppercase tracking-widest text-[#8ea1be]">Período de emissão · vale para todo o sistema</p>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <PeriodoRapido selection={datas} onChange={setDatas} />
            <FiltroCategoria valor={filtroCusto} onChange={setFiltroCusto} categorias={["CMV", "CMO", "Sem classificação"]} rotulo="Classificação (CMV/CMO)" />
          </div>
          <DateMultiFilter selection={datas} onChange={setDatas} />
        </div>
      )}

      {(activeTab === "validar" || activeTab === "historico") && (
        <div className={`${card} flex flex-wrap items-center gap-2 px-4 py-3`}>
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94a3b8]" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por fornecedor, número, CNPJ, chave ou unidade..." className={`${input} pl-9`} />
          </div>
          <ExportBar nome={activeTab === "validar" ? "Notas a validar" : "Histórico de notas"} subtitulo={`Escopo: ${scopeLabel} · Período: ${descreverPeriodo(datas)}${filtroCusto.length ? ` · Categoria: ${rotuloCategorias(filtroCusto)}` : ""}`} colunas={colunasExport} linhas={activeTab === "validar" ? aValidar : historico} />
          {activeTab === "validar" && aValidar.length > 0 && (
            <button onClick={() => { if (window.confirm(`Dar "de acordo" em todas as ${aValidar.length} notas? Cada uma vai para Contas a Pagar com a classificação (CMV/CMO) escolhida na linha. Confira antes: notas falsas devem ser marcadas como "Não está de acordo".`)) void validar(aValidar); }} disabled={saving} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
              <ShieldCheck className="h-3.5 w-3.5" /> De acordo com todas ({aValidar.length})
            </button>
          )}
          {activeTab === "historico" && (
            <div className="flex gap-1">
              {([["todos", "Todas"], ["importada", "Em Contas a Pagar"], ["rejeitada", "Inválidas"]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setHistoricoFiltro(k)} className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${historicoFiltro === k ? "bg-[#3c63da] text-white" : "bg-[#f1f5fb] text-[#4b5e7a]"}`}>{l}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "validar" && (
        <>
          <p className="px-1 text-[11px] text-[#69778c]">
            Ao validar, o sistema confere a <b>chave de acesso</b>, se o <b>destinatário é uma das suas unidades</b>, se a nota <b>não é duplicada</b> e, com o token, a <b>situação na Receita</b>. Passou → vai para <b>Contas a Pagar</b>. Não passou → fica no <b>Histórico</b> com o motivo.
          </p>
          {tabelaNotas(aValidar, "validar")}
        </>
      )}

      {activeTab === "historico" && tabelaNotas(historico, "historico")}

      {activeTab === "buscar" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><RefreshCw className="h-4 w-4 text-emerald-600" /> 1. Automático pelo CNPJ das unidades</h4>
            <p className="text-xs text-[#69778c]">Traz da Receita Federal todas as notas emitidas contra cada unidade, usando o certificado digital dela (gratuito). Roda sozinho ao abrir esta tela, respeitando a pausa de 1 hora que a Receita exige.</p>
            <div className="divide-y divide-[#f0f4fb] rounded-xl border border-[#eef2f8]">
              {scopeUnits.map((u) => (
                <div key={u.id} className="flex items-center justify-between px-3 py-2 text-xs">
                  <span className="font-bold text-[#152238]">{u.name}</span>
                  {cnpjValido(u.fiscal?.cnpj) ? <span className="font-mono text-[#4b5e7a]">{formatCnpj(u.fiscal!.cnpj!)}</span> : <button onClick={() => setActiveTab("configurar")} className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">Cadastrar CNPJ</button>}
                </div>
              ))}
            </div>
            <button onClick={() => sincronizar(unitsWithCnpj)} disabled={buscando} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${buscando ? "animate-spin" : ""}`} /> Buscar agora ({unitsWithCnpj.length} unidade{unitsWithCnpj.length === 1 ? "" : "s"})</button>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><Upload className="h-4 w-4 text-[#3c63da]" /> 2. Arquivos XML</h4>
            <p className="text-xs text-[#69778c]">Envie um ou vários XML recebidos por e-mail. A unidade é identificada pelo CNPJ do destinatário.</p>
            <input ref={xmlInputRef} type="file" accept=".xml" multiple className="hidden" onChange={(e) => importarXml(e.target.files)} />
            <button onClick={() => xmlInputRef.current?.click()} disabled={saving} className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[#c4d3f0] bg-[#f8faff] py-6 text-xs font-bold text-[#3c63da] hover:border-[#3c63da] hover:bg-[#eff4ff]">
              <Upload className="h-6 w-6" /> Selecionar arquivos XML
            </button>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><Key className="h-4 w-4 text-[#3c63da]" /> 3. Chave de acesso</h4>
            <p className="text-xs text-[#69778c]">Cole os 44 números da chave (está no DANFE, a folha impressa da nota). Funciona para notas destinadas a uma unidade com certificado.</p>
            <div className="flex gap-2">
              <input value={consultaChave} onChange={(e) => setConsultaChave(onlyDigits(e.target.value).slice(0, 44))} placeholder="0000 0000 0000 ..." className={`${input} font-mono`} />
              <button onClick={consultarChave} disabled={buscando || consultaChave.length !== 44} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#3c63da] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Search className="h-3.5 w-3.5" /> Buscar</button>
            </div>
            <p className="text-[10px] text-[#8ea1be]">{consultaChave.length}/44 números</p>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><PlusCircle className="h-4 w-4 text-[#3c63da]" /> 4. Lançar manualmente</h4>
            <div className="grid grid-cols-2 gap-2">
              <select value={manual.unidade} onChange={(e) => setManual({ ...manual, unidade: e.target.value })} className={`${input} col-span-2`} aria-label="Unidade">
                <option value="">Unidade que recebeu a nota</option>
                {scopeUnits.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <input value={manual.nomeEmitente} onChange={(e) => setManual({ ...manual, nomeEmitente: e.target.value })} placeholder="Fornecedor" className={`${input} col-span-2`} />
              <input value={manual.cnpjEmitente} onChange={(e) => setManual({ ...manual, cnpjEmitente: formatCnpj(e.target.value) })} placeholder="CNPJ do fornecedor" className={`${input} font-mono`} />
              <input value={manual.valor} onChange={(e) => setManual({ ...manual, valor: e.target.value })} placeholder="Valor (ex.: 1250,90)" className={input} />
              <input value={manual.numero} onChange={(e) => setManual({ ...manual, numero: e.target.value })} placeholder="Número da nota" className={input} />
              <input value={manual.serie} onChange={(e) => setManual({ ...manual, serie: e.target.value })} placeholder="Série" className={input} />
              <label className="text-[10px] font-bold text-[#69778c]">Emissão<input type="date" value={manual.dataEmissao} onChange={(e) => setManual({ ...manual, dataEmissao: e.target.value })} className={input} /></label>
              <label className="text-[10px] font-bold text-[#69778c]">Vencimento<input type="date" value={manual.vencimento} onChange={(e) => setManual({ ...manual, vencimento: e.target.value })} className={input} /></label>
              <input value={manual.chaveAcesso} onChange={(e) => setManual({ ...manual, chaveAcesso: onlyDigits(e.target.value).slice(0, 44) })} placeholder="Chave de acesso (opcional)" className={`${input} col-span-2 font-mono`} />
            </div>
            <button onClick={lancarManual} className="flex items-center gap-1.5 rounded-xl bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2f52c0]"><PlusCircle className="h-3.5 w-3.5" /> Lançar nota</button>
          </div>
          <p className="px-1 text-[11px] text-[#69778c] lg:col-span-2">Em todas as formas, nota repetida (mesma chave, ou mesmo fornecedor + número + série) é ignorada automaticamente.</p>
        </div>
      )}

      {activeTab === "analise" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { l: "Notas no período", v: String(analise.total), s: `${formatBrl(analise.ticketMedio)} por nota válida`, c: "text-[#152238]" },
              { l: "Em Contas a Pagar", v: formatBrl(analise.validas.valor), s: `${analise.validas.qtd} validadas`, c: "text-emerald-700" },
              { l: "A validar", v: formatBrl(analise.pendentes.valor), s: `${analise.pendentes.qtd} notas`, c: "text-amber-700" },
              { l: "Inválidas (histórico)", v: formatBrl(analise.invalidas.valor), s: `${analise.invalidas.qtd} notas`, c: "text-red-600" },
              { l: "Duplicadas na base", v: String(analise.duplicadasNaBase), s: "não entram nos totais", c: "text-[#4b5e7a]" },
            ].map((k) => (
              <div key={k.l} className={`${card} px-4 py-3`}>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#94a3b8]">{k.l}</p>
                <p className={`mt-1 text-lg font-black ${k.c}`}>{k.v}</p>
                <p className="text-[10px] text-[#8ea1be]">{k.s}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {[
              { titulo: "Maiores fornecedores", dados: analise.fornecedores, cor: "bg-[#3c63da]" },
              { titulo: "Compras por unidade", dados: analise.unidades, cor: "bg-emerald-500" },
              { titulo: "Compras por mês", dados: analise.meses.map((m) => ({ ...m, nome: m.nome ? `${MESES[Number(m.nome.slice(5, 7)) - 1]}/${m.nome.slice(2, 4)}` : "—" })), cor: "bg-orange-500" },
            ].map((bloco) => {
              const max = Math.max(0, ...bloco.dados.map((d) => d.valor));
              return (
                <div key={bloco.titulo} className={`${card} space-y-3 p-5`}>
                  <h4 className="text-sm font-extrabold text-[#152238]">{bloco.titulo}</h4>
                  {bloco.dados.length === 0 ? <p className="text-xs text-[#94a3b8]">Sem notas no filtro selecionado.</p> : bloco.dados.map((d) => (
                    <div key={d.nome} className="space-y-1">
                      <div className="flex justify-between gap-2 text-xs"><span className="truncate font-semibold text-[#4b5e7a]">{d.nome}</span><span className="shrink-0 font-bold text-[#152238]">{formatBrl(d.valor)} <span className="font-normal text-[#94a3b8]">· {d.qtd}</span></span></div>
                      {barra(d.valor, max, bloco.cor)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div className={`${card} p-5`}>
            <h4 className="mb-2 text-sm font-extrabold text-[#152238]">Por que notas foram invalidadas</h4>
            {analise.motivos.length === 0 ? <p className="text-xs text-[#94a3b8]">Nenhuma nota inválida no filtro selecionado.</p> : (
              <ul className="space-y-1 text-xs">{analise.motivos.map(([m, q]) => <li key={m} className="flex justify-between"><span className="text-[#4b5e7a]">{m}</span><b className="text-red-600">{q}</b></li>)}</ul>
            )}
          </div>
          <p className="px-1 text-[11px] text-[#69778c]">Tudo nesta aba segue o filtro lateral (Franquia/Franqueado) e o período (ano, mês e dia) escolhido acima. Notas inválidas não entram nos totais de compras.</p>
        </div>
      )}

      {activeTab === "configurar" && (
        <div className="space-y-4">
          {profile === "franqueado" && (
            <div className="rounded-2xl border border-[#dbeafe] bg-[#eff4ff] p-4 text-xs text-[#1e3a8a]">
              <b>Configure aqui a sua loja</b> para as notas fiscais chegarem sozinhas: 1) confira o CNPJ, 2) envie o certificado digital A1 (arquivo .pfx e senha, peça ao seu contador) e 3) clique em Consultar a Receita. Seu certificado fica cifrado e ninguém consegue vê-lo.
            </div>
          )}
          {!canConfigure && profile !== "franqueado" && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">Somente o franqueado da loja ou os administradores podem alterar esta configuração. Você pode acompanhar o andamento abaixo.</div>
          )}
          {canConfigure && (() => {
            const linhas = unidadesConfig.map((u) => {
              const c = certificados[u.id];
              const dias = c?.validade ? Math.floor((Date.parse(c.validade) - Date.now()) / 86400000) : null;
              return { u, cnpj: cnpjValido(u.fiscal?.cnpj), c, dias, erro: c?.ultimaMensagem && /falha|não foi possível|diferente|inesperada|outra empresa/i.test(c.ultimaMensagem) };
            });
            const prontas = linhas.filter((l) => l.cnpj && l.c && (l.dias ?? 1) > 0 && !l.erro).length;
            const mensagem = `Olá! Para as notas fiscais da sua loja entrarem sozinhas no sistema, faça uma vez só:\n\n1. Peça ao seu contador o *certificado digital A1* da empresa (arquivo .pfx) e a senha. Se só tiver certificado A3 (cartão/token), é preciso comprar um A1.\n2. Entre no sistema: ${typeof window !== "undefined" ? window.location.origin : ""}\n3. Menu *Notas Fiscais* → aba *Configurar*.\n4. Confira o CNPJ da sua loja e clique em *Salvar CNPJs*.\n5. Em *Certificado digital*, escolha o arquivo .pfx, digite a senha e clique em *Enviar certificado*.\n6. Clique em *Consultar a Receita agora*.\n\nSeu certificado fica cifrado e ninguém consegue ver o arquivo nem a senha.`;
            return (
              <div className={`${card} space-y-3 p-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-[#152238]">Situação das lojas <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-700">{prontas} de {unidadesConfig.length} prontas</span></h4>
                  <button onClick={async () => { try { await navigator.clipboard.writeText(mensagem); toast.success("Mensagem copiada. Cole no WhatsApp ou e-mail dos franqueados."); } catch { window.prompt("Copie a mensagem:", mensagem); } }} className="flex items-center gap-1.5 rounded-xl bg-[#3c63da] px-3 py-2 text-xs font-bold text-white hover:bg-[#2f52c0]"><Copy className="h-3.5 w-3.5" /> Copiar instruções para os franqueados</button>
                </div>
                <p className="text-xs text-[#69778c]">Cada franqueado pode entrar com o próprio login e cadastrar o CNPJ e o certificado da loja dele. Você também pode fazer por eles, nos passos abaixo.</p>
                <div className="overflow-x-auto rounded-xl border border-[#eef2f8]">
                  <table className="w-full text-xs">
                    <thead><tr className="bg-[#f8faff] text-left text-[10px] font-extrabold uppercase tracking-wider text-[#8ea1be]"><th className="px-3 py-2">Loja</th><th className="px-3 py-2">CNPJ</th><th className="px-3 py-2">Certificado</th><th className="px-3 py-2">Última consulta</th></tr></thead>
                    <tbody className="divide-y divide-[#f0f4fb]">
                      {linhas.map(({ u, cnpj, c, dias, erro }) => (
                        <tr key={u.id}>
                          <td className="px-3 py-2 font-bold text-[#152238]">{u.name}</td>
                          <td className="px-3 py-2">{cnpj ? <span className="text-emerald-700">✓ {u.fiscal?.cnpj}</span> : <span className="font-bold text-amber-700">Falta</span>}</td>
                          <td className="px-3 py-2">{!c ? <span className="font-bold text-amber-700">Falta enviar</span> : dias !== null && dias <= 0 ? <span className="font-bold text-red-600">Vencido</span> : dias !== null && dias <= 30 ? <span className="font-bold text-amber-700">Vence em {dias} dias</span> : <span className="text-emerald-700">✓ até {new Date(c.validade).toLocaleDateString("pt-BR")}</span>}</td>
                          <td className={`px-3 py-2 ${erro ? "text-red-600" : "text-[#69778c]"}`}>{c?.ultimaConsulta ? `${new Date(c.ultimaConsulta).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${c.ultimaMensagem}` : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          <div className={`${card} space-y-3 p-5`}>
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${passos[0].ok ? "bg-emerald-600 text-white" : "bg-[#eff4ff] text-[#3c63da]"}`}>{passos[0].ok ? "✓" : "1"}</span> CNPJ de cada unidade</h4>
              <span className="text-[11px] text-[#69778c]">{unidadesConfig.filter((u) => cnpjValido(u.fiscal?.cnpj)).length} de {unidadesConfig.length} com CNPJ válido</span>
            </div>
            <p className="text-xs text-[#69778c]">É por este CNPJ que o sistema encontra as notas emitidas contra cada loja. Digite e salve.</p>
            <div className="divide-y divide-[#f0f4fb] rounded-xl border border-[#eef2f8]">
              {unidadesConfig.map((u) => {
                const v = cnpjDe(u);
                const ok = cnpjValido(v);
                return (
                  <div key={u.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <div className="min-w-[140px] flex-1 text-xs"><b className="text-[#152238]">{u.name}</b><span className="block text-[10px] text-[#8ea1be]">{businesses.find((b) => b.id === u.businessId)?.name || ""}</span></div>
                    <input value={v} disabled={!podeGerir(u)} onChange={(e) => setCnpjDraft({ ...cnpjDraft, [u.id]: formatCnpj(e.target.value) })} placeholder="00.000.000/0001-00" className={`${input} w-48 font-mono ${v && !ok ? "border-red-300 bg-red-50" : ""}`} />
                    <span className={`w-20 text-[10px] font-bold ${ok ? "text-emerald-600" : v ? "text-red-600" : "text-[#94a3b8]"}`}>{ok ? "✓ válido" : v ? "inválido" : "faltando"}</span>
                  </div>
                );
              })}
            </div>
            <button onClick={salvarCnpjs} disabled={!unidadesConfig.some(podeGerir) || !cnpjsAlterados.length || saving} className="rounded-xl bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-50">Salvar CNPJs{cnpjsAlterados.length ? ` (${cnpjsAlterados.length})` : ""}</button>
            <p className="text-[10px] text-[#8ea1be]">Razão social, inscrição estadual e demais dados fiscais ficam em Configurações → Cadastro de Franqueados.</p>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${temCertificado ? "bg-emerald-600 text-white" : "bg-[#eff4ff] text-[#3c63da]"}`}>{temCertificado ? "✓" : "2"}</span> Certificado digital A1 de cada unidade <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">gratuito</span></h4>
              <span className="text-[11px] text-[#69778c]">{unidadesConfig.filter((u) => certificados[u.id]).length} de {unidadesConfig.length} com certificado</span>
            </div>
            <p className="text-xs text-[#69778c]">O sistema consulta direto a Receita Federal (serviço oficial <b>Distribuição de DF-e</b>), sem custo. A Receita exige o certificado digital <b>A1</b> da empresa: o arquivo <b>.pfx</b> (ou .p12) e a senha. Quem costuma ter é o contador. Certificado <b>A3</b> (cartão ou token USB) não serve.</p>
            {canConfigure && sefazStatus && !sefazStatus.certificadoGuardadoComSeguranca && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                <b>Falta uma configuração na Vercel para o certificado ficar guardado para sempre:</b> em Vercel → seu projeto → Settings → Environment Variables, crie <code className="rounded bg-white px-1">NFE_CERT_SECRET</code> com um texto aleatório de pelo menos 32 caracteres e publique de novo. Sem ela, o certificado funciona, mas pode precisar ser enviado de novo quando o servidor reiniciar.
              </div>
            )}
            <div className="divide-y divide-[#f0f4fb] rounded-xl border border-[#eef2f8]">
              {unidadesConfig.map((u) => {
                const c = certificados[u.id];
                const vencido = c?.validade && Date.parse(c.validade) < Date.now();
                return (
                  <div key={u.id} className="space-y-2 px-3 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><b className="text-[#152238]">{u.name}</b><span className="block font-mono text-[10px] text-[#8ea1be]">{u.fiscal?.cnpj || "CNPJ não cadastrado"}</span></div>
                      {c ? (
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${vencido ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{vencido ? "Vencido" : "✓ Certificado"} · válido até {c.validade ? new Date(c.validade).toLocaleDateString("pt-BR") : "—"}</span>
                          {podeGerir(u) && <button onClick={() => removerCertificado(u)} className="text-[10px] font-bold text-red-600 hover:underline">Remover</button>}
                        </div>
                      ) : <span className="text-[10px] font-bold text-[#94a3b8]">sem certificado</span>}
                    </div>
                    {c && <p className="text-[10px] text-[#69778c]">Titular: {c.titular}{c.ultimaConsulta ? ` · Última consulta ${new Date(c.ultimaConsulta).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}: ${c.ultimaMensagem}` : " · Ainda não consultado"}</p>}
                    {podeGerir(u) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer rounded-lg border border-[#c4d3f0] bg-[#f8faff] px-3 py-1.5 text-[11px] font-bold text-[#3c63da] hover:bg-[#eff4ff]">
                          {certArquivo[u.id]?.name || (c ? "Trocar arquivo .pfx" : "Escolher arquivo .pfx")}
                          <input type="file" accept=".pfx,.p12" className="hidden" onChange={(e) => setCertArquivo({ ...certArquivo, [u.id]: e.target.files?.[0] || null })} aria-label={`Certificado de ${u.name}`} />
                        </label>
                        <input type="password" value={certSenha[u.id] || ""} onChange={(e) => setCertSenha({ ...certSenha, [u.id]: e.target.value })} placeholder="Senha do certificado" className={`${input} w-44`} autoComplete="new-password" aria-label={`Senha do certificado de ${u.name}`} />
                        <button onClick={() => enviarCertificado(u)} disabled={saving || !certArquivo[u.id]} className="rounded-lg bg-[#3c63da] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2f52c0] disabled:opacity-50">Enviar certificado</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-[#8ea1be]">O certificado e a senha ficam cifrados no servidor, nunca voltam para a tela e não vão para a cópia do Firebase sem a chave da Vercel.</p>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${passos[2].ok ? "bg-emerald-600 text-white" : "bg-[#eff4ff] text-[#3c63da]"}`}>{passos[2].ok ? "✓" : "3"}</span> Primeira consulta à Receita</h4>
            <p className="text-xs text-[#69778c]">Busca agora as notas emitidas contra cada unidade com certificado. Na primeira vez a Receita devolve os últimos 3 meses. Depois, a Receita exige pelo menos 1 hora entre consultas de cada CNPJ; o sistema respeita isso sozinho.</p>
            <button onClick={() => sincronizar(unidadesConfig.filter((u) => certificados[u.id]))} disabled={buscando || !temCertificado} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${buscando ? "animate-spin" : ""}`} /> Consultar a Receita agora</button>
            {temCertificado && (
              <div className="space-y-1.5 text-xs">
                {unidadesConfig.filter((u) => certificados[u.id]?.ultimaConsulta).map((u) => {
                  const c = certificados[u.id];
                  const ruim = /falha|não foi possível|diferente|inesperada/i.test(c.ultimaMensagem);
                  return <div key={u.id} className={`flex items-start gap-2 rounded-lg px-3 py-2 ${ruim ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{ruim ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}<span><b>{u.name}</b>: {c.ultimaMensagem}</span></div>;
                })}
              </div>
            )}
          </div>

          {canConfigure && <details className={`${card} p-5`}>
            <summary className="cursor-pointer text-sm font-extrabold text-[#152238]">Opcional: Focus NFe (pago) — traz o XML completo com os itens</summary>
            <div className="mt-3 space-y-4">
          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#eff4ff] text-[11px] text-[#3c63da]">A</span> Conta na Focus NFe</h4>
            <p className="text-xs text-[#69778c]">A Receita só libera as notas de uma empresa para quem tem o certificado digital dela. A Focus NFe guarda o certificado e baixa as notas para o sistema.</p>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-[#4b5e7a]">
              <li>Crie a conta em <b>focusnfe.com.br</b> (plano que inclua <b>NF-e recebidas / manifestação</b>).</li>
              <li>No painel da Focus, cadastre <b>cada CNPJ</b> listado acima e envie o <b>certificado digital A1</b> (arquivo .pfx) com a senha. Peça ao contador se não tiver.</li>
              <li>Ative a opção de <b>buscar notas recebidas</b> para cada empresa.</li>
              <li>Copie o <b>token de produção</b> no menu da conta e cole no passo B.</li>
            </ol>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${hasNfeToken ? "bg-emerald-600 text-white" : "bg-[#eff4ff] text-[#3c63da]"}`}>{hasNfeToken ? "✓" : "B"}</span> Token da Focus NFe</h4>
            <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
              <label className="text-[11px] font-bold text-[#69778c]">Token
                <input type="password" value={tokenDraft} disabled={!canConfigure} onChange={(e) => setTokenDraft(e.target.value)} placeholder={hasNfeToken ? "Token salvo ✓ — cole outro só para trocar" : "Cole aqui o token"} className={`${input} mt-1 font-mono`} autoComplete="off" />
              </label>
              <label className="text-[11px] font-bold text-[#69778c]">Ambiente
                <select value={ambienteDraft} disabled={!canConfigure} onChange={(e) => setAmbienteDraft(e.target.value as "homologacao" | "producao")} className={`${input} mt-1`}>
                  <option value="producao">Produção (notas reais)</option>
                  <option value="homologacao">Homologação (teste)</option>
                </select>
              </label>
            </div>
            <p className="text-[10px] text-[#8ea1be]">O token fica guardado só no servidor e nunca aparece de volta na tela.</p>
            <button onClick={salvarToken} disabled={!canConfigure || saving || (!tokenDraft.trim() && ambienteDraft === (systemSettings?.nfeApiAmbiente || "producao"))} className="rounded-xl bg-[#3c63da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-50">Salvar token e ambiente</button>
          </div>

          <div className={`${card} space-y-3 p-5`}>
            <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#152238]"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${teste?.resultados?.length && teste.resultados.every((r) => r.ok) ? "bg-emerald-600 text-white" : "bg-[#eff4ff] text-[#3c63da]"}`}>{teste?.resultados?.length && teste.resultados.every((r) => r.ok) ? "✓" : "C"}</span> Testar conexão</h4>
            <p className="text-xs text-[#69778c]">Consulta a Focus NFe com o token salvo para cada CNPJ e mostra o que falta.</p>
            <button onClick={testarConexao} disabled={buscando} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${buscando ? "animate-spin" : ""}`} /> Testar conexão</button>
            {teste && (
              <div className="space-y-1.5 text-xs">
                {!teste.tokenConfigurado && <p className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">Nenhum token salvo. Faça o passo B.</p>}
                {teste.tokenConfigurado && teste.resultados.length === 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 font-semibold text-amber-800">Token salvo, mas nenhuma unidade tem CNPJ. Faça o passo 1.</p>}
                {teste.resultados.map((r) => {
                  const u = unitByCnpj.get(r.cnpj);
                  return (
                    <div key={r.cnpj} className={`flex items-start gap-2 rounded-lg px-3 py-2 ${r.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
                      {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                      <span><b>{u?.name || formatCnpj(r.cnpj)}</b> ({formatCnpj(r.cnpj)}): {r.mensagem}{r.ok ? ` ${r.notas} nota(s) disponíveis.` : ""}</span>
                    </div>
                  );
                })}
                {teste.tokenConfigurado && <p className="text-[10px] text-[#8ea1be]">Ambiente em uso: {teste.ambiente === "producao" ? "Produção" : "Homologação (teste)"}</p>}
              </div>
            )}
          </div>
            </div>
          </details>}

          <div className={`${card} flex items-center gap-2 p-4 text-xs text-[#69778c]`}>
            <Building2 className="h-4 w-4 text-[#3c63da]" /> Depois de configurado, as notas entram sozinhas na aba <b>A validar</b>.
          </div>
        </div>
      )}
    </div>
  );
};
