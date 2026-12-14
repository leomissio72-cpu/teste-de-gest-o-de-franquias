import React, { useState, useEffect, useRef } from "react";
import { Employee,
  ScreenType,
  FranchiseUnit,
  Business,
  ManualEntry,
  VTConfig,
  BillItem,
  UserSession,
  IntercompanyRule,
  NotaFiscal,
  RestauranteParams,
  SystemSettings,
} from "../../types";
import { RpScreen } from "./RpScreen";
import { ConciliationScreen } from "./ConciliationScreen";
import { LancamentosScreen } from "./LancamentosScreen";
import { escopoAtual } from "../../utils/escopo";
import { VtScreen } from "./VtScreen";
import { DreScreen } from "./DreScreen";
import { RelatorioDespesasScreen } from "./RelatorioDespesasScreen";
import {
  CreditCard,
  Cog,
  ArrowLeftRight,
  FilePenLine,
  FileSpreadsheet,
  CalendarDays,
  Layers,
  ChevronRight,
  Building2,
  TrendingUp,
  FileText,
} from "lucide-react";

export type PagamentoSubTab = "rp" | "conciliation" | "lancamentos" | "vt" | "dre" | "relatorio";

interface PagamentosDespesasScreenProps {
  currentTenantId: string;
  podeVerUnidadeVt: (id: string) => boolean;
  currentBusinessId?: string;
  userSession: UserSession;
  franchises: FranchiseUnit[];
  businesses: Business[];
  manualEntries: ManualEntry[];
  /** Lançamentos como os indicadores enxergam (com contas em aberto); usado no DRE. */
  lancamentosIndicadores?: ManualEntry[];
  intercompanyRules?: IntercompanyRule[];
  bills: BillItem[];
  onCreateEntry: (entry: Partial<ManualEntry>) => Promise<void>;
  onCreateEntriesBulk: (entries: Array<Partial<ManualEntry>>) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onUpdateEntry: (id: string, patch: Partial<ManualEntry>) => Promise<void>;
  onSaveBills: (bills: BillItem[]) => Promise<void>;
  contasReceber?: any[];
  onReceberConciliado?: (id: string, data: string, valor: number) => Promise<void>;
  onReabrirReceber?: (id: string) => Promise<void>;
  vtConfigs: Record<string, VTConfig>;
  /** Cadastro de funcionários (todas as unidades). */
  employees?: Employee[];
  onSaveVtConfig: (tenantId: string, config: VTConfig) => Promise<void>;
  onNavigate: (screen: ScreenType) => void;
  initialTab?: PagamentoSubTab;
  /** false: as abas viraram páginas do menu lateral; a barra de abas some (o conteúdo é o mesmo). */
  mostrarAbas?: boolean;
  dreParams?: Record<string, any>;
  royalties?: Record<string, number>;
  onSaveDreParams?: (tenantId: string, params: any) => Promise<void>;
  onSelectTenant?: (tenantId: string) => void;
  onSelectBusiness?: (bizId: string) => void;
  notas?: NotaFiscal[];
  onSaveNotas?: (notas: NotaFiscal[]) => Promise<void>;
  restauranteParams?: Record<string, RestauranteParams>;
  onSaveRestauranteParams?: (tenantId: string, params: RestauranteParams) => Promise<void>;
  systemSettings?: SystemSettings;
}

export const PagamentosDespesasScreen: React.FC<PagamentosDespesasScreenProps> = ({
  contasReceber,
  onReceberConciliado,
  onReabrirReceber,
  currentTenantId,
  currentBusinessId,
  podeVerUnidadeVt,
  userSession,
  franchises,
  businesses,
  manualEntries,
  lancamentosIndicadores,
  intercompanyRules = [],
  bills,
  onCreateEntry,
  onCreateEntriesBulk,
  onDeleteEntry,
  onUpdateEntry,
  onSaveBills,
  vtConfigs,
  employees,
  onSaveVtConfig,
  onNavigate,
  initialTab = "rp",
  mostrarAbas = true,
  dreParams = {},
  royalties = {},
  onSaveDreParams,
  onSelectTenant,
  onSelectBusiness,
  notas = [],
  onSaveNotas,
  restauranteParams,
  onSaveRestauranteParams,
  systemSettings,
}) => {
  // Atalho vindo de outra tela (ex.: alerta de vencimentos no Início) abre direto o relatório.
  const abrirRelatorio = useRef((() => { try { return Boolean(sessionStorage.getItem("abrir_relatorio_despesas")); } catch { return false; } })());
  const [activeTab, setActiveTab] = useState<PagamentoSubTab>(abrirRelatorio.current ? "relatorio" : initialTab);

  // Só troca de aba quando a aba pedida pelo menu muda de fato (o valor inicial já veio no useState).
  const abaPedidaAnterior = useRef(initialTab);
  useEffect(() => {
    if (abaPedidaAnterior.current === initialTab) return;
    abaPedidaAnterior.current = initialTab;
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const escopoVt = escopoAtual(currentTenantId, currentBusinessId, franchises, id => businesses.find(b => b.id === id)?.name);
  const unidadesVt = escopoVt.unidades.filter(u => podeVerUnidadeVt(u.id));

  const tabs: {
    id: PagamentoSubTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "rp",
      label: "Rotinas",
      subtitle: "Contas a pagar & vencimentos",
      icon: <Cog className="h-4 w-4" />,
    },
    {
      id: "conciliation",
      label: "Conciliação Bancária",
      subtitle: "Extrato OFX & conciliação",
      icon: <ArrowLeftRight className="h-4 w-4" />,
    },
    {
      id: "lancamentos",
      label: "Lançamentos",
      subtitle: "Entradas e despesas manuais",
      icon: <FilePenLine className="h-4 w-4" />,
    },
    {
      id: "vt",
      label: "VT",
      subtitle: "Vale Transporte & CLT 6%",
      icon: <FileSpreadsheet className="h-4 w-4" />,
    },
    {
      id: "dre",
      label: "DRE",
      subtitle: "Demonstrativo de Resultado do Exercício",
      icon: <TrendingUp className="h-4 w-4" />,
    },
    {
      id: "relatorio",
      label: "Relatório de Despesas",
      subtitle: "Vencidas, a vencer e pagas · Excel, CSV, impressão e WhatsApp",
      icon: <FileText className="h-4 w-4" />,
    },
  ];

  return (
    <div className="space-y-3.5 animate-in fade-in duration-150">
      {/* Top Banner & Module Header */}
      {mostrarAbas && <div className="rounded-2xl border border-[#e5eaf1] bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3c63da]/10 text-[#3c63da]">
                <CreditCard className="h-4.5 w-4.5" />
              </div>
              <h2 className="text-lg font-extrabold tracking-tight text-[#152238]">
                Pagamentos / Despesas
              </h2>
            </div>

            {/* Inline Screen Switcher Buttons */}
            <div className="flex flex-wrap items-center gap-1 bg-[#f8faff] p-1 rounded-xl border border-[#e5eaf1]">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (onNavigate) onNavigate(tab.id === "relatorio" ? "relatorio_despesas" : tab.id);
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#3c63da] text-white shadow-xs"
                        : "text-[#526078] hover:text-[#152238] hover:bg-white"
                    }`}
                    title={tab.subtitle}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

        </div>
      </div>}

      {/* Screen Container */}
      <div className="transition-all duration-150">
        {activeTab === "rp" && (
          <RpScreen
            currentTenantId={currentTenantId}
            currentBusinessId={currentBusinessId}
            franchises={franchises}
            businesses={businesses}
            bills={bills}
            onSaveBills={onSaveBills}
            onNavigate={onNavigate}
            usuarioNome={userSession?.name}
          />
        )}

        {activeTab === "conciliation" && (
          <ConciliationScreen
            key={JSON.stringify([currentBusinessId, currentTenantId])}
            currentTenantId={currentTenantId}
            currentBusinessId={currentBusinessId}
            manualEntries={manualEntries}
            intercompanyRules={intercompanyRules}
            userSession={userSession}
            onNavigate={onNavigate}
            onImportEntries={onCreateEntriesBulk}
            onUpdateEntry={onUpdateEntry}
            onDeleteEntry={onDeleteEntry}
            bills={bills}
            onSaveBills={onSaveBills}
            contasReceber={contasReceber}
            onReceberConciliado={onReceberConciliado}
            onReabrirReceber={onReabrirReceber}
            onCreateEntry={onCreateEntry}
            franchises={franchises}
            onSelectTenant={onSelectTenant}
            onSelectBusiness={onSelectBusiness}
          />
        )}

        {activeTab === "lancamentos" && (
          <LancamentosScreen
            key={JSON.stringify([currentBusinessId, currentTenantId])}
            currentTenantId={currentTenantId}
            currentBusinessId={currentBusinessId}
            franchises={franchises}
            businesses={businesses}
            manualEntries={manualEntries}
            onCreateEntry={onCreateEntry}
            onUpdateEntry={onUpdateEntry}
            onDeleteEntry={onDeleteEntry}
            onNavigate={onNavigate}
          />
        )}

        {activeTab === "vt" && (
          <div className="space-y-5">
            {!escopoVt.unidade && <h2 className="text-sm font-bold">Vale Transporte · {escopoVt.rotulo}</h2>}
            {!unidadesVt.length && <p>Nenhuma unidade disponível neste filtro.</p>}
            {unidadesVt.map(unidade => (
              <section key={unidade.id}>
                {!escopoVt.unidade && <h3 className="px-4 pt-3 font-semibold">{unidade.name}</h3>}
                <VtScreen
            currentTenantId={unidade.id}
            vtConfigs={vtConfigs}
            onSaveVtConfig={onSaveVtConfig}
            onNavigate={onNavigate}
            userSession={userSession}
            manualEntries={manualEntries}
            onCreateEntry={onCreateEntry}
            registeredEmployees={employees || []}
            unitName={unidade.name}
          />
              </section>
            ))}
          </div>
        )}

        {activeTab === "relatorio" && (
          <RelatorioDespesasScreen currentTenantId={currentTenantId} currentBusinessId={currentBusinessId} businesses={businesses} franchises={franchises} bills={bills} manualEntries={manualEntries} onSaveBills={onSaveBills} />
        )}

        {activeTab === "dre" && (
          <DreScreen
            currentTenantId={currentTenantId}
            franchises={franchises}
            businesses={businesses}
            dreParams={dreParams}
            royalties={royalties}
            onNavigate={onNavigate}
            onSelectTenant={onSelectTenant || (() => {})}
            onSaveParams={onSaveDreParams || (async () => {})}
            userSession={userSession}
            currentBusinessId={currentBusinessId || "all"}
            onSelectBusiness={onSelectBusiness || (() => {})}
            bills={bills}
            manualEntries={lancamentosIndicadores || manualEntries || []}
            intercompanyRules={intercompanyRules || []}
            restauranteParams={restauranteParams}
            onSaveRestauranteParams={onSaveRestauranteParams}
          />
        )}

      </div>
    </div>
  );
};
