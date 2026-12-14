import React, { useRef, useState } from "react";
import { AlertTriangle, Download, ShieldCheck, Upload, X } from "lucide-react";
import toast from "react-hot-toast";
import type { CloudState } from "../types";
import { fazerBackupAgora, montarCopiaSeguranca, restaurarCopiaSeguranca, situacaoArmazenamento } from "../api";

interface Props {
  state: CloudState | null;
  onRestaurado: (state: CloudState) => void;
  /** "aviso": só aparece quando há risco (topo da tela). "painel": sempre visível (Configurações). */
  modo: "aviso" | "painel";
  podeRestaurar: boolean;
  mostrarBackupServidor?: boolean;
}

const PASSOS_VERCEL = [
  "Entre em vercel.com e abra o projeto do sistema.",
  "Clique em Storage → Create Database → Blob → dê um nome e crie.",
  "Na tela do Blob criado, clique em Connect Project e escolha este projeto (marque Production, Preview e Development).",
  "Vá em Deployments, nos três pontinhos do último deploy clique em Redeploy.",
  "Pronto: entre no sistema como Administrador Geral uma vez. Os dados que já estão no Firebase são copiados sozinhos para o Blob (nada se perde), o backup diário passa a ficar no Blob e este aviso some.",
];

export const ProtecaoDados: React.FC<Props> = ({ state, onRestaurado, modo, podeRestaurar, mostrarBackupServidor = true }) => {
  const [fechado, setFechado] = useState(false);
  const [fazendoBackup, setFazendoBackup] = useState(false);
  const [restaurando, setRestaurando] = useState(false);
  const [verPassos, setVerPassos] = useState(modo === "painel");
  const arquivoRef = useRef<HTMLInputElement>(null);
  const situacao = situacaoArmazenamento();
  const emRisco = !situacao.permanente;

  if (modo === "aviso" && (!emRisco || fechado)) return null;

  const fazerBackup = async () => {
    setFazendoBackup(true);
    try {
      await fazerBackupAgora();
      toast.success("Backup salvo no servidor.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível salvar o backup.");
    } finally {
      setFazendoBackup(false);
    }
  };

  const baixar = () => {
    if (!state) { toast.error("Os dados ainda estão carregando."); return; }
    const blob = new Blob([montarCopiaSeguranca(state)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `copia-seguranca-franquias-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    toast.success("Cópia de segurança baixada. Guarde o arquivo em local seguro.");
  };

  const restaurar = async (file?: File | null) => {
    if (!file) return;
    if (!window.confirm("Restaurar este arquivo de backup? Só volta o que está faltando no sistema; nada do que existe hoje é apagado ou trocado, e o que você excluiu de propósito depois do backup não volta.")) return;
    setRestaurando(true);
    try {
      const novo = await restaurarCopiaSeguranca(await file.text());
      onRestaurado(novo);
      toast.success("Backup restaurado: o que faltava voltou.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível restaurar a cópia.");
    } finally {
      setRestaurando(false);
      if (arquivoRef.current) arquivoRef.current.value = "";
    }
  };

  const cor = emRisco ? "border-red-200 bg-red-50 text-red-900" : "border-emerald-200 bg-emerald-50 text-emerald-900";
  return (
    <div className={`rounded-2xl border p-4 text-xs ${cor} ${modo === "aviso" ? "mb-4" : ""}`} role={emRisco ? "alert" : undefined}>
      <div className="flex flex-wrap items-start gap-3">
        {emRisco ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" /> : <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-extrabold">{emRisco ? "Seus dados não estão em armazenamento permanente" : "Dados em armazenamento permanente"}</p>
          {emRisco ? (
            situacao.nuvem ? (
              <div className="space-y-1">
                <p>
                  A gravação dos dados na nuvem (Firebase) está com problema agora. <b>O sistema continua funcionando</b>: o que for lançado fica
                  guardado no servidor e na cópia do navegador e é juntado à nuvem sozinho quando ela voltar, sem apagar nada.
                  Por precaução, baixe uma cópia de segurança.
                </p>
                {situacao.nuvem.erro && <p className="rounded-lg bg-white/70 px-2 py-1 font-mono text-[10px] text-red-800">Motivo: {situacao.nuvem.erro}{situacao.nuvem.login && situacao.nuvem.login !== "ok" ? ` · ${situacao.nuvem.login}` : ""}</p>}
              </div>
            ) : (
            <p>
              A cada atualização do site o servidor volta a uma cópia antiga e o sistema depende da cópia gratuita do Firebase
              {situacao.copiaFirebasePausada ? <b>, que está pausada agora porque o limite diário gratuito acabou</b> : ""}.
              Isso pode apagar o que foi lançado. Conecte o armazenamento permanente da Vercel (passos abaixo) e, enquanto isso, baixe uma cópia de segurança.
            </p>
            )
          ) : (
            <p>Os dados ficam guardados no servidor e não se perdem nas atualizações. Mesmo assim, baixe uma cópia de segurança de tempos em tempos.</p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {modo === "painel" && podeRestaurar && mostrarBackupServidor && !emRisco && (
              <button type="button" disabled={fazendoBackup} onClick={fazerBackup} className="rounded-xl bg-[#3c63da] px-3 py-2 font-bold text-white disabled:opacity-50">
                {fazendoBackup ? "Salvando…" : "Fazer backup"}
              </button>
            )}
            <button type="button" onClick={baixar} className="flex items-center gap-1.5 rounded-xl bg-[#3c63da] px-3 py-2 font-bold text-white hover:bg-[#2f52c0]"><Download className="h-3.5 w-3.5" /> Baixar cópia de segurança</button>
            {podeRestaurar && (
              <>
                <input ref={arquivoRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => restaurar(e.target.files?.[0])} aria-label="Arquivo da cópia de segurança" />
                <button type="button" disabled={restaurando} onClick={() => arquivoRef.current?.click()} className="flex items-center gap-1.5 rounded-xl border border-current px-3 py-2 font-bold disabled:opacity-50"><Upload className="h-3.5 w-3.5" /> {restaurando ? "Restaurando..." : "Restaurar cópia"}</button>
              </>
            )}
            {emRisco && !situacao.nuvem && <button type="button" onClick={() => setVerPassos(!verPassos)} className="font-bold underline">{verPassos ? "Esconder passos" : "Como conectar o armazenamento permanente"}</button>}
          </div>
          {emRisco && !situacao.nuvem && verPassos && (
            <ol className="mt-2 list-decimal space-y-0.5 pl-5">
              {PASSOS_VERCEL.map((p) => <li key={p}>{p}</li>)}
            </ol>
          )}
        </div>
        {modo === "aviso" && <button type="button" onClick={() => setFechado(true)} aria-label="Fechar aviso" className="opacity-60 hover:opacity-100"><X className="h-4 w-4" /></button>}
      </div>
    </div>
  );
};
