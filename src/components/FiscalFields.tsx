import React, { useState } from "react";
import { Search, RefreshCw, FileText } from "lucide-react";
import toast from "react-hot-toast";
import { FranchiseFiscal } from "../types";
import { apiFetch } from "../api";

export function formatCnpj(v: string) {
  const d = (v || "").replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export interface CnpjLookupResult {
  razaoSocial?: string;
  nomeFantasia?: string;
  cep?: string;
  endereco?: string;
  cidade?: string;
  uf?: string;
  email?: string;
  telefone?: string;
}

interface FiscalFieldsProps {
  value: FranchiseFiscal;
  onChange: (next: FranchiseFiscal) => void;
  /** Recebe endereço, cidade e UF encontrados na Receita para completar o cadastro. */
  onLookup?: (data: CnpjLookupResult) => void;
}

const inputCls =
  "w-full rounded-lg border border-[#dbe3ee] bg-white px-3 py-2 text-xs font-semibold text-[#152238] outline-none focus:border-[#3c63da]";
const labelCls = "block text-[11px] font-extrabold text-[#475569] mb-1";

export const FiscalFields: React.FC<FiscalFieldsProps> = ({ value, onChange, onLookup }) => {
  const [loading, setLoading] = useState(false);
  const set = (patch: Partial<FranchiseFiscal>) => onChange({ ...value, ...patch });
  const digits = (value.cnpj || "").replace(/\D/g, "");

  const lookup = async () => {
    if (digits.length !== 14) {
      toast.error("Digite os 14 números do CNPJ.");
      return;
    }
    setLoading(true);
    try {
      const data: CnpjLookupResult = await apiFetch(`/api/cnpj/${digits}`);
      onChange({
        ...value,
        cnpj: formatCnpj(digits),
        razaoSocial: data.razaoSocial || value.razaoSocial,
        cep: data.cep || value.cep,
        emailXml: value.emailXml || data.email || "",
      });
      onLookup?.(data);
      toast.success("Dados do CNPJ preenchidos pela Receita Federal.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível consultar o CNPJ.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#dbeafe] bg-[#f5f8ff] p-3.5 space-y-3">
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 text-[#3c63da]" />
        <span className="text-xs font-extrabold text-[#152238]">Dados fiscais (para buscar as notas fiscais)</span>
      </div>
      <div>
        <label className={labelCls}>CNPJ da unidade</label>
        <div className="flex gap-2">
          <input
            value={value.cnpj || ""}
            onChange={(e) => set({ cnpj: formatCnpj(e.target.value) })}
            placeholder="00.000.000/0001-00"
            className={`${inputCls} font-mono`}
          />
          <button
            type="button"
            onClick={lookup}
            disabled={loading || digits.length !== 14}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#3c63da] px-3 py-2 text-xs font-bold text-white hover:bg-[#2f52c0] disabled:opacity-50"
          >
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            Buscar na Receita
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className={labelCls}>Razão social</label>
          <input value={value.razaoSocial || ""} onChange={(e) => set({ razaoSocial: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Inscrição estadual</label>
          <input value={value.inscricaoEstadual || ""} onChange={(e) => set({ inscricaoEstadual: e.target.value })} placeholder="Isento, se não tiver" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Inscrição municipal</label>
          <input value={value.inscricaoMunicipal || ""} onChange={(e) => set({ inscricaoMunicipal: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Regime tributário</label>
          <select value={value.regimeTributario || ""} onChange={(e) => set({ regimeTributario: e.target.value as FranchiseFiscal["regimeTributario"] })} className={inputCls}>
            <option value="">Selecione</option>
            <option value="simples">Simples Nacional</option>
            <option value="mei">MEI</option>
            <option value="presumido">Lucro Presumido</option>
            <option value="real">Lucro Real</option>
          </select>
        </div>
        <div>
          <label className={labelCls}>CEP</label>
          <input value={value.cep || ""} onChange={(e) => set({ cep: e.target.value })} placeholder="00000-000" className={inputCls} />
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls}>E-mail que recebe o XML das notas</label>
          <input type="email" value={value.emailXml || ""} onChange={(e) => set({ emailXml: e.target.value })} placeholder="notas@empresa.com.br" className={inputCls} />
        </div>
      </div>
    </div>
  );
};
