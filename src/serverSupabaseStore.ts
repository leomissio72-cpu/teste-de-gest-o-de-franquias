/**
 * Armazenamento permanente do servidor no Supabase (Postgres), pela API REST (PostgREST).
 *
 * Liga sozinho quando a Vercel tem SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. Tem prioridade
 * sobre o Firestore; na primeira vez, se a tabela estiver vazia, os dados vêm do Firestore
 * (migração automática, feita pelo serverBackend).
 *
 * Mesmo formato do Firestore: o banco inteiro comprimido e criptografado (AES-256-GCM) numa linha
 * "atual", com número de versão para duas instâncias do servidor nunca gravarem uma por cima da
 * outra; e uma cópia por dia ("dia_AAAA-MM-DD") para recuperação.
 * A tabela fica com RLS ligado e sem políticas: só a chave service_role (que fica no servidor) acessa.
 */
import { ConflitoDeGravacao, abrir, selar } from "./serverFirestoreStore.ts";

const TABELA = "franquias_estado";

function config(env: NodeJS.ProcessEnv = process.env) {
  const url = String(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const chave = String(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "");
  return { url, chave };
}

export function supabaseStoreEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.FRANQUIAS_SUPABASE_DESATIVADO === "1") return false;
  const { url, chave } = config(env);
  return /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)/.test(url) && chave.length > 20;
}

/** Versão da linha "atual" que este servidor leu ou gravou por último. null = não sabe; 0 = não existe. */
let versaoConhecida: number | null = null;
let ultimoDiaCopiado = "";
export function _redefinirParaTestes() { versaoConhecida = null; ultimoDiaCopiado = ""; }

function cabecalhos(extra: Record<string, string> = {}) {
  const { chave } = config();
  return { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": "application/json", ...extra };
}
const rota = (consulta: string) => `${config().url}/rest/v1/${TABELA}${consulta}`;

async function falha(res: Response, acao: string): Promise<never> {
  const corpo = (await res.text()).slice(0, 300);
  if (/relation .* does not exist|42P01|PGRST205/.test(corpo)) {
    throw new Error(`Tabela ${TABELA} não existe no Supabase: rode o arquivo supabase/schema.sql no SQL Editor.`);
  }
  throw new Error(`Supabase recusou ${acao} (${res.status}): ${corpo}`);
}

/**
 * Lê a versão atual (ou a cópia de um dia). null = ainda não existe; undefined = igual à `conhecido`
 * (só o resumo foi lido). Erros de rede são lançados.
 */
export async function lerEstado(fetcher: typeof fetch = fetch, prefixo = "atual", conhecido?: string): Promise<string | null | undefined> {
  const id = encodeURIComponent(prefixo);
  if (conhecido) {
    const r = await fetcher(rota(`?id=eq.${id}&select=versao,last_updated`), { headers: cabecalhos() });
    if (!r.ok) await falha(r, "a leitura");
    const linhas: any[] = await r.json();
    if (!linhas.length) { if (prefixo === "atual") versaoConhecida = 0; return null; }
    if (prefixo === "atual") versaoConhecida = Number(linhas[0].versao);
    if (linhas[0].last_updated === conhecido) return undefined;
  }
  const res = await fetcher(rota(`?id=eq.${id}&select=dados,versao,last_updated`), { headers: cabecalhos() });
  if (!res.ok) await falha(res, "a leitura");
  const linhas: any[] = await res.json();
  if (!linhas.length) { if (prefixo === "atual") versaoConhecida = 0; return null; }
  if (prefixo === "atual") versaoConhecida = Number(linhas[0].versao);
  return abrir(String(linhas[0].dados));
}

/** Grava o banco inteiro como versão atual e, uma vez por dia, como cópia do dia. */
export async function gravarEstado(json: string, fetcher: typeof fetch = fetch): Promise<void> {
  const dados = selar(json);
  let lastUpdated = "";
  try { lastUpdated = String(JSON.parse(json)?.lastUpdated || ""); } catch {}
  const agora = new Date().toISOString();

  if (!versaoConhecida) {
    // Primeira gravação: cria a linha. Se outra instância criou antes, é conflito.
    const res = await fetcher(rota(""), {
      method: "POST",
      headers: cabecalhos({ Prefer: "return=representation" }),
      body: JSON.stringify({ id: "atual", dados, versao: 1, last_updated: lastUpdated, gravado_em: agora }),
    });
    if (res.status === 409) throw new ConflitoDeGravacao();
    if (!res.ok) await falha(res, "a gravação");
    versaoConhecida = 1;
  } else {
    // Só grava se ninguém gravou desde a versão que este servidor conhece.
    const res = await fetcher(rota(`?id=eq.atual&versao=eq.${versaoConhecida}`), {
      method: "PATCH",
      headers: cabecalhos({ Prefer: "return=representation" }),
      body: JSON.stringify({ dados, versao: versaoConhecida + 1, last_updated: lastUpdated, gravado_em: agora }),
    });
    if (!res.ok) await falha(res, "a gravação");
    const linhas: any[] = await res.json();
    if (!linhas.length) throw new ConflitoDeGravacao();
    versaoConhecida = Number(linhas[0].versao);
  }

  // Cópia do dia: só a primeira gravação do dia cria. Nunca é regravada (ex.: depois de uma exclusão).
  const hoje = agora.slice(0, 10);
  if (ultimoDiaCopiado !== hoje) {
    try { await gravarCopia(`dia_${hoje}`, json, fetcher, dados); ultimoDiaCopiado = hoje; } catch {}
  }
}

/** Cria uma cópia de segurança com este nome. Se já existir, não mexe nela (devolve false). */
export async function gravarCopia(id: string, json: string, fetcher: typeof fetch = fetch, jaSelado?: string): Promise<boolean> {
  let lastUpdated = "";
  try { lastUpdated = String(JSON.parse(json)?.lastUpdated || ""); } catch {}
  const res = await fetcher(rota(""), {
    method: "POST",
    headers: cabecalhos({ Prefer: "return=minimal" }),
    body: JSON.stringify({ id, dados: jaSelado || selar(json), versao: 1, last_updated: lastUpdated, gravado_em: new Date().toISOString() }),
  });
  if (res.ok) return true;
  if (res.status === 409) return false;
  return falha(res, "a cópia");
}

/** Resumo de uma cópia (sem abrir os dados), ou null se não existe. */
export async function infoCopia(id: string, fetcher: typeof fetch = fetch): Promise<{ lastUpdated: string; gravadoEm: string } | null> {
  const res = await fetcher(rota(`?id=eq.${encodeURIComponent(id)}&select=last_updated,gravado_em`), { headers: cabecalhos() });
  if (!res.ok) await falha(res, "a leitura");
  const linhas: any[] = await res.json();
  return linhas.length ? { lastUpdated: linhas[0].last_updated || "", gravadoEm: linhas[0].gravado_em || "" } : null;
}
