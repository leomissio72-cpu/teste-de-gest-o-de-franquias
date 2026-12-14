import { useEffect, useState } from "react";

/** Prefixo das conversas guardadas neste navegador (apagadas ao sair do sistema). */
export const PREFIXO_CONVERSA = "chat_ia_";
const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

/** Login de quem está usando (para cada pessoa ter a própria conversa no mesmo navegador). */
export function loginAtual(): string {
  try {
    const s = JSON.parse(sessionStorage.getItem("gestao_user_session") || localStorage.getItem("gestao_user_session") || "null");
    return String(s?.login || "anon").toLowerCase();
  } catch { return "anon"; }
}

function ler<T>(chave: string): { conversa: T[]; texto: string; aberto?: boolean } | null {
  try {
    const v = JSON.parse(localStorage.getItem(chave) || "null");
    if (!v || !Array.isArray(v.conversa) || Date.now() - Number(v.em || 0) > VALIDADE_MS) return null;
    return v;
  } catch { return null; }
}

/** Conversa + texto que está sendo digitado, guardados enquanto a pessoa usa (não somem ao fechar, trocar de tela ou recarregar). */
export function useConversaGuardada<T>(nome: string) {
  const chave = `${PREFIXO_CONVERSA}${nome}_${loginAtual()}`;
  const [inicial] = useState(() => ler<T>(chave));
  const [conversa, setConversa] = useState<T[]>(inicial?.conversa || []);
  const [texto, setTexto] = useState(inicial?.texto || "");
  const [aberto, setAberto] = useState(Boolean(inicial?.aberto));
  useEffect(() => {
    try {
      if (!conversa.length && !texto) localStorage.removeItem(chave);
      else localStorage.setItem(chave, JSON.stringify({ conversa: conversa.slice(-40), texto, aberto, em: Date.now() }));
    } catch { /* navegador sem espaço ou bloqueado: segue sem guardar */ }
  }, [chave, conversa, texto, aberto]);
  const limpar = () => { setConversa([]); setTexto(""); };
  return { conversa, setConversa, texto, setTexto, aberto, setAberto, limpar };
}

/** Ao sair do sistema, apaga as conversas guardadas neste navegador. */
export function apagarConversasGuardadas() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIXO_CONVERSA)) localStorage.removeItem(k);
    }
  } catch { /* ignora */ }
}
