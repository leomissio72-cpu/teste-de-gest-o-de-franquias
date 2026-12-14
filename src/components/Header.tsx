import React from "react";
import { UserSession, ScreenType } from "../types";
import { abrirAgenteIA } from "./AgenteIA";
import { Menu, LogOut, Moon, Sun, BookOpen, Cloud, UploadCloud, RefreshCw } from "lucide-react";

interface HeaderProps {
  userSession: UserSession | null;
  currentScreen: ScreenType;
  tenantName: string;
  isCloudConnected?: boolean;
  lastSyncTime?: string;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  onForceSync: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  onOpenImport?: () => void;
  isDarkMode?: boolean;
  onToggleTheme?: () => void;
  onNavigate?: (screen: ScreenType) => void;
}

const screenTitles: Record<ScreenType, { title: string; sub: string }> = {
  home:               { title: "Início",                         sub: "Visão geral da operação" },
  network:            { title: "Rede e Unidades",                sub: "Cadastro e status das lojas" },
  map:                { title: "Mapa das Unidades",              sub: "Geolocalização da rede" },
  dashboard:          { title: "Analítico",                      sub: "Indicadores e gráficos" },
  dre:                { title: "DRE e Resultados",               sub: "Demonstrativo de resultados" },
  fees:               { title: "Taxas e Recebimentos",           sub: "Meios de pagamento e tarifas" },
  dreparams:          { title: "Parâmetros do DRE",              sub: "Configuração de despesas" },
  lancamentos:        { title: "Lançamentos Manuais",            sub: "Entradas e saídas" },
  conciliation:       { title: "Conciliação Bancária",           sub: "Conferência de extratos" },
  import_base:        { title: "Importar Base",                  sub: "Excel, PDF, CSV ou OFX" },
  vt:                 { title: "Vale Transporte",                sub: "Cálculo e pagamento" },
  rh:                 { title: "RH",                             sub: "Escalas, presença, ponto e atestados" },
  pdv:                { title: "PDV",                            sub: "Mesas, comandas e vendas" },
  segmentacao_pdv:    { title: "Segmentação PDV × RH",           sub: "Custos da loja × faixas do segmento" },
  rp:                 { title: "Contas a Pagar",                 sub: "Rotinas, vencimentos e pagamentos" },
  relatorio_despesas: { title: "Relatório de Despesas",          sub: "Vencidas, a vencer e pagas" },
  pagamentos_despesas:{ title: "Contas a Pagar",                 sub: "Rotinas, vencimentos e pagamentos" },
  permissoes:         { title: "Permissões e Royalties",         sub: "Configuração de acessos" },
  tenants:            { title: "Cadastro de Franqueados",        sub: "Unidades da rede" },
  employees:          { title: "Funcionários",                   sub: "Cadastro de colaboradores" },
  users:              { title: "Acessos e Logins",               sub: "Usuários do sistema" },
  configuracao:       { title: "Configurações",                  sub: "Parâmetros do sistema" },
  settings:           { title: "Preferências",                   sub: "Configurações do usuário" },
  produtos:           { title: "Fornecedores e Produtos",        sub: "Catálogo homologado" },
  instrucoes:         { title: "Manual de Uso",                  sub: "Documentação e guias" },
  notas_fiscais:      { title: "Notas Fiscais",                  sub: "NF-e e XML" },
  fluxo_caixa:        { title: "Fluxo de Caixa",                 sub: "Projeção e realizado" },
  plano_contas:       { title: "Plano de Contas",                sub: "Estrutura de categorias" },
  pontos_atencao:     { title: "Pontos de Atenção",              sub: "Alertas automáticos" },
  contas_receber:     { title: "Contas a Receber",               sub: "Eventos, convênios e repasses a receber" },
  historico:          { title: "Histórico de Alterações",        sub: "Quem criou, alterou ou excluiu e quando" },
  primeiros_passos:   { title: "Primeiros Passos",               sub: "Roteiro para configurar o sistema" },
  notificacoes:       { title: "Notificações",                   sub: "Avisos no celular e no computador" },
  ia_config:          { title: "Inteligência Artificial",        sub: "Ligar a IA com a chave do provedor" },
  analise_ia:         { title: "Análise de IA",                  sub: "O que está fora do padrão em contas e vendas" },
  perfis_paginas:     { title: "Perfis e páginas",               sub: "Quais páginas cada perfil vê e quem aprova" },
  atas_reuniao:       { title: "Atas de Reunião",                sub: "Registro de reuniões" },
  chamados:           { title: "Chamados de Suporte",            sub: "Gestão de chamados" },
  base_conhecimento:  { title: "Base de Conhecimento",           sub: "Artigos e processos" },
  telegram_config:    { title: "Telegram Bot",                   sub: "Notificações automáticas" },
  relatorios_agendados: { title: "Relatórios Agendados",         sub: "Envio automático" },
  api_webhooks:       { title: "API & Webhooks",                 sub: "Integrações externas" },
  seguranca_2fa:      { title: "Autenticação 2FA",               sub: "Segurança da conta" },
  importacao_massa:   { title: "Importação em Massa",            sub: "Importar via CSV" },
  cnab:               { title: "Remessa CNAB",                   sub: "Pagamentos em lote" },
  log_erros:          { title: "Log de Erros",                   sub: "Erros do sistema e das telas" },
  freelancers:        { title: "Freelancers",                    sub: "Cadastro, diárias e pagamentos" },
  reembolsos:         { title: "Reembolsos",                     sub: "Comprovantes e justificativa" },
  aprovacoes:         { title: "Aprovações e Pagamentos",        sub: "Dono aprova · analista fiscal paga" },
  vendas_dia:         { title: "Fechamento de Caixa",            sub: "Vendas do dia, pagamentos do caixa e conferência" },
  relatorios:         { title: "Central de Relatórios",          sub: "PDF, Word, Excel e CSV por unidade e período" },
};

export const Header: React.FC<HeaderProps> = ({
  userSession,
  currentScreen,
  onOpenMobileMenu,
  onLogout,
  onForceSync,
  onOpenImport,
  isDarkMode = false,
  onToggleTheme,
  onNavigate,
  isCloudConnected = false,
  lastSyncTime = "",
}) => {
  const getAvatarInitials = () => {
    if (!userSession?.name) return "SF";
    const parts = userSession.name.split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return userSession.name.slice(0, 2).toUpperCase();
  };

  const getRoleLabel = () => {
    switch (userSession?.profile) {
      case "dono":      return "Administrador Geral · Acesso Total";
      case "equipe":    return "Equipe Matriz";
      case "admin":     return "Administrador de Marca";
      case "franqueado":return "Franqueado";
      case "operador":  return "Operador";
      default:          return "Usuário";
    }
  };

  const page = screenTitles[currentScreen] || { title: "Teste de Gestão de Franquias", sub: "Operação da rede" };

  return (
    <header
      id="main-topbar"
      className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-[#e8edf5] bg-white px-3 sm:px-5 lg:px-6"
      style={{ boxShadow: "0 1px 3px rgba(15,34,64,0.06)" }}
    >
      {/* Left: mobile trigger + page title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          id="btn-mobile-menu-toggle"
          onClick={onOpenMobileMenu}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#0f2240] hover:bg-[#f0f4fa] lg:hidden flex-shrink-0 cursor-pointer"
          aria-label="Abrir Menu Mobile"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex flex-col min-w-0">
          <span className="text-sm font-black text-[#0f2240] leading-tight tracking-tight truncate">
            {page.title}
          </span>
          <span className="text-[10px] font-medium text-[#6b84a4] leading-none truncate hidden sm:block">
            {page.sub}
          </span>
        </div>
      </div>

      {/* Right: actions */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">

        {/* Assistente de IA: fica aqui no topo, antes de "Nuvem" */}
        <button
          type="button"
          onClick={abrirAgenteIA}
          aria-label="Abrir o assistente de IA"
          title="IA Teste de Gestão de Franquias"
          className="flex h-9 items-center rounded-lg bg-gradient-to-r from-[#2f52c0] to-[#3c63da] px-3 text-xs font-bold text-white shadow-sm hover:brightness-110 cursor-pointer"
        >
          <span className="hidden md:inline">Pergunte à IA</span>
          <span className="md:hidden">Assistente IA</span>
        </button>

        {/* Cloud status */}
        <button
          onClick={onForceSync}
          title={isCloudConnected
            ? `Sincronizado${lastSyncTime ? ` · ${lastSyncTime}` : ""}`
            : "Sincronização pendente — clique para tentar"}
          className={`hidden sm:flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-all cursor-pointer ${
            isCloudConnected
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
          }`}
        >
          {isCloudConnected
            ? <Cloud className="h-3.5 w-3.5" />
            : <RefreshCw className="h-3.5 w-3.5" />}
          <span className="hidden md:inline">
            {isCloudConnected ? "Nuvem" : "Sincronizar"}
          </span>
        </button>

        {/* Manual */}
        {onNavigate && (
          <button
            id="btn-help-instructions"
            onClick={() => onNavigate("instrucoes")}
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-all cursor-pointer ${
              currentScreen === "instrucoes"
                ? "border-[#2563eb] bg-[#eff4ff] text-[#2563eb]"
                : "border-[#e8edf5] bg-white text-[#4b5e7a] hover:bg-[#f0f4fa] hover:text-[#0f2240]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 text-amber-500" />
            <span className="hidden sm:inline">Manual</span>
          </button>
        )}

        {/* Theme toggle */}
        {onToggleTheme && (
          <button
            id="btn-theme-toggle"
            onClick={onToggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e8edf5] bg-white text-[#4b5e7a] hover:bg-[#f0f4fa] transition-colors cursor-pointer"
            title={isDarkMode ? "Modo claro" : "Modo escuro"}
          >
            {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        )}

        {/* Import Base */}
        {onOpenImport && (
          <button
            id="btn-header-import"
            onClick={onOpenImport}
            className="hidden sm:flex items-center gap-1.5 h-9 rounded-lg bg-[#2563eb] px-3 text-xs font-bold text-white hover:bg-[#1d4ed8] transition-colors cursor-pointer"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Importar Base</span>
          </button>
        )}

        {/* Avatar */}
        <div
          id="user-profile-summary"
          className="hidden sm:flex items-center gap-2 rounded-lg border border-[#e8edf5] bg-[#f8fafd] px-2.5 py-1.5"
        >
          <div
            id="avatar-user"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#dbeafe] font-extrabold text-[#1d4ed8] text-[11px] border border-[#bfdbfe]"
            title={userSession?.name || "Usuário"}
          >
            {getAvatarInitials()}
          </div>
          <div className="leading-tight max-w-[120px]">
            <p className="truncate text-xs font-extrabold text-[#0f2240]">{userSession?.name || "Usuário"}</p>
            <p className="truncate text-[10px] text-[#6b84a4]">{getRoleLabel()}</p>
          </div>
        </div>

        {/* Mobile avatar */}
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#dbeafe] font-extrabold text-[#1d4ed8] text-[11px] border border-[#bfdbfe] sm:hidden"
          title={userSession?.name || "Usuário"}
        >
          {getAvatarInitials()}
        </div>

        {/* Logout */}
        <button
          id="btn-logout"
          onClick={onLogout}
          className="flex items-center gap-1 rounded-lg border border-[#e8edf5] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0f2240] hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors cursor-pointer"
          title="Encerrar sessão"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sair</span>
        </button>
      </div>
    </header>
  );
};
