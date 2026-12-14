import React, { useState } from "react";
import toast from "react-hot-toast";
import { FileText, Paperclip, Sparkles, X } from "lucide-react";
import { abrirAnexoAPI, enviarAnexoAPI, lerDocumentoIA } from "../../api";
import { lerTextoBoleto, type LeituraBoleto } from "../../utils/leituraBoleto";
import { textoDoPdf } from "../../utils/textoPdf";

export interface AnexoRef { id: string; nome: string; tipo: string; tamanho: number }

interface Props {
  anexos: AnexoRef[];
  onChange: (anexos: AnexoRef[]) => void;
  /** Unidade dona do arquivo (obrigatória para enviar). */
  tenantId?: string;
  /** Lê boleto/nota ao anexar e devolve o que achou (para preencher o formulário). */
  onLeitura?: (l: LeituraBoleto) => void;
  rotulo?: string;
}

/** Anexar boleto, nota ou comprovante (foto ou PDF), abrir e tirar; lê o boleto em PDF sozinho. */
export const Anexos: React.FC<Props> = ({ anexos, onChange, tenantId, onLeitura, rotulo = "Anexos (boleto, nota, comprovante)" }) => {
  const [enviando, setEnviando] = useState(false);
  const [lendo, setLendo] = useState(false);
  const escolher = async (files: FileList | null) => {
    if (!files?.length) return;
    if (!tenantId) { toast.error("Escolha a unidade antes de anexar."); return; }
    setEnviando(true);
    const novos: AnexoRef[] = [];
    try {
      for (const f of Array.from(files).slice(0, 5)) {
        novos.push(await enviarAnexoAPI(f, tenantId));
        if (onLeitura && (f.type === "application/pdf" || /\.pdf$/i.test(f.name))) {
          setLendo(true);
          try {
            const texto = await textoDoPdf(f);
            let l = lerTextoBoleto(texto);
            // Se faltou algo, a IA (quando ligada) tenta completar pelo texto do documento.
            if ((!l.favorecido || !l.valor || !l.vencimento) && texto.trim().length > 30) {
              try {
                const ia = await lerDocumentoIA(texto.slice(0, 8000));
                l = { ...l, favorecido: l.favorecido || ia.favorecido || undefined, descricao: ia.descricao || l.descricao, valor: l.valor || ia.valor || undefined, vencimento: l.vencimento || ia.vencimento || undefined, avisos: [...l.avisos, ...(ia.favorecido || ia.valor ? ["Completado pela IA: confira."] : [])] };
              } catch { /* IA desligada ou sem resposta: fica o que foi lido */ }
            }
            onLeitura(l);
          } catch { toast("Não consegui ler o PDF; preencha à mão."); }
          finally { setLendo(false); }
        }
      }
      onChange([...anexos, ...novos]);
      toast.success(`${novos.length} arquivo(s) anexado(s).`);
    } catch (e: any) {
      if (novos.length) onChange([...anexos, ...novos]);
      toast.error(e?.message || "Não foi possível anexar.");
    } finally { setEnviando(false); }
  };
  return (
    <div className="space-y-1.5" aria-label="Anexos">
      <span className="block text-[10px] font-extrabold uppercase text-[#69778c]">{rotulo}</span>
      <div className="flex flex-wrap gap-1.5">
        {anexos.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-[#edf2ff] px-2 py-1 text-[11px] font-semibold text-[#315bc5]">
            <button type="button" onClick={() => void abrirAnexoAPI(a.id).catch((e) => toast.error(e.message))} className="inline-flex items-center gap-1 hover:underline" title="Abrir"><FileText className="h-3 w-3" />{a.nome}</button>
            <button type="button" onClick={() => { if (window.confirm(`Tirar o anexo "${a.nome}" desta conta?`)) onChange(anexos.filter((x) => x.id !== a.id)); }} aria-label={`Tirar ${a.nome}`} className="text-[#94a3b8] hover:text-red-600"><X className="h-3 w-3" /></button>
          </span>
        ))}
      </div>
      <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-[#3c63da] px-3 py-1.5 text-[11px] font-bold text-[#3c63da] ${enviando ? "opacity-50" : ""}`}>
        <Paperclip className="h-3.5 w-3.5" />{enviando ? (lendo ? "Lendo o boleto…" : "Enviando…") : "Anexar foto ou PDF"}
        <input type="file" accept="application/pdf,image/*" multiple disabled={enviando} className="hidden" aria-label="Arquivo para anexar" onChange={(e) => { void escolher(e.target.files); e.target.value = ""; }} />
      </label>
      {onLeitura && <p className="flex items-center gap-1 text-[10px] text-[#69778c]"><Sparkles className="h-3 w-3 text-[#3c63da]" />Boleto em PDF: o sistema lê favorecido, valor e vencimento e preenche para você conferir.</p>}
    </div>
  );
};
