import React, { Suspense, lazy, useEffect, useState, useCallback, useMemo } from "react";
import { FaixaAlertaVencimentos, calcularAlertas } from "./components/AlertasVencimento";
import { ProtecaoDados } from "./components/ProtecaoDados";
import { BackupScreen, BACKUP_AUTO_KEY, BACKUP_ULTIMO_KEY, baixarArquivoBackup } from "./components/screens/BackupScreen";
import { LimparUnidades } from "./components/LimparUnidades";
import { RestaurarCopia } from "./components/RestaurarCopia";
import { escopoAtual, noEscopo } from "./utils/escopo";
import { saidasPelasBaixas } from "./utils/baixaContas";
import { LIMITE_INATIVIDADE_MS, gravarUltimaAtividade, lerUltimaAtividade, sessaoGuardadaValida } from "./utils/sessaoLimite";
import { definirGruposDoPlano } from "./utils/calculations";
import { DateFilterProvider } from "./components/DateFilterContext";
import { AvisoIndicadores, AvisoPeriodo } from "./components/AvisoPeriodo";
import { ClonarLoja } from "./components/comum/ClonarLoja";
import { AvisoPrimeirosPassos, PrimeirosPassosScreen } from "./components/screens/PrimeirosPassosScreen";
import { ComparacaoSegmento } from "./components/comum/ComparacaoSegmento";
import { IndicadoresSegmentoCard } from "./components/comum/IndicadoresSegmentoCard";
import { contasAbertasComoDespesa, lancamentosParaIndicadores, lancamentosSemUnidade } from "./utils/lancamentosVisao";
import {
  ScreenType,
  User,
  UserSession,
  FranchiseUnit,
  Business,
  DreParams,
  PaymentMethod,
  BusinessRule,
  VTConfig,
  ManualEntry,
  SystemSettings,
  ConfigItem,
  AuditLog,
  CloudState,
  UserAccount,
  Employee,
  BillItem,
  RegisteredSupplier,
  HomologatedProduct,
  IntercompanyRule,
  RoyaltyHistoryEntry,
  NotaFiscal,
  RestauranteParams,
} from "./types";
import {
  fetchHealth,
  fetchServerState,
  subscribeToEvents,
  updateSingleConfig,
  updateBulkConfig,
  fetchAuditLogs,
  saveDreParams,
  savePaymentRules,
  saveVtConfig,
  saveRoyalties,
  saveFranchises,
  saveBusinesses,
  saveSuppliers,
  saveProducts,
  createManualEntry,
  createManualEntriesBulk,
  deleteManualEntry,
  saveSystemSettings,
  saveIntercompanyRules,
  resetDatabase,
  clearOperationalData,
  excluirUnidadesOuMarca,
  syncStateSection,
  logoutAPI,
  setAuthToken,
  acceptServerState,
  reportarErroTela,
  avisarErroSistema,
  codigoErroLocal,
  acaoContaReceberAPI,
  MSG_GUARDADO,
} from "./api";
import { AvisoFilaSalvar } from "./components/AvisoFilaSalvar";
import { ErroNaTela } from "./components/ErroNaTela";
import { AgenteIA } from "./components/AgenteIA";
import { MarcasOrfas } from "./components/MarcasOrfas";
import { apagarConversasGuardadas } from "./utils/conversaGuardada";
import { nivelDoUsuario, paginaLiberada, paginasDoUsuario, papeisDoUsuario } from "./utils/perfisCustom";
import { ModoAcesso } from "./components/ModoAcesso";
import { isFirebaseMirrorAvailable } from "./firebaseState";
import { Header } from "./components/Header";
import { Sidebar } from "./components/Sidebar";
import { LoginModal } from "./components/LoginModal";
import { HomeScreen } from "./components/screens/HomeScreen";
import { ScreenErrorBoundary } from "./components/ScreenErrorBoundary";
import { ModulosProvider } from "./modules/lib/estado";
import { DialogoHost } from "./modules/lib/dialogo";
import type { PagamentoSubTab } from "./components/screens/PagamentosDespesasScreen";
import { Cloud, Loader2 } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";

// Telas carregadas só quando abertas (o sistema abre bem mais rápido).
const LogErrosScreen = lazy(() => import("./components/screens/LogErrosScreen").then((m) => ({ default: m.LogErrosScreen })));
const AprovacoesScreen = lazy(() => import("./components/screens/PagamentosPessoasScreen").then((m) => ({ default: m.AprovacoesScreen })));
const FreelancersScreen = lazy(() => import("./components/screens/PagamentosPessoasScreen").then((m) => ({ default: m.FreelancersScreen })));
const ReembolsosScreen = lazy(() => import("./components/screens/PagamentosPessoasScreen").then((m) => ({ default: m.ReembolsosScreen })));
const VendasDiaScreen = lazy(() => import("./components/screens/VendasDiaScreen").then((m) => ({ default: m.VendasDiaScreen })));
const RelatoriosScreen = lazy(() => import("./components/screens/RelatoriosScreen").then((m) => ({ default: m.RelatoriosScreen })));
const ContasReceberScreen = lazy(() => import("./components/screens/ContasReceberScreen").then((m) => ({ default: m.ContasReceberScreen })));
const RHView = lazy(() => import("./modules/rh/RHView"));
const PDVView = lazy(() => import("./modules/pdv/PDVView"));
const SegmentacaoView = lazy(() => import("./modules/segmentacao/SegmentacaoView"));
const HistoricoScreen = lazy(() => import("./components/screens/HistoricoScreen").then((m) => ({ default: m.HistoricoScreen })));
const NotificacoesScreen = lazy(() => import("./components/screens/NotificacoesScreen").then((m) => ({ default: m.NotificacoesScreen })));
const AnaliseIAScreen = lazy(() => import("./components/screens/AnaliseIAScreen").then((m) => ({ default: m.AnaliseIAScreen })));
const IAConfigScreen = lazy(() => import("./components/screens/IAConfigScreen").then((m) => ({ default: m.IAConfigScreen })));
const ConfiguracaoScreen = lazy(() => import("./components/screens/ConfiguracaoScreen").then((m) => ({ default: m.ConfiguracaoScreen })));
const NetworkScreen = lazy(() => import("./components/screens/NetworkScreen").then((m) => ({ default: m.NetworkScreen })));
const DashboardScreen = lazy(() => import("./components/screens/DashboardScreen").then((m) => ({ default: m.DashboardScreen })));
const NotasFiscaisScreen = lazy(() => import("./components/screens/NotasFiscaisScreen").then((m) => ({ default: m.NotasFiscaisScreen })));
const DreScreen = lazy(() => import("./components/screens/DreScreen").then((m) => ({ default: m.DreScreen })));
const DreParamsScreen = lazy(() => import("./components/screens/DreParamsScreen").then((m) => ({ default: m.DreParamsScreen })));
const FeesScreen = lazy(() => import("./components/screens/FeesScreen").then((m) => ({ default: m.FeesScreen })));
const LancamentosScreen = lazy(() => import("./components/screens/LancamentosScreen").then((m) => ({ default: m.LancamentosScreen })));
const ConciliationScreen = lazy(() => import("./components/screens/ConciliationScreen").then((m) => ({ default: m.ConciliationScreen })));
const VtScreen = lazy(() => import("./components/screens/VtScreen").then((m) => ({ default: m.VtScreen })));
const RpScreen = lazy(() => import("./components/screens/RpScreen").then((m) => ({ default: m.RpScreen })));
const PermissoesScreen = lazy(() => import("./components/screens/PermissoesScreen").then((m) => ({ default: m.PermissoesScreen })));
const TenantsScreen = lazy(() => import("./components/screens/TenantsScreen").then((m) => ({ default: m.TenantsScreen })));
const EmployeesScreen = lazy(() => import("./components/screens/EmployeesScreen").then((m) => ({ default: m.EmployeesScreen })));
const UsersScreen = lazy(() => import("./components/screens/UsersScreen").then((m) => ({ default: m.UsersScreen })));
const SettingsScreen = lazy(() => import("./components/screens/SettingsScreen").then((m) => ({ default: m.SettingsScreen })));
const ProdutosHomologadosScreen = lazy(() => import("./components/screens/ProdutosHomologadosScreen").then((m) => ({ default: m.ProdutosHomologadosScreen })));
const PagamentosDespesasScreen = lazy(() => import("./components/screens/PagamentosDespesasScreen").then((m) => ({ default: m.PagamentosDespesasScreen })));
const InstrucoesScreen = lazy(() => import("./components/screens/InstrucoesScreen").then((m) => ({ default: m.InstrucoesScreen })));
const FluxoCaixaScreen = lazy(() => import("./components/screens/FluxoCaixaScreen").then((m) => ({ default: m.FluxoCaixaScreen })));
const PlanoContasScreen = lazy(() => import("./components/screens/PlanoContasScreen").then((m) => ({ default: m.PlanoContasScreen })));
const PontosAtencaoScreen = lazy(() => import("./components/screens/PontosAtencaoScreen").then((m) => ({ default: m.PontosAtencaoScreen })));
const AtasReuniaoScreen = lazy(() => import("./components/screens/AtasReuniaoScreen").then((m) => ({ default: m.AtasReuniaoScreen })));
const ChamadosScreen = lazy(() => import("./components/screens/ChamadosScreen").then((m) => ({ default: m.ChamadosScreen })));
const BaseConhecimentoScreen = lazy(() => import("./components/screens/BaseConhecimentoScreen").then((m) => ({ default: m.BaseConhecimentoScreen })));
const TelegramConfigScreen = lazy(() => import("./components/screens/TelegramConfigScreen").then((m) => ({ default: m.TelegramConfigScreen })));
const RelatoriosAgendadosScreen = lazy(() => import("./components/screens/RelatoriosAgendadosScreen").then((m) => ({ default: m.RelatoriosAgendadosScreen })));
const ApiWebhooksScreen = lazy(() => import("./components/screens/ApiWebhooksScreen").then((m) => ({ default: m.ApiWebhooksScreen })));
const Seguranca2FAScreen = lazy(() => import("./components/screens/Seguranca2FAScreen").then((m) => ({ default: m.Seguranca2FAScreen })));
const ImportacaoMassaScreen = lazy(() => import("./components/screens/ImportacaoMassaScreen").then((m) => ({ default: m.ImportacaoMassaScreen })));
const CnabScreen = lazy(() => import("./components/screens/CnabScreen").then((m) => ({ default: m.CnabScreen })));

const EMPTY_MATRIZ_FUNDS: Record<string, number> = {};

export const App: React.FC = () => {
  // Navigation & Routing
  const [currentScreen, setCurrentScreen] = useState<ScreenType>(() => {
    const path = window.location.pathname;
    const hash = window.location.hash.replace("#", "");
    // Link de notificação: /?tela=rp abre direto a tela (o acesso continua conferido pelo perfil).
    const telaLink = new URLSearchParams(window.location.search).get("tela");
    if (telaLink && /^[a-z_]{2,40}$/.test(telaLink)) return telaLink as ScreenType;
    if (path === "/configuracao" || hash === "configuracao") return "configuracao";
    if (path === "/instrucoes" || hash === "instrucoes") return "instrucoes";
    if (
      hash &&
      [
        "home",
        "configuracao",
        "network",
        "map",
        "dashboard",
        "dre",
        "dreparams",
        "fees",
        "pagamentos_despesas",
        "relatorio_despesas",
        "lancamentos",
        "conciliation",
        "vt",
        "rp",
        "permissoes",
        "tenants",
        "employees",
        "users",
        "settings",
        "produtos",
        "instrucoes",
      ].includes(hash)
    ) {
      return hash as ScreenType;
    }
    return "home";
  });
  const currentScreenRef = React.useRef<string>("");
  currentScreenRef.current = currentScreen;

  // User & Tenant State
  const [currentBusinessId, setCurrentBusinessId] = useState<string>(() => {
    try {
      return localStorage.getItem("gestao_current_business_id") || "all";
    } catch {
      return "all";
    }
  });
  const [currentTenantId, setCurrentTenantId] = useState<string>(() => {
    try {
      return localStorage.getItem("gestao_current_tenant_id") || "dono";
    } catch {
      return "dono";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("gestao_current_business_id", currentBusinessId);
    } catch {}
  }, [currentBusinessId]);

  useEffect(() => {
    try {
      localStorage.setItem("gestao_current_tenant_id", currentTenantId);
    } catch {}
  }, [currentTenantId]);

  const [userSession, setUserSession] = useState<UserSession | null>(() => {
    try {
      const stored = sessionStorage.getItem("gestao_user_session") || localStorage.getItem("gestao_user_session");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (sessaoGuardadaValida(parsed, lerUltimaAtividade())) {
          return parsed;
        }
      }
    } catch {}
    return null;
  });
  const isGeneralAdmin = userSession?.profile === "dono";

  useEffect(() => {
    const exclusiveScreens: ScreenType[] = [
      "configuracao",
      "settings",
      "seguranca_2fa",
      "backup",
      "perfis_paginas",
    ];
    if (userSession && !isGeneralAdmin && exclusiveScreens.includes(currentScreen)) {
      setCurrentScreen("home");
    }
  }, [currentScreen, isGeneralAdmin, userSession]);

  const [isLoginOpen, setIsLoginOpen] = useState(() => {
    try {
      const stored = sessionStorage.getItem("gestao_user_session") || localStorage.getItem("gestao_user_session");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (sessaoGuardadaValida(parsed, lerUltimaAtividade())) {
          return false;
        }
      }
    } catch {}
    return true;
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem("franquias-theme") === "dark");
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);
  const [isCloudConnected, setIsCloudConnected] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>("");

  // Server State & Audit Logs
  const [serverState, setServerState] = useState<CloudState | null>(() => {
    try {
      const cached = localStorage.getItem("gestaofranquias_cloud_state");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed.businesses) && parsed.businesses.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return null;
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // O endereço fica sempre limpo: a tela aberta não aparece na barra do navegador.
  useEffect(() => {
    if (window.location.pathname !== "/" || window.location.hash || window.location.search) {
      window.history.replaceState(null, "", "/");
    }
  }, [currentScreen]);

  // Saída automática após 30 minutos sem uso; é preciso entrar de novo.
  useEffect(() => {
    if (!userSession) return;
    const IDLE_LIMIT_MS = LIMITE_INATIVIDADE_MS;
    let lastActivity = Date.now();
    // Guarda no aparelho: quem fecha a aba e volta depois de 30 minutos precisa entrar de novo.
    gravarUltimaAtividade(lastActivity);
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("franquias-atividade") : null;
    if (channel) channel.onmessage = () => { lastActivity = Date.now(); };
    let lastBroadcast = 0;
    const markActivity = () => {
      lastActivity = Date.now();
      if (lastActivity - lastBroadcast >= 5000) {
        channel?.postMessage("atividade");
        gravarUltimaAtividade(lastActivity);
        lastBroadcast = lastActivity;
      }
    };
    const events = ["mousedown", "keydown", "touchstart", "scroll", "mousemove"] as const;
    events.forEach((name) => window.addEventListener(name, markActivity, { passive: true, capture: true }));
    const check = window.setInterval(() => {
      if (Date.now() - lastActivity >= IDLE_LIMIT_MS) {
        void logoutAPI().catch(() => undefined);
        setUserSession(null);
        setIsLoginOpen(true);
        toast("Sessão encerrada por inatividade. Entre novamente.");
      }
    }, 15000);
    return () => {
      channel?.close();
      window.clearInterval(check);
      events.forEach((name) => window.removeEventListener(name, markActivity, { capture: true } as EventListenerOptions));
    };
  }, [userSession]);

  useEffect(() => {
    document.documentElement.classList.toggle("theme-dark", isDarkMode);
    localStorage.setItem("franquias-theme", isDarkMode ? "dark" : "light" );
  }, [isDarkMode]);

  useEffect(() => {
    if (!userSession) return;
    const expiresAt = userSession.expiresAt || Date.now() + 8 * 60 * 60 * 1000;
    const timer = window.setTimeout(() => { void logoutAPI().catch(() => undefined); setUserSession(null); setIsLoginOpen(true); }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [userSession]);

  // Load state and audit logs from cloud backend
  const loadState = useCallback(async () => {
    try {
      const [state, health] = await Promise.all([fetchServerState(), fetchHealth()]);
      // Uma leitura mais antiga do que a tela já mostra (ex.: outra instância do servidor) não pode
      // fazer dados recém-salvos sumirem e voltarem.
      setServerState((prev) => {
        const prevTs = prev?.lastUpdated ? Date.parse(prev.lastUpdated) || 0 : 0;
        const nextTs = state?.lastUpdated ? Date.parse(state.lastUpdated) || 0 : 0;
        const newClear = Boolean(state.operationalClearedAt && state.operationalClearedAt !== prev?.operationalClearedAt);
        return prev && prevTs > nextTs && !newClear ? prev : state;
      });
      setLoadError("");
      setLastSyncTime(new Date(state.lastUpdated || Date.now()).toLocaleTimeString("pt-BR"));
      setIsCloudConnected(health?.storage === "durable" || isFirebaseMirrorAvailable());

      const logsRes = await fetchAuditLogs();
      if (logsRes.auditLogs) {
        setAuditLogs(logsRes.auditLogs);
      }
    } catch (err: any) {
      console.error("Failed to load initial server state:", err);
      setIsCloudConnected(false);
      const isAuthError = err?.message?.includes("Sessão expirada") || err?.message?.includes("401");
      if (isAuthError) {
        setUserSession(null);
        setIsLoginOpen(true);
      } else {
        setLoadError("Não foi possível carregar os dados desta conta. Verifique a conexão.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userSession) {
      setServerState(null);
      setLoadError("");
      setIsLoading(false);
      setAuditLogs([]);
      return;
    }

    setLoadError("");
    setAuditLogs([]);
    setIsLoading(!serverState);
    void loadState();

    // Subscribe only while the current authenticated account is active.
    const unsubscribe = subscribeToEvents((newState: CloudState) => {
      setServerState((prevState) => {
        if (!prevState) return newState;
        const previousUpdatedAt = new Date(prevState.lastUpdated || 0).getTime();
        const incomingUpdatedAt = new Date(newState.lastUpdated || 0).getTime();
        if (Number.isFinite(previousUpdatedAt) && Number.isFinite(incomingUpdatedAt) && incomingUpdatedAt < previousUpdatedAt) {
          return prevState;
        }
        // Mesmo timestamp = evento de keepalive do servidor; não re-renderizar
        // (impede o Analítico de recriar gráficos a cada segundo)
        if (previousUpdatedAt === incomingUpdatedAt && previousUpdatedAt > 0) {
          return prevState;
        }
        const safeBusinesses = (newState.businesses && newState.businesses.length > 0)
          ? newState.businesses
          : (prevState.businesses || []);
        const safeFranchises = (newState.franchises && newState.franchises.length > 0)
          ? newState.franchises
          : (prevState.franchises || []);

        return {
          ...newState,
          businesses: safeBusinesses,
          franchises: safeFranchises,
        };
      });
      setLastSyncTime(new Date(newState.lastUpdated || Date.now()).toLocaleTimeString("pt-BR"));
      setIsCloudConnected(isFirebaseMirrorAvailable());

      // refresh logs on state update
      fetchAuditLogs().then((res) => {
        if (res.auditLogs) setAuditLogs(res.auditLogs);
      }).catch(console.error);
    }, (durable) => setIsCloudConnected(durable || isFirebaseMirrorAvailable()));

    return () => {
      unsubscribe();
    };
  }, [loadState, userSession]);

  // Action Handlers
  const handleUpdateConfig = async (key: string, value: any) => {
    if (!isGeneralAdmin) throw new Error("Somente o Administrador Geral pode alterar as configurações do sistema.");
    setIsSavingConfig(true);
    try {
      const res = await updateSingleConfig(key, value, userSession?.name || "Administrador");
      if (res.state) setServerState(res.state);
      // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
      void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleBulkUpdateConfig = async (updates: Array<{ key: string; value: any }>) => {
    if (!isGeneralAdmin) throw new Error("Somente o Administrador Geral pode alterar os padrões do sistema.");
    setIsSavingConfig(true);
    try {
      const res = await updateBulkConfig(updates, userSession?.name || "Administrador");
      if (res.state) setServerState(res.state);
      // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
      void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveDreParams = async (tenantId: string, params: DreParams) => {
    const currentDreParams = serverState?.dreParams || {};
    const updatedState = await saveDreParams(
      tenantId,
      params,
      userSession?.name || "Admin",
      userSession?.login,
      currentDreParams,
      userSession ? { profile: userSession.profile, tenant: userSession.tenant, login: userSession.login } : undefined,
    );
    setServerState(updatedState);
  };

  const handleSavePaymentRules = async (methods: PaymentMethod[], rules: BusinessRule) => {
    const updatedState = await savePaymentRules(methods, rules, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleSaveVtConfig = async (tenantId: string, config: VTConfig) => {
    const updatedState = await saveVtConfig(tenantId, config, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleSaveRoyalties = async (rates: Record<string, number>) => {
    const updatedState = await saveRoyalties(rates, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleSaveMatrizFunds = async (funds: Record<string, number>) => {
    const updatedState = await syncStateSection("matrizFunds", funds, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleSaveRoyaltyHistory = async (history: RoyaltyHistoryEntry[]) => {
    const updatedState = await syncStateSection("royaltyHistory", history, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleSaveFranchises = async (newFranchises: FranchiseUnit[]) => {
    setIsSavingConfig(true);
    setServerState((prev) => (prev ? { ...prev, franchises: newFranchises } : prev));
    try {
      const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
      const updatedState = await syncStateSection("franchises", newFranchises, userSession?.name || "Admin", actor);
      // Vale o que o servidor confirmou (antes a tela mostrava como salvo mesmo quando o servidor recusava).
      setServerState((prev) => ({
        ...updatedState,
        businesses: (updatedState.businesses && updatedState.businesses.length > 0) ? updatedState.businesses : (prev?.businesses || []),
        franchises: updatedState.franchises || newFranchises,
      }));
      const faltaram = newFranchises.filter((f) => !(updatedState.franchises || []).some((x) => x.id === f.id));
      if (faltaram.length) throw new Error(`Não foi salvo: ${faltaram.map((f) => f.name).join(", ")}. Recarregue a página (F5) e cadastre de novo.`);
      // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
      void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
    } catch (e) {
      console.error("Erro ao salvar franquias:", e);
      throw e;
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveBusinesses = async (newBusinesses: Business[]) => {
    setIsSavingConfig(true);
    setServerState((prev) => (prev ? { ...prev, businesses: newBusinesses } : prev));
    try {
      const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
      const updatedState = await syncStateSection("businesses", newBusinesses, userSession?.name || "Admin", actor);
      // Vale o que o servidor confirmou (antes a tela mostrava como salvo mesmo quando o servidor recusava).
      setServerState((prev) => ({
        ...updatedState,
        businesses: updatedState.businesses || newBusinesses,
        franchises: (updatedState.franchises && updatedState.franchises.length > 0) ? updatedState.franchises : (prev?.franchises || []),
      }));
      const faltaram = newBusinesses.filter((b) => !(updatedState.businesses || []).some((x) => x.id === b.id));
      if (faltaram.length) throw new Error(`Não foi salvo: ${faltaram.map((b) => b.name).join(", ")}. Recarregue a página (F5) e cadastre de novo.`);
      // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
      void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
    } catch (e) {
      console.error("Erro ao salvar marcas:", e);
      throw e;
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveSuppliers = async (newSuppliers: RegisteredSupplier[]) => {
    setIsSavingConfig(true);
    try {
      const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
      const updatedState = await saveSuppliers(newSuppliers, userSession?.name || "Admin", actor);
      setServerState((prev) => ({
        ...updatedState,
        suppliers: updatedState.suppliers || newSuppliers,
        businesses: updatedState.businesses?.length ? updatedState.businesses : (prev?.businesses || []),
        franchises: updatedState.franchises?.length ? updatedState.franchises : (prev?.franchises || []),
      }));
      // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
      void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveProducts = async (newProducts: HomologatedProduct[]) => {
    setIsSavingConfig(true);
    setServerState((prev) => (prev ? { ...prev, products: newProducts } : prev));
    try {
      const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
      const updatedState = await saveProducts(newProducts, userSession?.name || "Admin", actor);
      setServerState((prev) => ({
        ...updatedState,
        products: newProducts,
      }));
      // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
      void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
    } catch (e) {
      console.error("Erro ao salvar produtos homologados:", e);
      throw e;
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleCreateManualEntry = async (entry: Partial<ManualEntry>) => {
    // Optimistic update: mostra o novo lançamento imediatamente em todos os screens
    const tempId = entry.id || `tmp_${Date.now()}`;
    const optimisticEntry = { ...entry, id: tempId } as ManualEntry;
    setServerState((prev) => prev ? { ...prev, manualEntries: [optimisticEntry, ...(prev.manualEntries || [])] } : prev);
    const updatedState = await createManualEntry({ ...entry, id: tempId }, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleDeleteManualEntry = async (id: string) => {
    setServerState((prev) => (prev ? { ...prev, manualEntries: (prev.manualEntries || []).filter((e) => e.id !== id) } : prev));
    const updatedState = await deleteManualEntry(id, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleUpdateManualEntry = async (id: string, patch: Partial<ManualEntry>) => {
    setServerState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        manualEntries: (prev.manualEntries || []).map((entry) => entry.id === id ? { ...entry, ...patch } : entry),
      };
    });
    const currentEntries = serverState?.manualEntries || [];
    const updatedEntries = currentEntries.map((entry) => entry.id === id ? { ...entry, ...patch } : entry);
    const updatedState = await syncStateSection("manualEntries", updatedEntries, userSession?.name || "Admin", userSession || undefined);
    setServerState(updatedState);
  };

  // Passa lançamentos gravados sem loja para a loja escolhida (só muda o campo da loja).
  const handleMoverLancamentos = async (ids: string[], unidadeId: string) => {
    const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
    const marcados = new Set(ids);
    const atualizados = (serverState?.manualEntries || []).map((e) => (marcados.has(e.id) ? { ...e, tenant: unidadeId } : e));
    try {
      const updatedState = await syncStateSection("manualEntries", atualizados, userSession?.name || "Admin", actor);
      setServerState(updatedState);
      toast.success(`${ids.length} lançamento(s) passados para a loja.`);
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível salvar. Nada foi alterado.");
    }
  };

  // Backup semanal automático neste computador (se ligado na página Backup): ao entrar, baixa o arquivo 1x por semana.
  useEffect(() => {
    if (!serverState?.lastUpdated || !["dono", "equipe"].includes(String(userSession?.profile || ""))) return;
    try {
      if (localStorage.getItem(BACKUP_AUTO_KEY) !== "1") return;
      const ultimo = Date.parse(localStorage.getItem(BACKUP_ULTIMO_KEY) || "") || 0;
      if (Date.now() - ultimo < 7 * 86400000) return;
      baixarArquivoBackup(serverState);
      toast.success("Backup semanal baixado neste computador.");
    } catch {}
  }, [serverState?.lastUpdated, userSession?.profile]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveBills = async (newBills: BillItem[]) => {
    const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
    // Pagamento → indicadores: baixa à mão gera a saída (lançamento ligado à conta); baixa desfeita a remove.
    const { criar, remover } = saidasPelasBaixas(serverState?.bills || [], newBills, serverState?.manualEntries || []);
    let updatedState: CloudState;
    try {
      updatedState = await syncStateSection("bills", newBills, userSession?.name || "Admin", actor);
    } catch (error: any) {
      // Conta guardada no aparelho para salvar depois: a saída nos indicadores vai junto (também guardada), nada se perde.
      if (String(error?.message || "") === MSG_GUARDADO && (criar.length || remover.length)) {
        const atuais = serverState?.manualEntries || [];
        const proximos = [...criar.filter((c) => !atuais.some((e) => e.id === c.id && !remover.includes(e.id))), ...atuais.filter((e) => !remover.includes(e.id))];
        await syncStateSection("manualEntries", proximos, userSession?.name || "Admin", actor).catch(() => undefined);
      }
      throw error;
    }
    if (criar.length || remover.length) {
      try {
        const atuais = updatedState.manualEntries || [];
        const proximos = [
          // Saída atualizada (conta paga editada) troca a antiga com o mesmo id; nunca duplica.
          ...criar.filter((c) => !atuais.some((e) => e.id === c.id && !remover.includes(e.id))),
          ...atuais.filter((e) => !remover.includes(e.id)),
        ];
        updatedState = await syncStateSection("manualEntries", proximos, userSession?.name || "Admin", actor);
      } catch (error: any) {
        toast.error(`A conta foi salva, mas a saída não entrou nos indicadores: ${error?.message || "erro"}`);
      }
    }
    setServerState(updatedState);
  };

  const handleSaveSettings = async (settings: SystemSettings) => {
    if (!isGeneralAdmin) throw new Error("Somente o Administrador Geral pode alterar o nome e as preferências da ferramenta.");
    const updatedState = await saveSystemSettings({ ...settings, autoSync: true, syncInterval: settings.syncInterval || 30 }, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  const handleSaveNotas = async (notas: NotaFiscal[]) => {
    const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
    const updatedState = await syncStateSection("notasFiscais", notas, userSession?.name || "Admin", actor);
    setServerState(updatedState);
  };

  const handleSaveRestauranteParams = async (tenantId: string, params: RestauranteParams) => {
    const current = serverState?.restauranteParams || {};
    const updated = { ...current, [tenantId]: params };
    const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
    const updatedState = await syncStateSection("restauranteParams", updated, userSession?.name || "Admin", actor);
    setServerState(updatedState);
  };

  const handleSaveIntercompanyRules = async (rules: IntercompanyRule[]) => {
    const updatedState = await saveIntercompanyRules(rules, userSession?.name || "Admin");
    setServerState(updatedState);
  };

  // Perfil personalizado: só as páginas liberadas aparecem; quem tenta abrir outra volta ao Início.
  const meuRegistroUsuario = (serverState?.users || []).find((u) => u.login === userSession?.login);
  const paginasCustom = paginasDoUsuario(meuRegistroUsuario, serverState?.permissions as any);
  const paginasChave = JSON.stringify(paginasCustom);
  // Nível nesta tela (Ver / Editar / Total) do perfil personalizado; sem perfil = null (vale a regra de sempre).
  const nivelTela = nivelDoUsuario(meuRegistroUsuario, serverState?.permissions as any, currentScreen);
  useEffect(() => { if (!paginaLiberada(paginasCustom, currentScreen)) setCurrentScreen("home"); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginasChave, currentScreen]);
  const handleSavePermissions = async (perms: Record<string, any>) => {
    const updatedState = await syncStateSection("permissions", perms, userSession?.name || "Administrador", userSession || undefined);
    setServerState(updatedState);
  };

  const handleSaveUsers = async (users: UserAccount[], credential?: { userId: string; password: string }) => {
    const updatedState = await syncStateSection("users", users, userSession?.name || "Administrador", userSession || undefined, credential);
    setServerState(updatedState);
  };

  const handleSaveEmployees = async (employees: Employee[], credential?: { userId: string; password: string }) => {
    const currentUsers = serverState?.users || [];
    const generatedUsers = employees
      .filter((employee) => employee.login?.trim())
      .map((employee) => {
        const existing = currentUsers.find((user) => user.employeeId === employee.id || user.login.toLowerCase() === employee.login!.trim().toLowerCase());
        return {
          id: existing?.id || `user-${employee.id}`,
          nome: employee.nome,
          email: employee.email,
          login: employee.login!.trim(),
          perfil: employee.accessProfile || existing?.perfil || "operador",
          unidade: employee.unidade,
          status: employee.active === false ? "inativo" : "ativo",
          employeeId: employee.id,
        } as UserAccount;
      });
    const generatedIds = new Set(generatedUsers.map((user) => user.id));
    const preservedUsers = currentUsers.filter((user) => !user.employeeId || !employees.some((employee) => employee.id === user.employeeId));
    const updatedState = await syncStateSection("employees", employees, userSession?.name || "Administrador", userSession || undefined);
    const nextUsers = [...preservedUsers.filter((user) => !generatedIds.has(user.id)), ...generatedUsers];
    // Só grava os acessos quando algo mudou neles (evita uma segunda espera a cada cadastro).
    const usersChanged = Boolean(credential) || JSON.stringify(nextUsers) !== JSON.stringify(currentUsers);
    if (!usersChanged) { setServerState(updatedState); return; }
    const stateWithUsers = await syncStateSection("users", nextUsers, userSession?.name || "Administrador", userSession || undefined, credential);
    setServerState({ ...updatedState, ...stateWithUsers });
  };

  const handleResetDatabase = async () => {
    if (!isGeneralAdmin) throw new Error("Somente o Administrador Geral pode restaurar ou redefinir o banco de dados.");
    const updatedState = await resetDatabase();
    setServerState(updatedState);
    // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
    void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
  };

  const handleClearOperationalData = async () => {
    const updatedState = await clearOperationalData();
    setServerState(updatedState);
    // O histórico de auditoria atualiza em segundo plano; a janela não precisa esperar por ele.
    void fetchAuditLogs().then((logsRes) => { if (logsRes.auditLogs) setAuditLogs(logsRes.auditLogs); });
  };

  // A unidade que estava no filtro foi excluída: o filtro volta para a rede toda.
  useEffect(() => {
    const lista = serverState?.franchises;
    if (!lista || !userSession || !["dono", "equipe", "admin"].includes(userSession.profile)) return;
    if (currentTenantId && currentTenantId !== "dono" && !currentTenantId.startsWith("biz") && !lista.some((f) => f.id === currentTenantId)) setCurrentTenantId("dono");
    if (currentBusinessId && currentBusinessId !== "all" && !(serverState?.businesses || []).some((b) => b.id === currentBusinessId)) setCurrentBusinessId("all");
  }, [serverState?.franchises, serverState?.businesses, currentTenantId, currentBusinessId, userSession]);

  // Versão nova publicada na Vercel: oferece recarregar (sem perder nada; os dados ficam no servidor).
  const [versaoNova, setVersaoNova] = useState("");
  useEffect(() => {
    const ouvir = (e: Event) => setVersaoNova(String((e as CustomEvent).detail || ""));
    window.addEventListener("versao-nova", ouvir);
    return () => window.removeEventListener("versao-nova", ouvir);
  }, []);

  // Lançamentos como os indicadores enxergam (sem alterar nada gravado): marca com uma única unidade conta
  // para ela, e contas a pagar em aberto entram como despesa (a pessoa pode desligar).
  const [contasNosIndicadores, setContasNosIndicadores] = useState<boolean>(() => { try { return localStorage.getItem("contas_abertas_indicadores") !== "0"; } catch { return true; } });
  const alternarContasNosIndicadores = (v: boolean) => { setContasNosIndicadores(v); try { localStorage.setItem("contas_abertas_indicadores", v ? "1" : "0"); } catch {} };
  const franquiasLista = serverState?.franchises || [];
  const lancamentosIndicadores = useMemo(() => lancamentosParaIndicadores(serverState?.manualEntries || [], serverState?.bills || [], franquiasLista, contasNosIndicadores, serverState?.intercompanyRules || []), [serverState?.manualEntries, serverState?.bills, franquiasLista, contasNosIndicadores, serverState?.intercompanyRules]);
  const lancamentosNormalizados = useMemo(() => lancamentosParaIndicadores(serverState?.manualEntries || [], [], franquiasLista, false, serverState?.intercompanyRules || []), [serverState?.manualEntries, franquiasLista, serverState?.intercompanyRules]);
  const contasAbertasLista = useMemo(() => contasAbertasComoDespesa(serverState?.bills || [], franquiasLista), [serverState?.bills, franquiasLista]);
  const qtdSemUnidade = useMemo(() => lancamentosSemUnidade(serverState?.manualEntries || [], franquiasLista, serverState?.businesses || []).length, [serverState?.manualEntries, franquiasLista, serverState?.businesses]);

  // Clique numa notificação com o sistema aberto: o service worker pede para abrir a tela.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const ouvir = (ev: MessageEvent) => { const t = ev.data?.tela; if (ev.data?.tipo === "abrir-tela" && typeof t === "string" && /^[a-z_]{2,40}$/.test(t)) setCurrentScreen(t as ScreenType); };
    navigator.serviceWorker.addEventListener("message", ouvir);
    return () => navigator.serviceWorker.removeEventListener("message", ouvir);
  }, []);

  // Erros do navegador vão para o Log de Erros (com a tela em que aconteceram).
  useEffect(() => {
    if (!userSession) return;
    // Também mostra a mensagem com código para o cliente tirar print.
    const mostrar = (mensagem: string, detalhe: string) => {
      if (/ResizeObserver loop|Script error\.?$/i.test(mensagem)) return;
      const codigo = codigoErroLocal();
      reportarErroTela(mensagem, detalhe, currentScreenRef.current, codigo);
      avisarErroSistema({ codigo, mensagem, tela: currentScreenRef.current });
    };
    const onErro = (ev: ErrorEvent) => mostrar(ev.message || "Erro na tela", `${ev.filename || ""}:${ev.lineno || ""} ${ev.error?.stack || ""}`);
    const onPromessa = (ev: PromiseRejectionEvent) => { const r: any = ev.reason; if (r?.message === "cancelado") return; mostrar(String(r?.message || r || "Erro na tela"), String(r?.stack || "")); };
    window.addEventListener("error", onErro);
    window.addEventListener("unhandledrejection", onPromessa);
    return () => { window.removeEventListener("error", onErro); window.removeEventListener("unhandledrejection", onPromessa); };
  }, [userSession]);

  // Grupos escolhidos no Plano de Contas valem para o DRE e o Analítico (aplicado antes de desenhar a tela).
  definirGruposDoPlano((serverState as any)?.planoContas);

  /** Unidades do filtro do menu lateral (vazio = rede toda): os quadros de apagar/restaurar já vêm com elas marcadas. */
  const unidadesDoFiltro = useMemo(() => {
    const lista = serverState?.franchises || [];
    if (lista.some((f) => f.id === currentTenantId)) return [currentTenantId];
    if (currentBusinessId && currentBusinessId !== "all") return lista.filter((f) => f.businessId === currentBusinessId).map((f) => f.id);
    return [] as string[];
  }, [serverState?.franchises, currentTenantId, currentBusinessId]);
  const rotuloDoFiltro = useMemo(() => {
    const unidade = (serverState?.franchises || []).find((f) => f.id === currentTenantId);
    if (unidade) return `unidade ${unidade.name}`;
    const marca = (serverState?.businesses || []).find((b) => b.id === currentBusinessId);
    return marca ? `franquia ${marca.name} (${unidadesDoFiltro.length} unidade${unidadesDoFiltro.length === 1 ? "" : "s"})` : "";
  }, [serverState?.franchises, serverState?.businesses, currentTenantId, currentBusinessId, unidadesDoFiltro]);

  const isFranchisee = userSession?.profile === "franqueado" || userSession?.profile === "operador";

  // Verificação de posse/propriedade de unidade:
  // Uma unidade não tem acesso a outra, a não ser que pertença comprovadamente ao mesmo dono
  const isUnitOwnedByUser = useCallback(
    (tenantId: string): boolean => {
      if (!userSession) return false;
      const profile = userSession.profile;
      if (profile === "dono" || profile === "equipe") return true;
      if (profile === "admin") {
        if (userSession.tenant?.startsWith("biz")) {
          const unit = (serverState?.franchises || []).find((f) => f.id === tenantId);
          return unit?.businessId === userSession.tenant;
        }
        return true;
      }
      // Regra para franqueado/operador:
      const allowedTenants = (userSession.tenant || "").split(",").map((t) => t.trim().toLowerCase());
      return allowedTenants.includes(tenantId.toLowerCase());
    },
    [userSession, serverState]
  );

  const handleSelectTenant = (tenantId: string) => {
    if (isFranchisee) {
      if (!isUnitOwnedByUser(tenantId)) {
        console.warn("Acesso bloqueado: unidade não pertence ao mesmo proprietário.");
        return;
      }
    }
    setCurrentTenantId(tenantId);
    if (tenantId === "dono" || tenantId === "equipe") {
      setCurrentBusinessId("all");
      return;
    }
    const selectedBusiness = (serverState?.businesses || []).find((business) => business.id === tenantId);
    const selectedUnit = (serverState?.franchises || []).find((franchise) => franchise.id === tenantId);
    if (selectedBusiness) {
      setCurrentBusinessId(selectedBusiness.id);
    } else if (selectedUnit) {
      setCurrentBusinessId(selectedUnit.businessId);
    }
  };

  const handleSelectBusiness = (businessId: string) => {
    if (isFranchisee) return;
    const restrictedBusiness = userSession?.tenant?.toLowerCase().startsWith("biz") ? userSession.tenant : null;
    if (userSession?.profile === "admin" && restrictedBusiness && businessId !== restrictedBusiness) return;
    setCurrentBusinessId(businessId);
    setCurrentTenantId((prevTenantId) => {
      if (businessId === "all") {
        return "dono";
      }
      const currentUnit = (serverState?.franchises || []).find((f) => f.id === prevTenantId);
      if (currentUnit && currentUnit.businessId === businessId) {
        return prevTenantId;
      }
      return businessId;
    });
  };

  // Restrição estrita de telas para unidades:
  // Unidades franqueadas têm acesso SOMENTE a lançamentos e relatórios (+ início)
  useEffect(() => {
    if (isFranchisee) {
      // Mesmas telas liberadas no menu da unidade (inclui as abas de Pagamentos, como o VT, e Rede e Unidades).
      const allowedScreens: ScreenType[] = ["rh", "pdv", "segmentacao_pdv", "home", "dashboard", "fees", "vendas_dia", "relatorios", "contas_receber", "historico", "primeiros_passos", "notificacoes", "analise_ia", "freelancers", "reembolsos", "aprovacoes", "pagamentos_despesas", "relatorio_despesas", "lancamentos", "import_base", "conciliation", "vt", "rp", "dre", "notas_fiscais", "network", "produtos", "employees", "users"];
      if (!allowedScreens.includes(currentScreen)) {
        setCurrentScreen("home");
      }
    }
  }, [isFranchisee, currentScreen]);

  const handleLoginSuccess = (session: UserSession) => {
    const fullSession = { ...session, expiresAt: session.expiresAt || Date.now() + 8 * 60 * 60 * 1000 };
    setUserSession(fullSession);
    if ((session as any).token) {
      setAuthToken((session as any).token);
    }
    try {
      sessionStorage.setItem("gestao_user_session", JSON.stringify(fullSession));
      localStorage.setItem("gestao_user_session", JSON.stringify(fullSession));
      if ((session as any).token) {
        sessionStorage.setItem("gestao_auth_token", (session as any).token);
        localStorage.setItem("gestao_auth_token", (session as any).token);
      }
    } catch {}
    setIsLoginOpen(false);
    if (session.profile === "franqueado" || session.profile === "operador") {
      setCurrentTenantId(session.tenant);
      setCurrentScreen("home");
    } else {
      setCurrentTenantId("dono");
    }
  };

  const handleLogout = () => {
    void logoutAPI().catch(() => undefined);
    try {
      sessionStorage.removeItem("gestao_user_session");
      localStorage.removeItem("gestao_user_session");
      sessionStorage.removeItem("gestao_auth_token");
      localStorage.removeItem("gestao_auth_token");
      localStorage.removeItem("sofiacfo_user_session");
    } catch (e) {}
    apagarConversasGuardadas();
    setUserSession(null);
    setServerState(null);
    setLastSyncTime("");
    setAuditLogs([]);
    setCurrentBusinessId("all");
    setCurrentTenantId("dono");
    setIsLoginOpen(true);
  };

  // Se não estiver logado, exibe apenas a tela de Login segura.
  if (!userSession) {
    return (
      <LoginModal
        isOpen={true}
        onSuccess={handleLoginSuccess}
      />
    );
  }

  if (isLoading || !serverState) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#10192c] text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#3c63da] text-white shadow-lg">
            <Cloud className="h-6 w-6 animate-pulse" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Teste de Gestão de Franquias</h1>
            <p className="max-w-md text-xs text-[#8ea1be]">{loadError || "Conectando à base central..."}</p>
            {loadError && <button type="button" onClick={() => void loadState()} className="mt-4 rounded-xl bg-[#3c63da] px-4 py-2 text-xs font-bold text-white">Tentar novamente</button>}
          </div>
        </div>
      </div>
    );
  }

  const {
    franchises,
    businesses,
    dreParams,
    paymentMethods,
    businessRules,
    vtConfigs,
    royalties,
    manualEntries,
    bills = [],
    systemSettings,
    configs,
    permissions,
    products = [],
    suppliers = [],
    intercompanyRules = [],
    notasFiscais = [],
    restauranteParams = {},
    planoContas = [],
    atasReunioes = [],
    chamados = [],
    baseConhecimento = [],
    telegramConfig,
    relatoriosAgendados = [],
    pontosAtencao = [],
    webhooks = [],
  } = serverState;

  const getTenantDisplayName = () => {
    if (currentTenantId === "dono") return "Visão Consolidada (Rede)";
    if (currentTenantId.startsWith("biz")) {
      const b = businesses.find((biz) => biz.id === currentTenantId);
      return b ? `Matriz ${b.brand}` : currentTenantId;
    }
    const unit = franchises.find((f) => f.id === currentTenantId);
    return unit ? `${unit.name} (${unit.code})` : currentTenantId;
  };

  return (
    <DateFilterProvider>
    <AvisoFilaSalvar onSalvo={setServerState} />
    <div className={`app-shell flex min-h-screen bg-[#eef2f8] text-[#0f2240] font-sans antialiased selection:bg-[#2563eb] selection:text-white ${isDarkMode ? "theme-dark" : ""}`}>
      {/* Sidebar Desktop & Mobile Drawer */}
      <Sidebar
        currentScreen={currentScreen}
        onSelectScreen={(screen) => {
          setCurrentScreen(screen);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        businesses={businesses}
        franchises={franchises}
        currentBusinessId={currentBusinessId}
        currentTenantId={currentTenantId}
        onSelectBusiness={handleSelectBusiness}
        onSelectTenant={handleSelectTenant}
        userSession={userSession}
        permissions={permissions || {}}
        paginasCustom={paginasCustom}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />

      {/* Main Container with responsive padding for collapsed sidebar */}
      <div
        className={`flex flex-1 flex-col min-w-0 transition-all duration-300 ${
          isSidebarCollapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        {/* Top Header */}
        <Header
          userSession={userSession}
          currentScreen={currentScreen}
          tenantName={getTenantDisplayName()}
          isCloudConnected={isCloudConnected}
          lastSyncTime={lastSyncTime}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onLogout={handleLogout}
          onForceSync={loadState}
          onOpenImport={() => setCurrentScreen("import_base")}
          onNavigate={(screen) => setCurrentScreen(screen)}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebarCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          isDarkMode={isDarkMode}
          onToggleTheme={() => setIsDarkMode((current) => !current)}
        />

        {/* Dynamic Screen View */}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-7xl w-full mx-auto pb-16 md:pb-8">
          {/* O período (padrão: mês atual) esconde lançamentos de outras datas: a tela avisa e deixa mostrar tudo. */}
          {["dashboard", "dre", "lancamentos", "relatorio_despesas", "plano_contas"].includes(currentScreen) && (
            <AvisoPeriodo manualEntries={manualEntries || []} franchises={franchises} currentTenantId={currentTenantId} />
          )}
          {["home", "dashboard", "dre"].includes(currentScreen) && (
            <AvisoIndicadores contasAbertas={contasAbertasLista} incluirContas={contasNosIndicadores} onAlternarContas={alternarContasNosIndicadores} semUnidade={qtdSemUnidade} onCorrigir={() => setCurrentScreen("lancamentos")} franchises={franchises} currentTenantId={currentTenantId} />
          )}
          {["home", "dashboard", "rp", "pagamentos_despesas", "lancamentos"].includes(currentScreen) && (
            <div className="mb-4">
              <FaixaAlertaVencimentos
                alertas={calcularAlertas(bills.filter((b) => noEscopo(b.tenantId, escopoAtual(currentTenantId, currentBusinessId, franchises), franchises)), franchises, "dono")}
                onVerCentral={() => {
                  try { sessionStorage.setItem("abrir_relatorio_despesas", "alertas"); } catch {}
                  setCurrentScreen("relatorio_despesas");
                }}
              />
            </div>
          )}
          {versaoNova && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3c63da]/30 bg-[#edf2ff] px-4 py-2 text-xs text-[#152238]" role="status">
              <span>Há uma <b>versão nova</b> do sistema publicada ({versaoNova}). Atualize para ver as melhorias.</span>
              <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-[#3c63da] px-3 py-1.5 font-bold text-white hover:bg-[#2f52c0]">Atualizar agora</button>
            </div>
          )}
          <ModoAcesso nivel={nivelTela}>
          <ScreenErrorBoundary resetKey={currentScreen} onGoHome={() => setCurrentScreen("home")}>
          <Suspense fallback={<div className="flex items-center gap-2 p-6 text-sm font-semibold text-[#69778c]" role="status"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</div>}>
          {currentScreen === "home" && userSession && (
            <AvisoPrimeirosPassos state={serverState} userSession={userSession} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} onNavigate={setCurrentScreen} />
          )}
          {currentScreen === "primeiros_passos" && (
            <div className="p-4 md:p-6"><PrimeirosPassosScreen state={serverState} userSession={userSession} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} onNavigate={setCurrentScreen} /></div>
          )}
          {currentScreen === "analise_ia" && (
            <div className="p-4 md:p-6"><AnaliseIAScreen franchises={franchises} businesses={businesses} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} bills={(serverState?.bills || []) as any} vendas={serverState?.vendasDiarias || []} onNavigate={setCurrentScreen} /></div>
          )}
          {currentScreen === "ia_config" && ["dono", "equipe"].includes(String(userSession?.profile || "")) && (
            <div className="p-4 md:p-6"><IAConfigScreen perfil={String(userSession?.profile || "")} /></div>
          )}
          {currentScreen === "notificacoes" && (
            <div className="p-4 md:p-6"><NotificacoesScreen perfil={String(userSession?.profile || "")} /></div>
          )}
          {currentScreen === "home" && (
            <HomeScreen
              currentTenantId={currentTenantId}
              franchises={franchises}
              businesses={businesses}
              currentBusinessId={currentBusinessId}
              onSelectTenant={handleSelectTenant}
              onSelectBusiness={handleSelectBusiness}
              userSession={userSession}
              onNavigate={setCurrentScreen}
              dreParams={dreParams}
              royalties={royalties}
              manualEntries={lancamentosIndicadores}
              vendas={serverState?.vendasDiarias || []}
              bills={serverState?.bills || []}
              solicitacoes={serverState?.solicitacoesPagamento || []}
            />
          )}

          {currentScreen === "instrucoes" && (
            <InstrucoesScreen
              userSession={userSession}
              onNavigate={setCurrentScreen}
            />
          )}

          {currentScreen === "fluxo_caixa" && (
            <FluxoCaixaScreen
              contasReceber={serverState?.contasReceber || []}
              manualEntries={lancamentosNormalizados}
              bills={bills}
              franchises={franchises}
              businesses={businesses}
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId}
              onMoverLancamentos={handleMoverLancamentos}
            />
          )}

          {currentScreen === "plano_contas" && (
            <PlanoContasScreen
              planoContas={planoContas}
              manualEntries={manualEntries || []}
              bills={bills}
              franchises={franchises}
              businesses={businesses}
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId}
              onSave={async (items) => {
                const actor = { profile: userSession?.profile || "dono", tenant: userSession?.tenant || "dono", login: userSession?.login || "admin" };
                const st = await syncStateSection("planoContas", items, userSession?.name || "Admin", actor);
                setServerState(st);
              }}
            />
          )}

          {currentScreen === "pontos_atencao" && (
            <PontosAtencaoScreen
              manualEntries={lancamentosNormalizados}
              vendas={serverState?.vendasDiarias || []}
              bills={bills}
              franchises={franchises}
              businesses={businesses}
              customPoints={pontosAtencao}
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId}
              podeVerPontosDaRede={userSession?.profile === "dono" || userSession?.profile === "equipe"}
            />
          )}

          {currentScreen === "atas_reuniao" && (
            <AtasReuniaoScreen
              atas={atasReunioes}
              currentUserId={userSession?.id || ""}
              currentUserName={userSession?.name || ""}
              tenantId={currentTenantId}
              onSave={async (items) => {
                const st = await syncStateSection("atasReunioes", items);
                setServerState(st);
              }}
            />
          )}

          {currentScreen === "chamados" && (
            <ChamadosScreen
              chamados={chamados}
              currentUserId={userSession?.id || ""}
              currentUserName={userSession?.name || ""}
              onSave={async (items) => {
                const st = await syncStateSection("chamados", items);
                setServerState(st);
              }}
            />
          )}

          {currentScreen === "base_conhecimento" && (
            <BaseConhecimentoScreen
              artigos={baseConhecimento}
              currentUserId={userSession?.id || ""}
              currentUserName={userSession?.name || ""}
              onSave={async (items) => {
                const st = await syncStateSection("baseConhecimento", items);
                setServerState(st);
              }}
            />
          )}

          {currentScreen === "telegram_config" && (
            <TelegramConfigScreen
              config={telegramConfig}
              onSave={async (cfg) => {
                const st = await syncStateSection("telegramConfig", cfg);
                setServerState(st);
              }}
              onTestSend={async (chatId, msg) => {
                try {
                  const r = await fetch("/api/telegram/send", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ chatId, message: msg }),
                  });
                  const j = await r.json();
                  return { ok: j.ok, error: j.error };
                } catch (e: any) {
                  return { ok: false, error: e.message };
                }
              }}
            />
          )}

          {currentScreen === "relatorios_agendados" && (
            <RelatoriosAgendadosScreen
              relatorios={relatoriosAgendados}
              onSave={async (items) => {
                const st = await syncStateSection("relatoriosAgendados", items);
                setServerState(st);
              }}
            />
          )}

          {currentScreen === "api_webhooks" && (
            <ApiWebhooksScreen
              webhooks={webhooks}
              onSave={async (items) => {
                const st = await syncStateSection("webhooks", items);
                setServerState(st);
              }}
            />
          )}

          {currentScreen === "seguranca_2fa" && isGeneralAdmin && (
            <Seguranca2FAScreen
              userId={userSession?.id || ""}
              has2FA={!!(userSession as any)?.has2FA}
              onEnable={async () => {
                const r = await fetch("/api/2fa/setup", { method: "POST", credentials: "include" });
                return r.json();
              }}
              onVerify={async (token) => {
                const r = await fetch("/api/2fa/verify", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  credentials: "include",
                  body: JSON.stringify({ token }),
                });
                const data = await r.json();
                if (data?.state) setServerState(acceptServerState(data.state));
                return data;
              }}
              onDisable={async (token) => {
                const r = await fetch("/api/2fa/disable", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  credentials: "include",
                  body: JSON.stringify({ token }),
                });
                const data = await r.json();
                if (data?.state) setServerState(acceptServerState(data.state));
                return data;
              }}
            />
          )}

          {currentScreen === "contas_receber" && (
            <ContasReceberScreen franchises={franchises} businesses={businesses} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} userSession={userSession} contas={serverState?.contasReceber || []} onState={(st: any) => setServerState(st)} />
          )}

          {currentScreen === "historico" && <HistoricoScreen />}

          {(currentScreen === "rh" || currentScreen === "pdv" || currentScreen === "segmentacao_pdv") && serverState && (
            <ModulosProvider value={{
              state: serverState,
              setState: (st) => setServerState(st),
              user: userSession,
              unidades: franchises.filter((f) => f.active !== false).map((f) => f.name),
            }}>
              <div className="modulo-novo">
                {currentScreen === "rh" && <RHView />}
                {currentScreen === "pdv" && <PDVView />}
                {currentScreen === "segmentacao_pdv" && <SegmentacaoView />}
                <DialogoHost />
              </div>
            </ModulosProvider>
          )}

          {currentScreen === "relatorios" && (
            <RelatoriosScreen franchises={franchises} businesses={businesses} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} bills={bills || []} lancamentos={lancamentosNormalizados} vendas={serverState?.vendasDiarias || []} solicitacoes={serverState?.solicitacoesPagamento || []} notas={notasFiscais || []} contasReceber={serverState?.contasReceber || []} />
          )}

          {currentScreen === "vendas_dia" && (
            <VendasDiaScreen franchises={franchises} businesses={businesses} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} vendas={serverState?.vendasDiarias || []} manualEntries={manualEntries || []} paymentMethods={Array.isArray(paymentMethods) ? paymentMethods : (paymentMethods as any)?.dono || []} onState={(st: any) => setServerState(st)} />
          )}

          {["freelancers", "reembolsos", "aprovacoes"].includes(currentScreen) && (() => {
            const meusPapeis = papeisDoUsuario(meuRegistroUsuario as any, serverState?.permissions as any);
            const usuariosComPapeis = (serverState?.users || []).map((u: any) => ({ ...u, ...papeisDoUsuario(u, serverState?.permissions as any) }));
            const props = { aprovador: meusPapeis.aprovador, pagador: meusPapeis.pagador, franchises, businesses, currentTenantId, currentBusinessId, userSession, freelancers: serverState?.freelancers || [], solicitacoes: serverState?.solicitacoesPagamento || [], bills, onState: (st: any) => setServerState(st) };
            return currentScreen === "freelancers" ? <FreelancersScreen {...props} /> : currentScreen === "reembolsos" ? <ReembolsosScreen {...props} /> : <AprovacoesScreen {...props} users={usuariosComPapeis} onAbrirAcessos={["dono", "equipe", "admin"].includes(String(userSession?.profile || "")) ? () => setCurrentScreen("users" as any) : undefined} />;
          })()}

          {currentScreen === "backup" && isGeneralAdmin && (
            <BackupScreen
              state={serverState}
              protecaoDados={<ProtecaoDados mostrarBackupServidor={false} modo="painel" state={serverState} onRestaurado={(st) => setServerState(st)} podeRestaurar={userSession?.profile === "dono"} />}
              restaurarCopia={<RestaurarCopia state={serverState} unidadesFiltro={unidadesDoFiltro} onRestaurado={(st) => setServerState(st)} />}
            />
          )}
          {currentScreen === "log_erros" && ["dono", "equipe"].includes(String(userSession?.profile || "")) && <LogErrosScreen />}

          {currentScreen === "importacao_massa" && (
            <ImportacaoMassaScreen
              franchises={franchises}
              onImport={async (entries) => {
                try {
                  const updatedState = await createManualEntriesBulk(entries as any[]);
                  setServerState(updatedState);
                  return { imported: entries.length, errors: [] };
                } catch (e: any) {
                  return { imported: 0, errors: [e.message || "Erro ao importar"] };
                }
              }}
            />
          )}

          {currentScreen === "cnab" && (
            <CnabScreen
              bills={bills}
              currentTenantId={currentTenantId}
              companyName={businesses[0]?.name || "EMPRESA"}
              companyCNPJ={businesses[0]?.cnpj || "00000000000100"}
            />
          )}

          {currentScreen === "configuracao" && isGeneralAdmin && (
            <ConfiguracaoScreen
              onNavigate={setCurrentScreen}
              nfeCertVault={serverState?.nfeCertVault}
              onExcluirUnidadesOuMarca={userSession?.profile === "dono" ? async (pedido) => { const r = await excluirUnidadesOuMarca(pedido); setServerState(r.state); } : undefined}
              limparUnidades={<LimparUnidades state={serverState} unidadesFiltro={unidadesDoFiltro} rotuloFiltro={rotuloDoFiltro} onLimpo={(st) => setServerState(st)} />}
              restaurarCopia={<RestaurarCopia state={serverState} unidadesFiltro={unidadesDoFiltro} onRestaurado={(st) => setServerState(st)} />}
              protecaoDados={<ProtecaoDados modo="painel" state={serverState} onRestaurado={(st) => setServerState(st)} podeRestaurar={userSession?.profile === "dono"} />}
              currentBusinessId={currentBusinessId}
              onOpenNfeSetup={() => {
                try { sessionStorage.setItem("nfe_open_tab", "configurar"); } catch {}
                setCurrentScreen("notas_fiscais");
              }}
              configs={configs}
              auditLogs={auditLogs}
              userSession={userSession}
              currentTenantId={currentTenantId}
              businesses={businesses}
              franchises={franchises}
              royalties={royalties}
              matrizFunds={serverState.matrizFunds || EMPTY_MATRIZ_FUNDS}
              permissions={permissions}
              settings={systemSettings}
              users={serverState.users}
              suppliers={suppliers}
              intercompanyRules={intercompanyRules}
              products={products}
              dreParams={dreParams}
              initialTab="configs"
              onClearOperationalData={handleClearOperationalData}
              onUpdateConfig={handleUpdateConfig}
              onBulkUpdate={handleBulkUpdateConfig}
              onSaveRoyalties={handleSaveRoyalties}
              onSaveMatrizFunds={handleSaveMatrizFunds}
              onSaveFranchises={handleSaveFranchises}
              onSaveBusinesses={handleSaveBusinesses}
              onSaveSettings={handleSaveSettings}
              onSaveUsers={handleSaveUsers}
              onSaveSuppliers={handleSaveSuppliers}
              onSaveProducts={handleSaveProducts}
              onSaveIntercompanyRules={handleSaveIntercompanyRules}
              onSaveDreParams={handleSaveDreParams}
              onResetDatabase={handleResetDatabase}
              onRefresh={loadState}
              isSaving={isSavingConfig}
            />
          )}

          {currentScreen === "settings" && isGeneralAdmin && (
            <SettingsScreen
              settings={systemSettings}
              onSaveSettings={handleSaveSettings}
              onResetDatabase={handleResetDatabase}
              onNavigate={setCurrentScreen}
            />
          )}

          {currentScreen === "network" && ["dono", "equipe"].includes(String(userSession?.profile || "")) && (
            <MarcasOrfas franchises={franchises} businesses={businesses} onSaveBusinesses={handleSaveBusinesses} />
          )}
          {(currentScreen === "network" || (currentScreen as string) === "map") && (
            <NetworkScreen
              franchises={franchises}
              businesses={businesses}
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId}
              onSelectTenant={handleSelectTenant}
              onNavigate={setCurrentScreen}
              dreParams={dreParams}
              royalties={royalties}
              onRefreshData={loadState}
              manualEntries={lancamentosIndicadores}
            />
          )}
          {currentScreen === "network" && ["dono", "equipe", "admin"].includes(String(userSession?.profile || "")) && franchises.length > 1 && (
            <ClonarLoja unidades={franchises.filter((f) => currentBusinessId === "all" || !currentBusinessId || f.businessId === currentBusinessId)} onState={(st: any) => setServerState(st)} />
          )}

          {currentScreen === "dashboard" && (
            <DashboardScreen
              franchises={franchises}
              businesses={businesses}
              currentBusinessId={currentBusinessId}
              currentTenantId={currentTenantId}
              onSelectTenant={handleSelectTenant}
              onNavigate={setCurrentScreen}
              dreParams={dreParams}
              royalties={royalties}
              matrizFunds={serverState.matrizFunds || EMPTY_MATRIZ_FUNDS}
              bills={bills}
              userSession={userSession}
              manualEntries={lancamentosIndicadores}
              restauranteParams={restauranteParams}
            />
          )}
          {currentScreen === "dashboard" && (
            <ComparacaoSegmento lancamentos={lancamentosNormalizados} franchises={franchises} businesses={businesses} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} referencias={(serverState as any)?.referenciaSegmento || {}} podeEditar={["dono", "equipe"].includes(String(userSession?.profile || ""))} onState={(st: any) => setServerState(st)} />
          )}
          {currentScreen === "dashboard" && (
            <IndicadoresSegmentoCard lancamentos={lancamentosNormalizados} vendas={serverState?.vendasDiarias || []} franchises={franchises} businesses={businesses} currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} />
          )}

          {currentScreen === "dreparams" && (
            <DreParamsScreen
              currentTenantId={currentTenantId}
              franchises={franchises}
              dreParams={dreParams}
              onSaveParams={handleSaveDreParams}
              onNavigate={setCurrentScreen}
            />
          )}

          {currentScreen === "fees" && (
            <FeesScreen
              currentTenantId={currentTenantId}
              paymentMethods={paymentMethods as PaymentMethod[]}
              businessRules={businessRules as BusinessRule}
              onSavePaymentRules={handleSavePaymentRules}
              onNavigate={setCurrentScreen}
              userSession={userSession}
            />
          )}

          {currentScreen === "produtos" && (
            <ProdutosHomologadosScreen
              products={products}
              suppliers={suppliers}
              userSession={userSession}
              businesses={businesses}
              franchises={franchises}
              currentBusinessId={currentBusinessId}
              currentTenantId={currentTenantId}
              onSaveSuppliers={handleSaveSuppliers}
            />
          )}

          {currentScreen === "notas_fiscais" && (
            <NotasFiscaisScreen
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId || "all"}
              franchises={franchises}
              businesses={serverState?.businesses || []}
              notas={notasFiscais}
              bills={bills}
              userSession={userSession}
              onSaveNotas={handleSaveNotas}
              onSaveBills={handleSaveBills}
              onNavigate={setCurrentScreen}
              systemSettings={systemSettings}
              onSaveSettings={handleSaveSettings}
              onSaveFranchises={handleSaveFranchises}
              nfeCertVault={serverState?.nfeCertVault}
              onServerState={(raw) => setServerState(acceptServerState(raw))}
            />
          )}

          {["pagamentos_despesas", "relatorio_despesas", "lancamentos", "conciliation", "import_base", "vt", "rp", "dre"].includes(currentScreen) && (
            <PagamentosDespesasScreen
              contasReceber={serverState?.contasReceber || []}
              onReceberConciliado={async (id, data, valor) => { const r = await acaoContaReceberAPI(id, "receber", { data, valor, porConciliacao: true }); setServerState(r.state); }}
              onReabrirReceber={async (id) => { const r = await acaoContaReceberAPI(id, "reabrir"); setServerState(r.state); }}
              lancamentosIndicadores={lancamentosIndicadores}
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId}
              userSession={userSession}
              franchises={franchises}
              businesses={serverState?.businesses || []}
              manualEntries={manualEntries}
              intercompanyRules={intercompanyRules}
              bills={bills}
              dreParams={dreParams}
              royalties={royalties}
              onSaveDreParams={handleSaveDreParams}
              onSelectTenant={handleSelectTenant}
              onSelectBusiness={handleSelectBusiness}
              onCreateEntry={handleCreateManualEntry}
              onCreateEntriesBulk={async (entries) => {
                const updatedState = await createManualEntriesBulk(entries);
                setServerState(updatedState);
              }}
              onDeleteEntry={handleDeleteManualEntry}
              onUpdateEntry={handleUpdateManualEntry}
              onSaveBills={handleSaveBills}
              podeVerUnidadeVt={isUnitOwnedByUser}
              vtConfigs={vtConfigs}
              employees={serverState?.employees || []}
              onSaveVtConfig={handleSaveVtConfig}
              onNavigate={setCurrentScreen}
              notas={notasFiscais}
              onSaveNotas={handleSaveNotas}
              restauranteParams={restauranteParams}
              onSaveRestauranteParams={handleSaveRestauranteParams}
              systemSettings={systemSettings}
              initialTab={
                currentScreen === "lancamentos"
                  ? "lancamentos"
                  : currentScreen === "conciliation" || currentScreen === "import_base"
                  ? "conciliation"
                  : currentScreen === "vt"
                  ? "vt"
                  : currentScreen === "rp"
                  ? "rp"
                  : currentScreen === "dre"
                  ? "dre"
                  : currentScreen === "relatorio_despesas"
                  ? "relatorio"
                  : "rp"
              }
              mostrarAbas={false}
            />
          )}

          {currentScreen === "permissoes" && (
            <PermissoesScreen
              businesses={businesses}
              franchises={franchises}
              royalties={royalties}
              royaltyHistory={serverState?.royaltyHistory || []}
              onSaveRoyalties={handleSaveRoyalties}
              onSaveRoyaltyHistory={handleSaveRoyaltyHistory}
              onSaveBusinesses={handleSaveBusinesses}
              onNavigate={setCurrentScreen}
              userSession={userSession}
            />
          )}

          {currentScreen === "tenants" && (
            <TenantsScreen
              franchises={franchises}
              businesses={businesses}
              onSelectTenant={handleSelectTenant}
              onNavigate={setCurrentScreen}
              onSaveFranchises={handleSaveFranchises}
              onSaveBusinesses={handleSaveBusinesses}
              onExcluirUnidade={userSession?.profile === "dono" ? async (id) => { const r = await excluirUnidadesOuMarca({ unitIds: [id] }); setServerState(r.state); } : undefined}
            />
          )}

          {currentScreen === "employees" && (
            <EmployeesScreen
              currentTenantId={currentTenantId}
              franchises={franchises}
              businesses={businesses}
              employees={serverState.employees || []}
              onSaveEmployees={handleSaveEmployees}
              onNavigate={setCurrentScreen}
            />
          )}

          {(currentScreen === "users" || (currentScreen === "perfis_paginas" && isGeneralAdmin)) && (
            <UsersScreen
              key={currentScreen}
              abaInicial={currentScreen === "perfis_paginas" ? "perfis" : undefined}
              businesses={serverState?.businesses || []}
              permissions={permissions || {}}
              onSavePermissions={handleSavePermissions}
              currentTenantId={currentTenantId}
              currentBusinessId={currentBusinessId}
              users={serverState.users || []}
              employees={serverState.employees || []}
              franchises={franchises}
              userSession={userSession}
              onSaveUsers={(users, credential) => handleSaveUsers(users, credential)}
              onNavigate={setCurrentScreen}
            />
          )}

          </Suspense>
          </ScreenErrorBoundary>
          </ModoAcesso>
          <ErroNaTela usuario={userSession?.name} perfil={userSession?.profile} tela={currentScreen} />
          {userSession && <AgenteIA currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} tela={currentScreen} nome={userSession.name} onNavigate={setCurrentScreen} />}
        </main>
      </div>

      {/* Login Modal */}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onSuccess={handleLoginSuccess}
      />
      <Toaster position="top-right" />
    </div>
    </DateFilterProvider>
  );
};

export default App;
