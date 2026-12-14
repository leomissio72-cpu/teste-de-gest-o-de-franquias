/**
 * Armazenamento permanente do servidor no Firestore (o mesmo projeto Firebase do sistema).
 *
 * Sem o Blob da Vercel, cada atualização do site reiniciava o servidor com a cópia antiga.
 * Aqui o próprio servidor grava o banco inteiro no Firestore a cada alteração, sem depender
 * do navegador. O conteúdo vai comprimido e criptografado (AES-256-GCM), dividido em partes
 * (limite de 1 MB por documento) e gravado de uma vez só (commit atômico).
 * Além da versão atual, guarda uma cópia por dia ("dia_AAAA-MM-DD") para recuperação.
 */
import crypto from "crypto";
import zlib from "zlib";
import appletConfig from "../firebase-applet-config.json";

/**
 * As regras de segurança do Firebase do projeto só liberam a coleção "franquias_state" (a mesma da
 * cópia do navegador). Os documentos do servidor ficam nela com o prefixo "srv_", sem se misturar:
 * a cópia do navegador só lê documentos que têm o campo "value", e estes não têm.
 */
const COLECAO = "franquias_state";
const PREFIXO_DOC = "srv_";
const TAMANHO_PARTE = 900_000;
const MAX_PARTES = 10;

const config: any = appletConfig || {};
const PROJETO = process.env.FRANQUIAS_FIRESTORE_PROJECT || config.projectId || "";
const API_KEY = process.env.FRANQUIAS_FIRESTORE_API_KEY || config.apiKey || "";
const BANCO = config.firestoreDatabaseId || "(default)";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/${BANCO}/documents`;
/**
 * Endereço do site, enviado como Referer: a chave do Firebase costuma estar restrita aos endereços
 * do site; sem isso o Google recusa as chamadas feitas pelo servidor.
 */
const SITE = (process.env.FRANQUIAS_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")
  || "http://localhost").replace(/\/+$/, "") + "/";
/** Monta o endereço do Firestore com a chave do projeto. */
const url = (caminho: string) => `${BASE}${caminho}${API_KEY ? `${caminho.includes("?") ? "&" : "?"}key=${API_KEY}` : ""}`;
/** Último problema de login/acesso, para o diagnóstico em /api/health. */
export const diagnosticoFirestore: { login?: string; ultimoErro?: string } = {};

/** Liga em produção (Vercel). Testes e desenvolvimento local nunca tocam a nuvem real. */
export function firestoreStoreEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.FRANQUIAS_FIRESTORE_DESATIVADO === "1") return false;
  if (env.FRANQUIAS_FIRESTORE_ATIVADO === "1") return Boolean(PROJETO);
  return env.VERCEL === "1" && Boolean(PROJETO);
}

function chaves(): Buffer[] {
  const derivar = (base: string) => crypto.createHash("sha256").update("gestao-franquias-firestore-store:v1\0").update(base).digest();
  const lista: Buffer[] = [];
  const segredo = process.env.FRANQUIAS_SESSION_SECRET;
  if (segredo && segredo.length >= 32) lista.push(derivar(segredo));
  // Chave de reserva: permite abrir o que foi gravado antes de o segredo ser configurado.
  lista.push(derivar(`padrao:${PROJETO}`));
  return lista;
}

export function selar(json: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", chaves()[0], iv);
  const cifrado = Buffer.concat([cipher.update(zlib.gzipSync(Buffer.from(json, "utf8"))), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), cifrado.toString("base64")].join(".");
}

export function abrir(selado: string): string {
  const [versao, iv, tag, dados] = selado.split(".");
  if (versao !== "v1") throw new Error("Formato desconhecido da cópia no Firestore");
  let ultimoErro: unknown;
  for (const chave of chaves()) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", chave, Buffer.from(iv, "base64"));
      decipher.setAuthTag(Buffer.from(tag, "base64"));
      const aberto = Buffer.concat([decipher.update(Buffer.from(dados, "base64")), decipher.final()]);
      return zlib.gunzipSync(aberto).toString("utf8");
    } catch (error) {
      ultimoErro = error;
    }
  }
  throw new Error(`Não foi possível abrir a cópia do Firestore: ${String((ultimoErro as any)?.message || ultimoErro)}`);
}

let token: { valor: string; expira: number } | null = null;
let semLogin = false;

let semLoginAte = 0;
/**
 * Conta de serviço do Google (variável FIREBASE_SERVICE_ACCOUNT com o JSON, ou o JSON em base64).
 * Com ela o servidor entra no Firestore como administrador e as regras podem negar tudo ao navegador
 * (sem ela, o servidor usa o login anônimo, que exige regras abertas a qualquer visitante).
 */
const CONTA_SERVICO: { client_email: string; private_key: string } | null = (() => {
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!raw) return null;
  try {
    const j = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    return j?.client_email && j?.private_key ? { client_email: j.client_email, private_key: String(j.private_key).replace(/\\n/g, "\n") } : null;
  } catch { return null; }
})();
export const usaContaDeServico = Boolean(CONTA_SERVICO);

/**
 * Cópia do navegador no Firebase (espelho): desligada quando o servidor usa a conta de serviço e
 * fora do site publicado. Testes e desenvolvimento local nunca tocam a nuvem real: um teste no
 * navegador gravaria lançamentos de mentira na cópia de verdade.
 * FRANQUIAS_ESPELHO_NAVEGADOR=on liga fora da Vercel; =off desliga em qualquer lugar.
 */
export function espelhoNavegadorDesligado(env: NodeJS.ProcessEnv = process.env, contaDeServico: boolean = usaContaDeServico): boolean {
  if (contaDeServico || env.FRANQUIAS_ESPELHO_NAVEGADOR === "off") return true;
  if (env.FRANQUIAS_ESPELHO_NAVEGADOR === "on") return false;
  return env.VERCEL !== "1";
}
let tokenServico: { valor: string; expira: number } | null = null;
async function tokenDaContaDeServico(fetcher: typeof fetch): Promise<string | null> {
  if (!CONTA_SERVICO) return null;
  if (tokenServico && Date.now() < tokenServico.expira) return tokenServico.valor;
  const b64 = (o: any) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: CONTA_SERVICO.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: agora, exp: agora + 3600 })}`;
  const assinatura = crypto.createSign("RSA-SHA256").update(corpo).sign(CONTA_SERVICO.private_key).toString("base64url");
  const res = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${corpo}.${assinatura}` }).toString(),
  });
  if (!res.ok) { diagnosticoFirestore.login = `conta de serviço recusada (${res.status}): ${(await res.text()).slice(0, 200)}`; return null; }
  const j: any = await res.json();
  tokenServico = { valor: j.access_token, expira: Date.now() + (Number(j.expires_in || 3600) - 300) * 1000 };
  diagnosticoFirestore.login = "ok (conta de serviço)";
  return tokenServico.valor;
}

async function cabecalhos(fetcher: typeof fetch): Promise<Record<string, string>> {
  const h: Record<string, string> = { "Content-Type": "application/json", Referer: SITE, Origin: SITE.replace(/\/$/, "") };
  if (CONTA_SERVICO) {
    try { const t = await tokenDaContaDeServico(fetcher); if (t) { h.Authorization = `Bearer ${t}`; return h; } }
    catch (error: any) { diagnosticoFirestore.login = `conta de serviço falhou: ${String(error?.message || error).slice(0, 200)}`; }
  }
  if (semLogin || !API_KEY || Date.now() < semLoginAte) return h;
  if (!token || Date.now() > token.expira) {
    try {
      const res = await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
        method: "POST", headers: { "Content-Type": "application/json", Referer: SITE, Origin: SITE.replace(/\/$/, "") }, body: JSON.stringify({ returnSecureToken: true }),
      });
      if (!res.ok) {
        // Login anônimo desligado ou chave restrita: tenta sem login e de novo em 10 minutos.
        diagnosticoFirestore.login = `login anônimo recusado (${res.status}): ${(await res.text()).slice(0, 200)}`;
        semLoginAte = Date.now() + 10 * 60 * 1000;
        return h;
      }
      const corpo: any = await res.json();
      token = { valor: corpo.idToken, expira: Date.now() + (Number(corpo.expiresIn || 3600) - 300) * 1000 };
      diagnosticoFirestore.login = "ok";
    } catch (error: any) {
      diagnosticoFirestore.login = `login anônimo falhou: ${String(error?.message || error).slice(0, 200)}`;
      return h;
    }
  }
  if (token) h.Authorization = `Bearer ${token.valor}`;
  return h;
}

const nomeDoc = (id: string) => `projects/${PROJETO}/databases/${BANCO}/documents/${COLECAO}/${PREFIXO_DOC}${id}`;
const texto = (v: string) => ({ stringValue: v });

function montarGravacoes(prefixo: string, partes: string[], versao: string, lastUpdated: string) {
  return [
    ...partes.map((dado, i) => ({ update: { name: nomeDoc(`${prefixo}_parte_${i}`), fields: { dado: texto(dado), versao: texto(versao) } } })),
    { update: { name: nomeDoc(prefixo), fields: { partes: { integerValue: String(partes.length) }, versao: texto(versao), lastUpdated: texto(lastUpdated), gravadoEm: texto(new Date().toISOString()) } } },
  ];
}

let ultimoDiaCopiado = "";
/**
 * Versão (updateTime do Firestore) do resumo "atual" que este servidor leu ou gravou por último.
 * null = ainda não sabe; "" = confirmou que não existe. Serve para nunca gravar por cima de uma
 * gravação de outra instância do servidor que esta ainda não viu.
 */
let versaoConhecida: string | null = null;

/** Outra instância do servidor gravou antes: é preciso ler, juntar e gravar de novo. */
export class ConflitoDeGravacao extends Error {
  constructor() { super("Outra gravação chegou antes; juntando as versões"); this.name = "ConflitoDeGravacao"; }
}

export function _redefinirParaTestes() { versaoConhecida = null; ultimoDiaCopiado = ""; token = null; semLogin = false; semLoginAte = 0; }

/** Grava o banco inteiro (JSON) como versão atual e, uma vez por dia, como cópia do dia. */
export async function gravarEstado(json: string, fetcher: typeof fetch = fetch): Promise<void> {
  const selado = selar(json);
  const partes: string[] = [];
  for (let i = 0; i < selado.length; i += TAMANHO_PARTE) partes.push(selado.slice(i, i + TAMANHO_PARTE));
  if (partes.length > MAX_PARTES) throw new Error(`Banco grande demais para o Firestore (${partes.length} partes)`);
  const versao = crypto.randomUUID();
  let lastUpdated = "";
  try { lastUpdated = String(JSON.parse(json)?.lastUpdated || ""); } catch {}
  const hoje = new Date().toISOString().slice(0, 10);
  const writes: any[] = montarGravacoes("atual", partes, versao, lastUpdated);
  const indiceResumo = writes.length - 1;
  if (versaoConhecida !== null) {
    writes[indiceResumo].currentDocument = versaoConhecida ? { updateTime: versaoConhecida } : { exists: false };
  }
  const res = await fetcher(url(":commit"), { method: "POST", headers: await cabecalhos(fetcher), body: JSON.stringify({ writes }) });
  if (!res.ok) {
    const corpo = (await res.text()).slice(0, 300);
    if (res.status === 409 || /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED/.test(corpo)) throw new ConflitoDeGravacao();
    throw new Error(`Firestore recusou a gravação (${res.status}): ${corpo}`);
  }
  try {
    const r: any = await res.json();
    versaoConhecida = r?.writeResults?.[indiceResumo]?.updateTime || versaoConhecida;
  } catch {}
  // Cópia do dia: só a primeira gravação do dia cria. Nunca é regravada (ex.: depois de uma exclusão).
  if (ultimoDiaCopiado !== hoje) {
    try { await gravarCopia(`dia_${hoje}`, json, fetcher, selado); ultimoDiaCopiado = hoje; } catch {}
  }
}

/** Cria uma cópia de segurança com este nome. Se já existir, não mexe nela (devolve false). */
export async function gravarCopia(id: string, json: string, fetcher: typeof fetch = fetch, jaSelado?: string): Promise<boolean> {
  const selado = jaSelado || selar(json);
  const partes: string[] = [];
  for (let i = 0; i < selado.length; i += TAMANHO_PARTE) partes.push(selado.slice(i, i + TAMANHO_PARTE));
  if (partes.length > MAX_PARTES) throw new Error("Cópia grande demais para o Firestore");
  let lastUpdated = "";
  try { lastUpdated = String(JSON.parse(json)?.lastUpdated || ""); } catch {}
  const writes: any[] = montarGravacoes(id, partes, crypto.randomUUID(), lastUpdated);
  writes[writes.length - 1].currentDocument = { exists: false };
  const res = await fetcher(url(":commit"), { method: "POST", headers: await cabecalhos(fetcher), body: JSON.stringify({ writes }) });
  if (res.ok) return true;
  const corpo = (await res.text()).slice(0, 300);
  if (res.status === 409 || /FAILED_PRECONDITION|ALREADY_EXISTS/.test(corpo)) return false;
  throw new Error(`Firestore recusou a cópia (${res.status}): ${corpo}`);
}

/** Resumo de uma cópia (sem abrir os dados), ou null se não existe. */
export async function infoCopia(id: string, fetcher: typeof fetch = fetch): Promise<{ lastUpdated: string; gravadoEm: string } | null> {
  const res = await fetcher(url(`/${COLECAO}/${PREFIXO_DOC}${id}`), { headers: await cabecalhos(fetcher) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore recusou a leitura (${res.status})`);
  const meta: any = await res.json();
  return { lastUpdated: meta?.fields?.lastUpdated?.stringValue || "", gravadoEm: meta?.fields?.gravadoEm?.stringValue || meta?.updateTime || "" };
}

/**
 * Lê a versão atual (ou a cópia de um dia). null = ainda não existe; undefined = igual à `conhecido`
 * (só o resumo foi lido, economizando cota). Erros de rede são lançados.
 */
export async function lerEstado(fetcher: typeof fetch = fetch, prefixo = "atual", conhecido?: string): Promise<string | null | undefined> {
  const h = await cabecalhos(fetcher);
  const metaRes = await fetcher(url(`/${COLECAO}/${PREFIXO_DOC}${prefixo}`), { headers: h });
  if (metaRes.status === 404) { if (prefixo === "atual") versaoConhecida = ""; return null; }
  if (!metaRes.ok) throw new Error(`Firestore recusou a leitura (${metaRes.status}): ${(await metaRes.text()).slice(0, 300)}`);
  const meta: any = await metaRes.json();
  if (prefixo === "atual" && meta?.updateTime) versaoConhecida = meta.updateTime;
  const total = Number(meta?.fields?.partes?.integerValue || 0);
  const versao = meta?.fields?.versao?.stringValue;
  if (!total || !versao) return null;
  if (conhecido && meta?.fields?.lastUpdated?.stringValue === conhecido) return undefined;
  const nomes = Array.from({ length: total }, (_, i) => nomeDoc(`${prefixo}_parte_${i}`));
  const lote = await fetcher(url(":batchGet"), { method: "POST", headers: h, body: JSON.stringify({ documents: nomes }) });
  if (!lote.ok) throw new Error(`Firestore recusou a leitura das partes (${lote.status})`);
  const itens: any[] = await lote.json();
  const porNome = new Map(itens.filter((i) => i.found).map((i) => [i.found.name, i.found.fields]));
  const partes = nomes.map((n) => {
    const campos: any = porNome.get(n);
    if (!campos || campos.versao?.stringValue !== versao) throw new Error("Cópia do Firestore incompleta; tente de novo");
    return String(campos.dado?.stringValue || "");
  });
  return abrir(partes.join(""));
}
