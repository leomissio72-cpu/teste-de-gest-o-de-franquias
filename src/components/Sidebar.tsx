import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { podeAcessarTela } from "../utils/acessos";
import { paginaLiberada } from "../utils/perfisCustom";
import {
  ScreenType,
  Business,
  FranchiseUnit,
  UserSession
} from "../types";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRightLeft,
  BadgeCheck,
  BarChart3,
  Barcode,
  Bell,
  BookOpen,
  Bot,
  Bug,
  Building2,
  Bus,
  CalendarClock,
  ClipboardList,
  CreditCard,
  FileBarChart,
  FileInput,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  Globe,
  HandCoins,
  History,
  Home,
  KeyRound,
  Layers,
  Library,
  LifeBuoy,
  LockKeyhole,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Receipt,
  Rocket,
  Send,
  Settings,
  ShieldCheck,
  Store,
  TrendingUp,
  UploadCloud,
  UserCheck,
  Users,
  Wallet,
  X,
  DatabaseBackup,
} from "lucide-react";

// Pares de cadastros da LAVO confirmados na exportação. Códigos LV foram reutilizados entre lojas.
const unidadeAtualLavo: Record<string, string> = {
  f_1791493345753: "f_1793989973712", // Vila Olímpia
  f_1791493393092: "f_1793989817543", // Clodomiro
  f_1791493433153: "f_1793990020134", // Brooklin
  f_1791493489437: "f_1793990073087", // Morumbi
  f_1791493539509: "f_1793750291054", // Santo André
};
const normalizarNome = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

interface SidebarProps {
  currentScreen: ScreenType;
  onSelectScreen: (screen: ScreenType) => void;
  businesses: Business[];
  franchises: FranchiseUnit[];
  currentBusinessId: string;
  currentTenantId: string;
  onSelectBusiness: (bizId: string) => void;
  onSelectTenant: (tenantId: string) => void;
  userSession: UserSession | null;
  permissions: Record<string, Record<string, boolean>>;
  /** Perfil personalizado: páginas liberadas (null = regra normal). */
  paginasCustom?: Record<string, boolean> | null;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

interface NavItem {
  id: ScreenType;
  label: string;
  icon: React.ReactNode;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentScreen,
  onSelectScreen,
  businesses,
  franchises,
  currentBusinessId,
  currentTenantId,
  onSelectBusiness,
  onSelectTenant,
  userSession,
  permissions,
  paginasCustom,
  isOpenMobile,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
}) => {
  const userProfile = userSession?.profile || "franqueado";
  const userPerms = permissions[userProfile] || {};

  const isOwner = userProfile === "dono" || userProfile === "equipe";
  const isAdmin = userProfile === "admin";
  const isFranchisee = userProfile === "franqueado" || userProfile === "operador";

  const canAccessScreen = (screen: ScreenType): boolean => podeAcessarTela(userProfile, screen, permissions) && paginaLiberada(paginasCustom ?? null, screen);
  // Páginas que eram abas de "Pagamentos e Despesas": continuam liberadas para quem tinha essa tela.
  const ABAS_DE_PAGAMENTOS: ScreenType[] = ["rp", "lancamentos", "conciliation", "vt", "dre", "relatorio_despesas"];

  const availableFranchises = franchises.filter((f) => {
    if (f.active === false) return false;
    if (isFranchisee) {
      const allowedTenants = (userSession?.tenant || "").split(",").map((t) => t.trim().toLowerCase());
      if (allowedTenants.includes(f.id.toLowerCase())) return true;
      if (userSession?.name && f.resp && f.resp.toLowerCase().trim() === userSession.name.toLowerCase().trim()) return true;
      return false;
    }
    if (isAdmin) {
      const allowedBiz = userSession?.tenant.startsWith("biz") ? userSession.tenant : null;
      if (allowedBiz) return f.businessId === allowedBiz;
    }
    if (currentBusinessId === "all") return true;
    return f.businessId === currentBusinessId;
  });

  const [mostrarAnteriores, setMostrarAnteriores] = useState(false);
  const anteriores = new Set(availableFranchises.filter(f => f.businessId === "lavo" &&
    availableFranchises.some(atual => atual.id === unidadeAtualLavo[f.id] &&
      atual.businessId === f.businessId && normalizarNome(atual.name || "") === normalizarNome(f.name || "")))
    .map(f => f.id));
  const activeFranchise = franchises.find((f) => f.id === currentTenantId);
  const activeBiz = businesses.find((b) => b.id === (activeFranchise?.businessId || currentTenantId));

  const principalNav: NavItem[] = [
    { id: "home", label: "Início", icon: <Home className="h-4 w-4" /> },
    { id: "primeiros_passos", label: "Primeiros Passos", icon: <Rocket className="h-4 w-4" /> },
    { id: "dashboard", label: "Analítico", icon: <BarChart3 className="h-4 w-4" /> },
    { id: "instrucoes", label: "Manual de uso", icon: <BookOpen className="h-4 w-4" /> },
  ];

  // As abas que ficavam dentro de "Pagamentos e Despesas" agora são páginas do menu.
  // Cada uma abre exatamente o mesmo conteúdo de antes e segue a mesma permissão da antiga tela.
  const financialNav: NavItem[] = [
    { id: "vendas_dia", label: "Fechamento de Caixa", icon: <Store className="h-4 w-4" /> },
    { id: "rp", label: "Contas a Pagar", icon: <Wallet className="h-4 w-4" /> },
    { id: "contas_receber", label: "Contas a Receber", icon: <HandCoins className="h-4 w-4" /> },
    { id: "lancamentos", label: "Lançamentos", icon: <FilePenLine className="h-4 w-4" /> },
    { id: "conciliation", label: "Conciliação Bancária", icon: <ArrowLeftRight className="h-4 w-4" /> },
    { id: "notas_fiscais", label: "Notas Fiscais", icon: <FileText className="h-4 w-4" /> },
    { id: "relatorio_despesas", label: "Relatório de Despesas", icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: "relatorios", label: "Central de Relatórios", icon: <FileBarChart className="h-4 w-4" /> },
    { id: "fees", label: "Taxas e Recebimentos", icon: <Percent className="h-4 w-4" /> },
    { id: "vt", label: "Vale Transporte", icon: <Bus className="h-4 w-4" /> },
  ];

  // Freelancers e reembolsos: pedido → aprovação do dono → pagamento pelo analista fiscal.
  const pessoasNav: NavItem[] = [
    { id: "freelancers", label: "Freelancers", icon: <UserCheck className="h-4 w-4" /> },
    { id: "reembolsos", label: "Reembolsos", icon: <Receipt className="h-4 w-4" /> },
    { id: "aprovacoes", label: "Aprovações e Pagamentos", icon: <BadgeCheck className="h-4 w-4" /> },
  ];

  // Operação da loja: RH (escalas, presença, ponto, atestados), PDV (mesas e comandas) e segmentação.
  const lojaNav: NavItem[] = [
    { id: "rh", label: "RH — Escalas e Ponto", icon: <CalendarClock className="h-4 w-4" /> },
    { id: "pdv", label: "PDV — Mesas e Comandas", icon: <Store className="h-4 w-4" /> },
    { id: "segmentacao_pdv", label: "Segmentação PDV × RH", icon: <BarChart3 className="h-4 w-4" /> },
  ];

  const networkNav: NavItem[] = [
    { id: "network", label: "Rede e Unidades", icon: <Building2 className="h-4 w-4" /> },
    { id: "produtos", label: "Fornecedores e Produtos", icon: <PackageCheck className="h-4 w-4" /> },
  ];

  const managementNav: NavItem[] = isFranchisee
    ? [
        { id: "employees", label: "Funcionários", icon: <Users className="h-4 w-4" /> },
        { id: "users", label: "Acessos e Logins", icon: <KeyRound className="h-4 w-4" /> },
        { id: "notificacoes", label: "Notificações", icon: <Bell className="h-4 w-4" /> },
      ]
    : [
        ...(userProfile === "dono" ? [{ id: "configuracao" as ScreenType, label: "Configurações", icon: <Settings className="h-4 w-4" /> }] : []),
        { id: "ia_config", label: "Inteligência Artificial", icon: <Bot className="h-4 w-4" /> },
        ...(userProfile === "dono" ? [{ id: "perfis_paginas" as ScreenType, label: "Perfis e Páginas", icon: <ShieldCheck className="h-4 w-4" /> }] : []),
        { id: "employees", label: "Funcionários", icon: <Users className="h-4 w-4" /> },
        { id: "users", label: "Acessos e Logins", icon: <KeyRound className="h-4 w-4" /> },
        { id: "notificacoes", label: "Notificações", icon: <Bell className="h-4 w-4" /> },
        { id: "log_erros", label: "Log de Erros", icon: <Bug className="h-4 w-4" /> },
        ...(userProfile === "dono" ? [{ id: "backup" as ScreenType, label: "Backup", icon: <DatabaseBackup className="h-4 w-4" /> }] : []),
      ];

  /**
   * Telas que existem no código mas ficam fora do menu por enquanto (pedido do cliente):
   * Remessa CNAB, Atas de Reunião, Chamados, Base de Conhecimento e toda a parte de Comunicação.
   * Para voltar a mostrar, tire o id daqui.
   */
  const OCULTAS_NO_MENU = new Set<string>(["cnab", "atas_reuniao", "chamados", "base_conhecimento", "telegram_config", "relatorios_agendados", "api_webhooks", "seguranca_2fa"]);
  void Receipt; void ClipboardList; void LifeBuoy; void Library; void Send; void Bell; void Globe;

  const financeiroAvancadoNav: NavItem[] = [
    { id: "dre", label: "DRE", icon: <TrendingUp className="h-4 w-4" /> },
    { id: "fluxo_caixa", label: "Fluxo de Caixa", icon: <ArrowRightLeft className="h-4 w-4" /> },
    { id: "plano_contas", label: "Plano de Contas", icon: <Layers className="h-4 w-4" /> },
    { id: "cnab", label: "Remessa CNAB", icon: <Barcode className="h-4 w-4" /> },
  ];

  const operacionalNav: NavItem[] = [
    { id: "pontos_atencao", label: "Pontos de Atenção", icon: <AlertTriangle className="h-4 w-4" /> },
    { id: "historico", label: "Histórico de Alterações", icon: <History className="h-4 w-4" /> },
    { id: "atas_reuniao", label: "Atas de Reunião", icon: <ClipboardList className="h-4 w-4" /> },
    { id: "chamados", label: "Chamados", icon: <LifeBuoy className="h-4 w-4" /> },
    { id: "base_conhecimento", label: "Base de Conhecimento", icon: <Library className="h-4 w-4" /> },
    { id: "importacao_massa", label: "Importação em Massa", icon: <UploadCloud className="h-4 w-4" /> },
  ];

  // Grupos do menu que expandem e recolhem (o que a pessoa deixou aberto/fechado fica lembrado).
  const [gruposFechados, setGruposFechados] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("menu_grupos_fechados") || "[]")); } catch { return new Set(); }
  });
  const alternarGrupo = (titulo: string) => {
    setGruposFechados((prev) => {
      const n = new Set(prev);
      if (n.has(titulo)) n.delete(titulo); else n.add(titulo);
      try { localStorage.setItem("menu_grupos_fechados", JSON.stringify([...n])); } catch {}
      return n;
    });
  };

  const comunicacaoNav: NavItem[] = [
    { id: "telegram_config", label: "Telegram Bot", icon: <Send className="h-4 w-4" /> },
    { id: "relatorios_agendados", label: "Relatórios Agendados", icon: <CalendarClock className="h-4 w-4" /> },
    { id: "api_webhooks", label: "API & Webhooks", icon: <Globe className="h-4 w-4" /> },
  ];

  const segurancaNav: NavItem[] = [
    { id: "seguranca_2fa", label: "Autenticação 2FA", icon: <LockKeyhole className="h-4 w-4" /> },
  ];

  const handleNavClick = (screen: ScreenType) => {
    onSelectScreen(screen);
    if (isOpenMobile) onCloseMobile();
  };

  const renderNavGroup = (title: string, items: NavItem[]) => {
    const visibleItems = items
      .filter((item) => !OCULTAS_NO_MENU.has(item.id))
      .filter((item) => canAccessScreen(ABAS_DE_PAGAMENTOS.includes(item.id) ? "pagamentos_despesas" : item.id))
      .filter((item) => !(isCollapsed && item.id === "home"));
    if (visibleItems.length === 0) return null;
    // A tela aberta nunca fica escondida: o grupo dela aparece aberto.
    const temTelaAtiva = visibleItems.some((item) => item.id === currentScreen);
    const fechado = !isCollapsed && gruposFechados.has(title) && !temTelaAtiva;

    return (
      <div className="mb-1">
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => alternarGrupo(title)}
            aria-expanded={!fechado}
            className="flex w-full items-center justify-between px-3 pt-4 pb-1 text-left text-[9px] font-extrabold uppercase tracking-widest text-[#5b7ba8] hover:text-white"
            title={fechado ? "Expandir" : "Recolher"}
          >
            <span>{title}</span>
            <ChevronDown className={`h-3 w-3 transition-transform ${fechado ? "-rotate-90" : ""}`} />
          </button>
        )}
        {!fechado && <nav className="flex flex-col gap-0.5">
          {visibleItems.map((item) => {
            const isActive =
              currentScreen === item.id ||
              (item.id === "rp" && currentScreen === "pagamentos_despesas") ||
              (item.id === "conciliation" && currentScreen === "import_base");
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                onClick={() => handleNavClick(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`flex w-full items-center rounded-lg transition-all text-left cursor-pointer ${
                  isCollapsed
                    ? "justify-center p-2.5"
                    : "gap-2.5 px-3 py-2 text-xs font-semibold"
                } ${
                  isActive
                    ? "bg-[#2563eb] text-white shadow-sm"
                    : "text-[#94b4d4] hover:bg-[#1e3a5f] hover:text-white"
                }`}
              >
                <span className={`flex-shrink-0 ${isActive ? "text-white" : "text-[#94b4d4]"}`}>
                  {item.icon}
                </span>
                {!isCollapsed && <span className="truncate flex-1">{item.label}</span>}
              </button>
            );
          })}
        </nav>}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0f2240] text-white overflow-y-auto overflow-x-hidden">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-[#1e3a5f]">
        {!isCollapsed && (
          <div>
            <h1 className="text-sm font-extrabold tracking-tight text-white">
              Teste de Gestão de Franquias
            </h1>
            <p className="text-[10px] text-[#5b7ba8] mt-0.5">Operação da rede</p>
            <p className="text-[9px] text-[#5b7ba8]/80" title="Versão publicada do sistema">Versão {typeof __VERSAO_APP__ !== "undefined" ? __VERSAO_APP__ : "local"}</p>
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          className="hidden lg:flex h-7 w-7 items-center justify-center rounded-lg text-[#5b7ba8] hover:bg-[#1e3a5f] hover:text-white transition-colors cursor-pointer"
          title={isCollapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
        >
          {isCollapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
        </button>
        {isOpenMobile && (
          <button
            onClick={onCloseMobile}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5b7ba8] hover:bg-[#1e3a5f] lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Seletores Franquia / Franqueado */}
      {!isCollapsed ? (
        <div className="px-4 pt-4 pb-3 border-b border-[#1e3a5f] space-y-3">
          {!isFranchisee && (
            <div>
              <label className="block text-[9px] font-extrabold uppercase tracking-widest text-[#5b7ba8] mb-1">
                Franquia
              </label>
              <select
                disabled={isAdmin}
                value={currentBusinessId}
                onChange={(e) => onSelectBusiness(e.target.value)}
                className="w-full rounded-lg bg-[#1e3a5f] border border-[#2a4d7a] px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-[#2563eb] disabled:opacity-60 cursor-pointer"
              >
                {isOwner && <option value="all">Todas as franquias (Rede)</option>}
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
                {/* Unidades ligadas a uma marca que não existe mais: continuam acessíveis (e dá para recriar a marca em Rede e Unidades). */}
                {[...new Set(franchises.map((f) => String(f.businessId || "")))].filter((id) => id && !businesses.some((b) => b.id === id)).map((id) => (
                  <option key={id} value={id}>{id.toUpperCase()} (marca sem cadastro)</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-[9px] font-extrabold uppercase tracking-widest text-[#5b7ba8] mb-1">
              Franqueado
            </label>
            {isFranchisee && availableFranchises.length <= 1 ? (
              <div className="flex items-center justify-between rounded-lg bg-[#1e3a5f] border border-[#2a4d7a] px-2.5 py-1.5 text-xs font-semibold text-white">
                <span className="truncate">{activeFranchise?.name || "Minha Unidade"}</span>
                <span className="text-[9px] font-mono font-bold bg-[#2563eb]/30 text-[#93c5fd] px-1.5 py-0.5 rounded">
                  {activeFranchise?.code || "UN"}
                </span>
              </div>
            ) : (
              <select
                value={currentTenantId}
                onChange={(e) => onSelectTenant(e.target.value)}
                className="w-full rounded-lg bg-[#1e3a5f] border border-[#2a4d7a] px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-[#2563eb] cursor-pointer"
              >
                {isOwner && currentBusinessId === "all" && (
                  <option value="dono">Todas as unidades (Consolidado)</option>
                )}
                {isOwner && currentBusinessId !== "all" && (
                  <option value={currentBusinessId}>
                    Todas as unidades ({businesses.find((b) => b.id === currentBusinessId)?.name || "Franquia"})
                  </option>
                )}
                {availableFranchises.filter(f => mostrarAnteriores || !anteriores.has(f.id) || f.id === currentTenantId).map((f) => (
                  <option key={f.id} value={f.id}>{f?.name || f?.code} ({f?.code}){anteriores.has(f.id) ? " · cadastro anterior" : ""}</option>
                ))}
              </select>
            )}
            {anteriores.size > 0 && <button type="button" aria-expanded={mostrarAnteriores} className="mt-1 text-xs text-blue-200 underline" onClick={() => setMostrarAnteriores(v => !v)}>{mostrarAnteriores ? "Ocultar cadastros anteriores" : "Ver cadastros anteriores"}</button>}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center py-3 border-b border-[#1e3a5f]">
          <button
            onClick={() => onSelectScreen("home")}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1e3a5f] text-[#93c5fd] hover:bg-[#2563eb] hover:text-white transition-colors"
          >
            <Store className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Importar Base */}
      {canAccessScreen("import_base") && (
        <div className="px-4 pt-3">
          <button
            id="sidebar-upload-base"
            onClick={() => handleNavClick("import_base")}
            title={isCollapsed ? "Importar base" : undefined}
            className={`w-full flex items-center rounded-xl border border-[#2563eb]/40 bg-[#1e3a5f] text-left text-[#93c5fd] hover:bg-[#2563eb] hover:text-white hover:border-[#2563eb] transition-all ${
              isCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5"
            }`}
          >
            <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-[#2563eb] text-white">
              <UploadCloud className="h-3.5 w-3.5" />
            </span>
            {!isCollapsed && (
              <span className="min-w-0">
                <span className="block text-xs font-extrabold">Importar base</span>
                <span className="block truncate text-[10px] font-medium text-[#5b7ba8]">Excel, PDF, CSV ou OFX</span>
              </span>
            )}
          </button>
        </div>
      )}

      {/* Nav Groups */}
      <div className="flex-1 px-2 mt-1 pb-4">
        {renderNavGroup("Principal", principalNav)}
        {renderNavGroup("Financeiro", financialNav)}
        {renderNavGroup("Operação da Loja", lojaNav)}
        {renderNavGroup("Pessoas e Pagamentos", pessoasNav)}
        {renderNavGroup("Resultados e Planejamento", financeiroAvancadoNav)}
        {renderNavGroup("Rede", networkNav)}
        {renderNavGroup("Operacional", operacionalNav)}
        {renderNavGroup("Comunicação", comunicacaoNav) /* oculto: todos os itens estão em OCULTAS_NO_MENU */}
        {renderNavGroup("Segurança", segurancaNav) /* oculto: Autenticação 2FA está em OCULTAS_NO_MENU */}
        {renderNavGroup("Configurações & Gestão", managementNav)}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 z-40 transition-all duration-300 ease-in-out ${
          isCollapsed ? "lg:w-20" : "lg:w-64"
        }`}
      >
        {sidebarContent}
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative flex w-full max-w-xs flex-1 flex-col bg-[#0f2240]">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
