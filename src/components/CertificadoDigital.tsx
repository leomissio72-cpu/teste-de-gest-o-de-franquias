import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, KeyRound, Upload } from "lucide-react";
import toast from "react-hot-toast";
import type { FranchiseUnit, UserSession } from "../types";
import { apiPost } from "../api";

interface CertResumo { titular: string; validade?: string; ultimaConsulta?: string; ultimaMensagem?: string }

interface Props {
  /** Unidades que aparecem no quadro (quem chama já filtra pelo escopo). */
  unidades: FranchiseUnit[];
  userSession: UserSession | null;
  vault?: string;
  /** Começa aberto; se omitido, abre sozinho quando falta certificado em alguma unidade. */
  abertoInicial?: boolean;
  titulo?: string;
  onAtualizado?: (certificados: Record<string, CertResumo>) => void;
}

const ADMIN = ["dono", "equipe", "admin"];

/**
 * Envio do certificado digital A1 (.pfx/.p12) de cada unidade.
 * Usado no topo de Notas Fiscais e no cadastro da unidade em Configurações.
 */
export const CertificadoDigital: React.FC<Props> = ({ unidades, userSession, vault, abertoInicial, titulo = "Certificado digital A1 das unidades", onAtualizado }) => {
  const [certificados, setCertificados] = useState<Record<string, CertResumo>>({});
  const [carregado, setCarregado] = useState(false);
  const [aberto, setAberto] = useState<boolean | null>(abertoInicial ?? null);
  const [arquivo, setArquivo] = useState<Record<string, File | null>>({});
  const [senha, setSenha] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);

  const perfil = String(userSession?.profile || "");
  const podeGerir = (u: FranchiseUnit) => ADMIN.includes(perfil) || (perfil === "franqueado" && String(userSession?.tenant || "") === u.id);

  const atualizar = useCallback(async () => {
    try {
      const r = await apiPost("/api/nfe/sefaz/status", { vault });
      setCertificados(r?.certificados || {});
    } catch {} finally { setCarregado(true); }
  }, [vault]);
  useEffect(() => { void atualizar(); }, [atualizar]);

  const faltam = unidades.filter((u) => !certificados[u.id]).length;
  const estaAberto = aberto ?? (carregado && faltam > 0);

  const enviar = async (u: FranchiseUnit) => {
    const f = arquivo[u.id];
    if (!f) { toast.error("Escolha o arquivo .pfx do certificado."); return; }
    if (!senha[u.id]) { toast.error("Digite a senha do certificado."); return; }
    setEnviando(u.id);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let bin = "";
      bytes.forEach((b) => { bin += String.fromCharCode(b); });
      const r = await apiPost("/api/nfe/certificado", { unitId: u.id, pfxBase64: btoa(bin), senha: senha[u.id] });
      setCertificados(r.certificados || {});
      onAtualizado?.(r.certificados || {});
      setArquivo((p) => ({ ...p, [u.id]: null }));
      setSenha((p) => ({ ...p, [u.id]: "" }));
      setErro((p) => ({ ...p, [u.id]: "" }));
      toast.success(`Certificado de ${u.name} guardado.`);
      if (r.aviso) toast(r.aviso, { duration: 9000, icon: "⚠️" });
    } catch (err: any) {
      const msg = err?.message || "Não foi possível enviar o certificado.";
      setErro((p) => ({ ...p, [u.id]: msg }));
      toast.error(msg);
    } finally {
      setEnviando(null);
    }
  };

  const remover = async (u: FranchiseUnit) => {
    if (!window.confirm(`Remover o certificado de ${u.name}?`)) return;
    try {
      const r = await apiPost(`/api/nfe/certificado/${encodeURIComponent(u.id)}`, {}, "DELETE");
      setCertificados(r.certificados || {});
      onAtualizado?.(r.certificados || {});
      toast.success("Certificado removido.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível remover.");
    }
  };

  if (!unidades.length) return null;

  return (
    <div id="certificado-digital" className="rounded-2xl border-2 border-[#3c63da]/30 bg-white shadow-xs">
      <button type="button" onClick={() => setAberto(!estaAberto)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
        <span className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3c63da]/10 text-[#3c63da]"><KeyRound className="h-4 w-4" /></span>
          <span>
            <b className="block text-sm text-[#152238]">{titulo}</b>
            <span className="text-[11px] text-[#69778c]">
              {!carregado ? "Carregando…" : faltam ? `Falta enviar em ${faltam} de ${unidades.length} unidade${unidades.length === 1 ? "" : "s"} · arquivo .pfx ou .p12 + senha` : `✓ Todas as ${unidades.length} unidades com certificado`}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-1 text-[11px] font-bold text-[#3c63da]">{estaAberto ? <>Fechar <ChevronUp className="h-4 w-4" /></> : <>{faltam ? "Enviar certificado" : "Ver / trocar"} <ChevronDown className="h-4 w-4" /></>}</span>
      </button>
      {estaAberto && (
        <div className="space-y-2 border-t border-[#eef2f8] px-4 pb-4 pt-3">
          <p className="text-[11px] text-[#69778c]">É o certificado <b>A1</b> da empresa (arquivo <b>.pfx</b> ou <b>.p12</b>) e a senha dele; quem costuma ter é o contador. Certificado A3 (cartão ou token USB) não serve. Cada unidade usa o próprio certificado.</p>
          <div className="divide-y divide-[#f0f4fb] rounded-xl border border-[#eef2f8]">
            {unidades.map((u) => {
              const c = certificados[u.id];
              const vencido = c?.validade && Date.parse(c.validade) < Date.now();
              return (
                <div key={u.id} className="flex flex-col gap-2 px-3 py-3 text-xs lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <b className="text-[#152238]">{u.name}</b>
                    <span className="ml-2 font-mono text-[10px] text-[#8ea1be]">{u.fiscal?.cnpj || "CNPJ não cadastrado"}</span>
                    <span className="block text-[10px]">
                      {c ? <span className={vencido ? "font-bold text-red-700" : "font-bold text-emerald-700"}>{vencido ? "Vencido" : "✓ Certificado enviado"} · {c.titular} · válido até {c.validade ? new Date(c.validade).toLocaleDateString("pt-BR") : "—"}</span>
                        : <span className="font-bold text-amber-700">Sem certificado</span>}
                    </span>
                  </div>
                  {podeGerir(u) ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#c4d3f0] bg-[#f8faff] px-3 py-1.5 text-[11px] font-bold text-[#3c63da] hover:bg-[#eff4ff]">
                        <Upload className="h-3.5 w-3.5" />
                        <span className="max-w-[160px] truncate">{arquivo[u.id]?.name || (c ? "Trocar arquivo .pfx" : "Escolher arquivo .pfx")}</span>
                        <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0] || null; setErro((p) => ({ ...p, [u.id]: f && !/\.(pfx|p12)$/i.test(f.name) ? "Esse arquivo não parece um certificado: escolha o arquivo .pfx ou .p12." : "" })); setArquivo({ ...arquivo, [u.id]: f }); e.target.value = ""; }} aria-label={`Arquivo do certificado de ${u.name}`} />
                      </label>
                      <input type="password" value={senha[u.id] || ""} onChange={(e) => setSenha({ ...senha, [u.id]: e.target.value })} placeholder="Senha do certificado" className="w-44 rounded-lg border border-[#dce4f0] px-3 py-1.5 text-xs" autoComplete="new-password" aria-label={`Senha do certificado de ${u.name}`} />
                      <button type="button" onClick={() => enviar(u)} disabled={enviando === u.id || !arquivo[u.id]} className="rounded-lg bg-[#3c63da] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#2f52c0] disabled:opacity-50">{enviando === u.id ? "Enviando…" : "Enviar certificado"}</button>
                      {erro[u.id] && <p className="basis-full rounded-lg bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-800" role="alert">{erro[u.id]}</p>}
                      {c && <button type="button" onClick={() => remover(u)} className="text-[10px] font-bold text-red-600 hover:underline">Remover</button>}
                    </div>
                  ) : <span className="text-[10px] text-[#94a3b8]">Só o administrador ou o franqueado da unidade envia</span>}
                </div>
              );
            })}
          </div>
          <p className="text-[10px] text-[#8ea1be]">O certificado e a senha ficam cifrados no servidor e nunca voltam para a tela.</p>
        </div>
      )}
    </div>
  );
};
