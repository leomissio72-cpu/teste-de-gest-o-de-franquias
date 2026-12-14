import React from "react";
import toast from "react-hot-toast";
import { Eye, PencilLine } from "lucide-react";
import type { NivelPagina } from "../utils/perfisCustom";

/** Botões que excluem (bloqueados nos níveis Ver e Editar). */
const TEXTO_EXCLUIR = /\b(excluir|apagar|remover|deletar)\b/i;
/**
 * Botões que alteram dados (bloqueados no nível Ver). Filtros, abas, exportar e imprimir continuam livres.
 * Aprovar, recusar e pagar pedidos seguem os papéis Aprovador e Pagador do perfil (não o nível da página).
 */
const TEXTO_ALTERAR = /^[+\s]*(salvar|novo|nova|adicionar|cadastrar|incluir|lançar|lancar|registrar|editar|alterar|importar|confirmar|dar baixa|conciliar|desfazer|duplicar|clonar|reabrir|criar|aplicar|gravar|marcar como|enviar comprovante|vincular)/i;
const ICONE_EXCLUIR = /lucide-trash/;
const ICONE_ALTERAR = /lucide-(pencil|plus|save|square-pen|pen\b|pen-line|file-up|upload)/;

export function acaoBloqueada(botao: { texto: string; icones: string }, nivel: NivelPagina | null): "excluir" | "alterar" | null {
  if (!nivel || nivel === "total") return null;
  const texto = botao.texto.trim();
  const exclui = TEXTO_EXCLUIR.test(texto) || ICONE_EXCLUIR.test(botao.icones);
  if (exclui) return "excluir";
  if (nivel === "ver" && (TEXTO_ALTERAR.test(texto) || ICONE_ALTERAR.test(botao.icones))) return "alterar";
  return null;
}

/**
 * Aplica o nível da página do perfil personalizado na tela: Ver = só consulta; Editar = não exclui.
 * O servidor confere de novo (esta camada é para a pessoa entender na hora, não a única proteção).
 */
export const ModoAcesso: React.FC<{ nivel: NivelPagina | null; children: React.ReactNode }> = ({ nivel, children }) => {
  if (!nivel || nivel === "total" || nivel === "sem") return <>{children}</>;
  const aoClicar = (e: React.MouseEvent) => {
    const botao = (e.target as HTMLElement).closest("button, [role='button'], a[href], input[type='submit']") as HTMLElement | null;
    if (!botao) return;
    const texto = `${botao.getAttribute("aria-label") || ""} ${botao.getAttribute("title") || ""} ${botao.textContent || ""}`;
    const icones = Array.from(botao.querySelectorAll("svg")).map((s) => s.getAttribute("class") || "").join(" ");
    const bloqueio = acaoBloqueada({ texto: botao.textContent?.trim() ? botao.textContent : texto, icones }, nivel);
    if (!bloqueio) return;
    e.preventDefault(); e.stopPropagation();
    toast.error(bloqueio === "excluir" ? "Seu perfil pode editar, mas não excluir nesta página (nível Editar)." : "Seu perfil só pode ver esta página (nível Ver).", { id: "modo-acesso" });
  };
  const aoEnviar = (e: React.FormEvent) => {
    if (nivel !== "ver") return;
    e.preventDefault(); e.stopPropagation();
    toast.error("Seu perfil só pode ver esta página (nível Ver).", { id: "modo-acesso" });
  };
  return (
    <div onClickCapture={aoClicar} onSubmitCapture={aoEnviar} data-nivel-acesso={nivel}>
      <div role="status" className={`mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold ${nivel === "ver" ? "border-sky-200 bg-sky-50 text-sky-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
        {nivel === "ver" ? <Eye className="h-4 w-4" /> : <PencilLine className="h-4 w-4" />}
        {nivel === "ver" ? "Somente leitura: você pode consultar, filtrar e baixar relatórios, mas não alterar." : "Você pode criar e alterar, mas não excluir nesta página."}
      </div>
      {children}
    </div>
  );
};
