import React, { useEffect, useState } from "react";
import { AlertOctagon, Copy, X } from "lucide-react";
import type { ErroSistema } from "../api";

declare const __VERSAO_APP__: string;

interface Props {
  usuario?: string;
  perfil?: string;
  tela?: string;
}

/**
 * Quando algo dá errado (falha do servidor, sem permissão, erro na tela), aparece este cartão com
 * o código do erro, a hora e onde aconteceu. O cliente tira print e manda ao suporte; o mesmo
 * código está no Log de Erros, com o detalhe técnico.
 */
export const ErroNaTela: React.FC<Props> = ({ usuario, perfil, tela }) => {
  const [erros, setErros] = useState<ErroSistema[]>([]);
  useEffect(() => {
    const ouvir = (ev: Event) => {
      const e = (ev as CustomEvent<ErroSistema>).detail;
      if (!e?.mensagem) return;
      setErros((lista) => {
        // O mesmo erro repetido em seguida não empilha.
        if (lista[0] && lista[0].mensagem === e.mensagem && lista[0].rota === e.rota) return [{ ...e, codigo: e.codigo || lista[0].codigo }, ...lista.slice(1)];
        return [e, ...lista].slice(0, 5);
      });
    };
    window.addEventListener("erro-sistema", ouvir);
    return () => window.removeEventListener("erro-sistema", ouvir);
  }, []);
  const e = erros[0];
  if (!e) return null;
  const quando = new Date(e.quando || Date.now());
  const versao = typeof __VERSAO_APP__ !== "undefined" ? __VERSAO_APP__ : "local";
  const linhas = [
    `Código: ${e.codigo || "sem código"}`,
    `Mensagem: ${e.mensagem}`,
    `Quando: ${quando.toLocaleDateString("pt-BR")} ${quando.toLocaleTimeString("pt-BR")}`,
    `Tela: ${e.tela || tela || "—"}`,
    e.rota ? `Ação: ${e.rota}${e.status ? ` (${e.status})` : ""}` : "",
    `Usuário: ${usuario || "—"}${perfil ? ` (${perfil})` : ""}`,
    `Versão: ${versao}`,
  ].filter(Boolean);
  const copiar = async () => { try { await navigator.clipboard.writeText(linhas.join("\n")); } catch { /* sem área de transferência */ } };
  return (
    <div className="fixed bottom-4 right-4 z-[120] w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-2xl border-2 border-red-300 bg-white shadow-2xl" role="alertdialog" aria-label="Mensagem de erro">
      <div className="flex items-center justify-between bg-red-600 px-4 py-2 text-white">
        <span className="flex items-center gap-2 text-sm font-extrabold"><AlertOctagon className="h-4 w-4" />Algo deu errado</span>
        <button type="button" onClick={() => setErros(erros.slice(1))} aria-label="Fechar mensagem de erro" className="rounded p-1 hover:bg-red-700"><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-2 p-4 text-xs text-[#152238]">
        <p className="text-sm font-bold">{/[{}<>]|\b(?:TypeError|SyntaxError|HTTP|stack trace|fetch failed|Internal Server Error)\b/i.test(e.mensagem) ? "Não foi possível concluir esta ação. Tente novamente em instantes." : e.mensagem}</p>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">Se o problema continuar, copie os detalhes para o suporte.</p>
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-[#94a3b8]">{erros.length > 1 ? `+${erros.length - 1} erro(s) antes deste` : ""}</span>
          <button type="button" onClick={() => void copiar()} className="inline-flex items-center gap-1 rounded-lg border border-[#dce4f0] px-2.5 py-1 text-[11px] font-bold text-[#334155]"><Copy className="h-3 w-3" />Copiar detalhes para o suporte</button>
        </div>
      </div>
    </div>
  );
};
