import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { CloudUpload, DatabaseBackup, Download, ShieldCheck } from "lucide-react";
import type { CloudState } from "../../types";
import { fazerBackupAgora, listarCopias, montarCopiaSeguranca, situacaoArmazenamento } from "../../api";

export const BACKUP_AUTO_KEY = "gestaofranquias_backup_auto_semanal";
export const BACKUP_ULTIMO_KEY = "gestaofranquias_backup_ultimo_download";

/** Baixa o arquivo de backup (todos os dados de negócio, sem senhas nem chaves) neste computador. */
export function baixarArquivoBackup(state: CloudState) {
  const blob = new Blob([montarCopiaSeguranca(state)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `backup-franquias-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  try { localStorage.setItem(BACKUP_ULTIMO_KEY, new Date().toISOString()); } catch {}
}

const quando = (iso?: string | null) => { if (!iso) return "nunca"; const d = new Date(iso); return isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); };

/** Página de Backup: tudo sobre não perder dados num lugar só. */
export const BackupScreen: React.FC<{ state: CloudState | null; protecaoDados: React.ReactNode; restaurarCopia: React.ReactNode }> = ({ state, protecaoDados, restaurarCopia }) => {
  const [ultimaNuvem, setUltimaNuvem] = useState<string | null>(null);
  const [qtd, setQtd] = useState<number | null>(null);
  const [fazendo, setFazendo] = useState(false);
  const [auto, setAuto] = useState(() => { try { return localStorage.getItem(BACKUP_AUTO_KEY) === "1"; } catch { return false; } });
  const [ultimoArquivo, setUltimoArquivo] = useState(() => { try { return localStorage.getItem(BACKUP_ULTIMO_KEY); } catch { return null; } });
  const [chave, setChave] = useState(0);
  const permanente = situacaoArmazenamento().permanente;

  useEffect(() => { listarCopias().then((l) => { setQtd(l.length); setUltimaNuvem(l[0]?.criadaEm || null); }).catch(() => setQtd(null)); }, [chave]);

  const agora = async () => {
    setFazendo(true);
    try { const r = await fazerBackupAgora(); setUltimaNuvem(r.criadaEm); setChave((k) => k + 1); toast.success("Backup guardado no servidor. Ele aparece na lista abaixo."); }
    catch (e: any) { toast.error(e?.message || "Não foi possível fazer o backup agora.", { duration: 10000 }); }
    finally { setFazendo(false); }
  };
  const baixar = () => { if (!state) { toast.error("Os dados ainda estão carregando."); return; } baixarArquivoBackup(state); setUltimoArquivo(new Date().toISOString()); toast.success("Backup baixado neste computador. Guarde o arquivo."); };
  const alternarAuto = (v: boolean) => { setAuto(v); try { localStorage.setItem(BACKUP_AUTO_KEY, v ? "1" : "0"); } catch {} if (v) toast.success("Toda semana, ao entrar no sistema, um backup é baixado neste computador."); };

  const card = "rounded-2xl border border-[#e5eaf1] bg-white p-4";
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-[#2563eb]">Configurações</p>
        <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#0f2240]"><DatabaseBackup className="h-5 w-5" /> Backup</h2>
        <p className="mt-1 text-sm text-[#4b5e7a]">Tudo o que você lança fica guardado no servidor. Aqui você faz backup na hora, guarda uma cópia no seu computador e devolve o que sumiu — sem apagar nada do que existe.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${card} ${permanente ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Armazenamento</p>
          <p className={`mt-1 flex items-center gap-1.5 text-sm font-extrabold ${permanente ? "text-emerald-700" : "text-red-700"}`}><ShieldCheck className="h-4 w-4" />{permanente ? "Permanente — não se perde nas atualizações" : "NÃO permanente — veja o aviso abaixo"}</p>
        </div>
        <div className={card}>
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Último backup no servidor</p>
          <p className="mt-1 text-sm font-extrabold text-[#152238]">{quando(ultimaNuvem)}</p>
          <p className="text-[11px] text-[#69778c]">{qtd === null ? "…" : `${qtd} cópia(s) guardada(s): 1 por dia (30 dias) + antes de cada exclusão`}</p>
        </div>
        <div className={card}>
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#69778c]">Último backup neste computador</p>
          <p className="mt-1 text-sm font-extrabold text-[#152238]">{quando(ultimoArquivo)}</p>
        </div>
      </div>

      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <button type="button" disabled={fazendo} onClick={() => void agora()} className="inline-flex items-center gap-1.5 rounded-xl bg-[#3c63da] px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50"><CloudUpload className="h-4 w-4" />{fazendo ? "Guardando…" : "Fazer backup"}</button>
        <button type="button" onClick={baixar} className="inline-flex items-center gap-1.5 rounded-xl border border-[#3c63da] bg-white px-4 py-2.5 text-xs font-extrabold text-[#3c63da]"><Download className="h-4 w-4" />Baixar backup neste computador</button>
        <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-[#4b5e7a]"><input type="checkbox" checked={auto} onChange={(e) => alternarAuto(e.target.checked)} />Baixar um backup automático toda semana neste computador</label>
      </div>

      <div>{protecaoDados}</div>
      <div key={chave}>{restaurarCopia}</div>

      <div className={`${card} text-xs text-[#4b5e7a]`}>
        <p className="mb-1 text-sm font-extrabold text-[#152238]">Como o sistema protege o que você faz</p>
        <ul className="list-disc space-y-0.5 pl-5">
          <li>Cópia automática todo dia no servidor (30 dias) e outra antes de qualquer exclusão.</li>
          <li>Se salvar falhar (internet ou servidor), a alteração fica guardada no aparelho e é salva sozinha depois.</li>
          <li>Uma tela aberta com dados antigos não desfaz o que outra pessoa ou outra tela salvou (baixas, exclusões, perfis).</li>
          <li>Restaurar só devolve o que está faltando: nunca apaga nem troca o que existe, e não traz de volta o que você excluiu de propósito.</li>
        </ul>
      </div>
    </div>
  );
};
