import { keepNewServerItems } from "./utils/stateMerge";
import { itensQueFaltam } from "./utils/mesclagem";
import { acharBase, rebase3 } from "./utils/rebase";
import { normalizarMeiosPagamento } from "./utils/meiosPagamento";
import {
  ConfigItem,
  AuditLog,
  Business,
  FranchiseUnit,
  Employee,
  UserAccount,
  ManualEntry,
  DreParams,
  PaymentMethod,
  BusinessRule,
  VTConfig,
  SystemSettings,
  CloudState,
  RegisteredSupplier,
  HomologatedProduct,
  IntercompanyRule,
} from "./types";
import { desligarEspelho, readFirebaseMirror, writeFirebaseMirror } from "./firebaseState";
import {
  defaultPaymentMethods,
  defaultBusinessRules,
  initialBusinesses,
  initialFranchises,
  initialEmployees,
  initialUsers,
  initialManualEntries,
  initialBills,
  initialConfigs,
} from "./data/initialData";

let currentAuthToken = "";
try {
  currentAuthToken = sessionStorage.getItem("gestao_auth_token") || localStorage.getItem("gestao_auth_token") || "";
  if (!currentAuthToken) {
    const stored = sessionStorage.getItem("gestao_user_session") || localStorage.getItem("gestao_user_session");
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.token) currentAuthToken = parsed.token;
    }
  }
} catch {}

/** Faz um GET autenticado para um endpoint interno e retorna o JSON parseado. */
export async function apiFetch(path: string): Promise<any> {
  const res = await fetchWithTimeout(path);
  return safeResponseJSON(res, "Erro na requisição.");
}

/** Aceita um estado completo devolvido pelo servidor como a versão confirmada. */
export function acceptServerState(raw: any): CloudState {
  const state = formatCloudState(raw);
  rememberConfirmed(state);
  // Respostas de rotas diretas (como 2FA) também precisam chegar à cópia persistente
  // quando o servidor estiver no modo temporário; caso contrário, somem após um reinício.
  void mirrorInBackground(state);
  return state;
}

/** POST autenticado para um endpoint interno, devolvendo o JSON. */
export async function apiPost(path: string, body: unknown, method: "POST" | "DELETE" = "POST"): Promise<any> {
  const res = await fetchWithTimeout(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }, 120000);
  return safeResponseJSON(res, "Erro na requisição.");
}

export function setAuthToken(token: string) {
  currentAuthToken = token || "";
  try {
    if (token) {
      sessionStorage.setItem("gestao_auth_token", token);
      localStorage.setItem("gestao_auth_token", token);
    } else {
      sessionStorage.removeItem("gestao_auth_token");
      localStorage.removeItem("gestao_auth_token");
    }
  } catch {}
}

export function getAuthToken(): string {
  if (!currentAuthToken) {
    try {
      currentAuthToken = sessionStorage.getItem("gestao_auth_token") || localStorage.getItem("gestao_auth_token") || "";
    } catch {}
  }
  return currentAuthToken;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(options.headers || {});
  
  const clearMark = readClearMark();
  if (clearMark?.token) headers.set("x-franquias-cleared", clearMark.token);

  const token = getAuthToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("x-session-token", token);
  }
  
  // Enviar perfil se houver sessão para garantia em ambientes com restrição de cookies
  try {
    const userSessionRaw = sessionStorage.getItem("gestao_user_session") || localStorage.getItem("gestao_user_session");
    if (userSessionRaw) {
      const parsed = JSON.parse(userSessionRaw);
      if (parsed?.profile && !headers.has("x-user-profile")) {
        headers.set("x-user-profile", parsed.profile);
      }
      if (parsed?.login && !headers.has("x-user-login")) {
        headers.set("x-user-login", parsed.login);
      }
    }
  } catch {}

  try {
    const res = await fetch(url, { ...options, headers, credentials: "include", signal: controller.signal });
    clearTimeout(id);
    // Erro do sistema (sem permissão ou falha do servidor): mostra a mensagem com o código para print.
    // A IA mostra o próprio aviso na tela (e pode estar só desligada): não abre o cartão de erro.
    if ((res.status === 403 || res.status >= 500) && !String(url).includes("/api/erros") && !String(url).includes("/api/ia/")) {
      void res.clone().json().then((b: any) => avisarErroSistema({ codigo: b?.codigoErro, mensagem: String(b?.error || b?.message || `Erro ${res.status}`), status: res.status, rota: String(url).split("?")[0] })).catch(() => avisarErroSistema({ mensagem: `O servidor respondeu com erro ${res.status}.`, status: res.status, rota: String(url).split("?")[0] }));
    }
    return res;
  } catch (err) {
    clearTimeout(id);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(`A operação demorou mais de ${Math.round(timeoutMs / 1000)} segundos. Tente novamente sem recarregar a página.`);
    }
    throw err;
  }
}

async function safeResponseJSON(res: Response, defaultErrorMsg: string): Promise<any> {
  const text = await res.text();
  if (!res.ok) {
    try {
      const parsed = JSON.parse(text);
      throw new Error(parsed.error || defaultErrorMsg);
    } catch (e: any) {
      if (e.message && e.message !== defaultErrorMsg && !e.message.includes("Unexpected token") && !e.message.includes("is not valid JSON")) {
        throw e;
      }
      const cleanText = text.replace(/<[^>]*>/g, "").trim();
      throw new Error(cleanText.slice(0, 150) || defaultErrorMsg);
    }
  }

  if (!text.trim()) {
    throw new Error(`${defaultErrorMsg}: o servidor retornou uma resposta vazia.`);
  }

  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error("Resposta do servidor inválida. " + defaultErrorMsg);
  }
}

function sanitizeClientValue(value: any): any {
  if (Array.isArray(value)) return value.map(sanitizeClientValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !["pass", "password", "senha", "senhaInicial", "passwordHash", "accessPassword", "access_password", "token", "sessionToken"].includes(key))
    .map(([key, item]) => [key, sanitizeClientValue(item)]));
}

export function sanitizeLegacyClientStorage() {
  try {
    const cached = localStorage.getItem("sofiacfo_cloud_state");
    if (cached) {
      localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(JSON.parse(cached))));
      localStorage.removeItem("sofiacfo_cloud_state");
    }
    localStorage.removeItem("sofiacfo_user_session");
  } catch {
    // A ausência de storage não impede o login por cookie HttpOnly.
  }
}

sanitizeLegacyClientStorage();

/* ---------- Versão nova publicada ---------- */
const VERSAO_TELA = (typeof __VERSAO_APP__ !== "undefined" ? __VERSAO_APP__ : "local").slice(0, 7);
let versaoNovaAvisada = "";
/** O servidor já está numa versão mais nova que esta tela: avisa a tela (ela mostra "Atualizar agora"). */
function avisarSeHouverVersaoNova(versaoServidor?: string) {
  const v = String(versaoServidor || "");
  if (!v || v === "local" || VERSAO_TELA === "local" || v === VERSAO_TELA || v === versaoNovaAvisada) return;
  versaoNovaAvisada = v;
  try { window.dispatchEvent(new CustomEvent("versao-nova", { detail: v })); } catch {}
}

/** Situação da gravação do servidor na nuvem (Firebase/Supabase), com o motivo quando falha. */
let situacaoNuvem: { pronta?: boolean; erro?: string; login?: string; gravacoesPendentes?: boolean } | null = null;
/** Como o servidor guarda os dados: "durable" (cópia permanente) ou "ephemeral-fallback" (só memória). */
let serverStorageMode: string | undefined;
/** Armazenamento permanente recém-conectado e ainda vazio: precisa receber a versão atual. */
let serverNeedsSeed = false;
export async function fetchHealth() {
  try {
    const res = await fetchWithTimeout("/api/health", {}, 2000);
    const health = await safeResponseJSON(res, "Health check failed");
    if (health?.storage) serverStorageMode = health.storage;
    // Teste ou desenvolvimento local: nada de ler ou gravar a cópia de verdade no Firebase.
    if (health?.espelhoNavegadorDesligado) desligarEspelho();
    situacaoNuvem = health?.nuvem || null;
    avisarSeHouverVersaoNova(health?.versao);
    serverNeedsSeed = health?.storage === "durable" && health?.durableSeeded === false;
    return health;
  } catch (e) {
    return { status: "offline", mode: "local" };
  }
}

/* ---------- Limpeza dos dados operacionais ----------
 * Depois que o Dono apaga os dados, nenhuma cópia antiga (espelho, cache do navegador ou
 * servidor reiniciado) pode trazê-los de volta. Guardamos a data da limpeza e descartamos
 * os dados operacionais de qualquer cópia salva antes dela. */
const CLEARED_KEY = "gestaofranquias_operational_cleared";
const OPERATIONAL_LISTS = ["businesses", "franchises", "employees", "manualEntries", "bills", "products", "suppliers"] as const;
const OPERATIONAL_MAPS = ["royalties", "permissions", "vtConfigs", "dreParams"] as const;

function readClearMark(): { at: number; iso: string; token: string } | null {
  try {
    const raw = localStorage.getItem(CLEARED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const at = Date.parse(parsed?.iso || "");
    return Number.isFinite(at) ? { at, iso: parsed.iso, token: String(parsed.token || "") } : null;
  } catch {
    return null;
  }
}

function rememberClearMark(iso?: string, token?: string) {
  if (!iso) return;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return;
  const current = readClearMark();
  if (current && current.at >= at) return;
  try { localStorage.setItem(CLEARED_KEY, JSON.stringify({ iso, token: token || "" })); } catch {}
}

/** Se a cópia é de antes da última limpeza, devolve-a sem os dados operacionais. */
function applyClearMark(data: any): any {
  if (!data || typeof data !== "object") return data;
  rememberClearMark(data.operationalClearedAt, data.operationalClearToken);
  const mark = readClearMark();
  if (!mark) return data;
  const updated = Date.parse(data.lastUpdated || "") || 0;
  if (updated >= mark.at) return data;
  const wiped: any = { ...data, lastUpdated: mark.iso, operationalClearedAt: mark.iso, operationalClearToken: mark.token || data.operationalClearToken };
  for (const key of OPERATIONAL_LISTS) wiped[key] = [];
  for (const key of OPERATIONAL_MAPS) wiped[key] = {};
  return wiped;
}

function formatCloudState(rawData: any): CloudState {
  if (rawData?.espelhoNavegadorDesligado) desligarEspelho();
  const data = applyClearMark(rawData);
  const rawMethods = Array.isArray(data.paymentMethods)
    ? data.paymentMethods
    : data.paymentMethods?.["dono"];
  const safePaymentMethods =
    Array.isArray(rawMethods) && rawMethods.length > 0
      ? normalizarMeiosPagamento(rawMethods)
      : defaultPaymentMethods;

  const rawRules = data.businessRules?.["dono"] || data.businessRules;
  const safeRules =
    rawRules && typeof rawRules.maxDiscount === "number"
      ? rawRules
      : defaultBusinessRules;

  return {
    ...data,
    cloudConfigs: data.configs || [],
    bills: Array.isArray(data.bills) ? data.bills : initialBills,
    paymentMethods: safePaymentMethods,
    businessRules: safeRules,
    systemSettings: data.systemSettings || {
      appName: "Teste de Gestão de Franquias",
      companyName: "Teste de Gestão de Franquias",
      cnpjMatriz: "12.345.678/0001-90",
    },
    intercompanyRules: Array.isArray(data.intercompanyRules) ? data.intercompanyRules : [],
  };
}

/* ---------- Gravações rápidas ----------
 * A API confirma a gravação; a cópia no Firebase é feita em segundo plano para a janela
 * fechar na hora. Enquanto a cópia não chega, as leituras usam o último estado confirmado. */
let latestConfirmedState: CloudState | null = null;
/** Últimas versões recebidas do servidor (mais nova primeiro): servem para juntar a alteração de uma tela com o mais novo. */
let historicoEstados: CloudState[] = [];
function rememberConfirmed(state: CloudState) {
  if (state && !historicoEstados.some((h) => h === state || (h.lastUpdated && h.lastUpdated === state.lastUpdated))) {
    historicoEstados = [state, ...historicoEstados].sort((a, b) => stateTimestamp(b) - stateTimestamp(a)).slice(0, 25);
  }
  if (!latestConfirmedState || stateTimestamp(state) >= stateTimestamp(latestConfirmedState)) latestConfirmedState = state;
  try { localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(state))); } catch {}
}
async function mirrorInBackground(state: CloudState, options: { allowEmptyReset?: boolean } = {}): Promise<void> {
  rememberConfirmed(state);
  // Com o servidor guardando os dados na nuvem, a cópia do navegador no Firebase só gastaria a cota.
  if (serverStorageMode === "durable") return;
  await writeFirebaseMirror(state, options).catch(() => {});
}

/** Versão dos dados que esta tela carregou: o servidor usa para não apagar o que outra pessoa lançou. */
function baseAtual(): string | undefined {
  return latestConfirmedState?.lastUpdated || undefined;
}

/* ---------- Recuperação do que ficou só neste navegador ou na cópia antiga do Firebase ---------- */
const RECUP_KEY = "gestaofranquias_recuperacao";
const RECUP_IGNORADOS = "gestaofranquias_recuperacao_ignorados";
export const SECOES_RECUPERAVEIS = ["manualEntries", "bills", "employees", "products", "suppliers", "notasFiscais", "franchises", "businesses"] as const;
// Guarda, antes de qualquer sincronização, a cópia que este navegador tinha.
try {
  if (typeof localStorage !== "undefined" && !localStorage.getItem(RECUP_KEY)) {
    const anterior = localStorage.getItem("gestaofranquias_cloud_state");
    if (anterior) localStorage.setItem(RECUP_KEY, anterior);
  }
} catch {}
let espelhoParaRecuperar: Promise<CloudState | null> | null = null;

/** Itens que existem neste navegador ou na cópia do Firebase e não estão no sistema. A pessoa escolhe o que volta. */
export async function procurarItensParaRecuperar(servidor: CloudState): Promise<Record<string, any[]>> {
  let ignorados = new Set<string>();
  try { ignorados = new Set(JSON.parse(localStorage.getItem(RECUP_IGNORADOS) || "[]")); } catch {}
  const fontes: Array<Record<string, any> | null> = [];
  try { const raw = localStorage.getItem(RECUP_KEY); if (raw) fontes.push(JSON.parse(raw)); } catch {}
  if (!espelhoParaRecuperar) espelhoParaRecuperar = readFirebaseMirror().catch(() => null);
  fontes.push((await espelhoParaRecuperar) as any);
  const resultado: Record<string, any[]> = {};
  for (const fonte of fontes) {
    const faltam = itensQueFaltam(servidor as any, fonte, SECOES_RECUPERAVEIS);
    for (const [secao, itens] of Object.entries(faltam)) {
      const ja = new Set((resultado[secao] || []).map((i) => String(i.id)));
      const novos = itens.filter((i) => !ja.has(String(i.id)) && !ignorados.has(`${secao}:${i.id}`));
      if (novos.length) resultado[secao] = [...(resultado[secao] || []), ...novos];
    }
  }
  return resultado;
}

/** A pessoa decidiu não recuperar estes itens: não pergunta de novo. */
export function ignorarItensRecuperaveis(itens: Record<string, any[]>) {
  try {
    const atual = new Set<string>(JSON.parse(localStorage.getItem(RECUP_IGNORADOS) || "[]"));
    for (const [secao, lista] of Object.entries(itens)) for (const i of lista) atual.add(`${secao}:${i.id}`);
    localStorage.setItem(RECUP_IGNORADOS, JSON.stringify([...atual]));
  } catch {}
}

/** Devolve ao sistema os itens escolhidos (o servidor junta com o que já existe, sem apagar nada). */
export async function recuperarItens(servidor: CloudState, itens: Record<string, any[]>, user?: string, actor?: { profile?: string; tenant?: string; login?: string }): Promise<CloudState> {
  let estado = servidor;
  // Marcas e unidades primeiro: os lançamentos dependem delas.
  const ordem = ["businesses", "franchises"];
  const secoes = Object.entries(itens).sort(([a], [b]) => (ordem.indexOf(a) + 1 || 9) - (ordem.indexOf(b) + 1 || 9));
  for (const [secao, lista] of secoes) {
    if (!lista.length) continue;
    const atuais = Array.isArray((estado as any)[secao]) ? (estado as any)[secao] : [];
    estado = await syncStateSection(secao, [...lista, ...atuais], user ? `${user} (recuperação)` : "Recuperação", actor);
  }
  return estado;
}
/** Último estado conhecido (para gravações que só mudam uma parte, sem recarregar tudo). */
export function getLatestKnownState(): CloudState | null {
  return latestConfirmedState;
}

function mergeNonEmptyCollections(primary: CloudState, mirror: CloudState | null, preserveSection?: string): CloudState {
  if (!mirror) return primary;
  const merged: any = { ...mirror, ...primary };
  // Preserva cadastros essenciais e entradas operacionais caso a réplica primária retorne vazia
  const coreSetupKeys = ["businesses", "franchises", "manualEntries", "employees", "bills", "products", "suppliers"];
  for (const key of coreSetupKeys) {
    if (key === preserveSection) continue;
    const current = (primary as any)[key];
    const previous = (mirror as any)[key];
    if (Array.isArray(current) && current.length === 0 && Array.isArray(previous) && previous.length > 0) {
      merged[key] = previous;
    } else if (key === "manualEntries") {
      const arrCurrent = Array.isArray(current) ? current : [];
      const arrPrevious = Array.isArray(previous) ? previous : [];
      if (arrPrevious.length > arrCurrent.length) {
        merged[key] = arrPrevious;
      }
    }
  }
  return formatCloudState(merged);
}

function stateTimestamp(state: CloudState | null | undefined): number {
  const timestamp = state?.lastUpdated ? Date.parse(state.lastUpdated) : NaN;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function mergeIntercompanyMigrations(apiState: CloudState, mirror: CloudState | null): CloudState | null {
  if (!mirror) return null;
  const apiVersion = Number(apiState.intercompanySeedVersion || 0);
  const mirrorVersion = Number(mirror.intercompanySeedVersion || 0);
  if (apiVersion <= mirrorVersion) return mirror;
  return formatCloudState({
    ...mirror,
    intercompanyRules: apiState.intercompanyRules || mirror.intercompanyRules || [],
    intercompanySeedVersion: apiVersion,
  });
}

function mirrorHasRecoverableData(state: CloudState | null): boolean {
  if (!state) return false;
  const collectionKeys: Array<keyof CloudState> = [
    "businesses", "franchises", "employees", "manualEntries", "bills", "products", "suppliers",
  ];
  if (collectionKeys.some((key) => Array.isArray(state[key]) && state[key].length > 0)) return true;
  return Boolean(
    (state.dreParams && Object.keys(state.dreParams).length > 0)
    || (state.vtConfigs && Object.keys(state.vtConfigs).length > 0),
  );
}

/**
 * A API é a fonte autoritativa quando acabou de responder uma gravação. O
 * espelho Firebase pode estar alguns milissegundos atrasado em outro aparelho;
 * escolher sempre o espelho fazia exclusões e alterações voltarem à tela.
 */
function chooseAuthoritativeState(apiState: CloudState, mirror: CloudState | null): CloudState {
  if (!mirror) return formatCloudState(apiState);

  const apiHasSetup = (apiState.businesses?.length || 0) > 0 || (apiState.franchises?.length || 0) > 0;
  const mirrorHasSetup = (mirror.businesses?.length || 0) > 0 || (mirror.franchises?.length || 0) > 0;

  // Se a API estiver sem dados cadastrais após um deploy/republicação, mas o espelho tiver dados,
  // preserva os dados do espelho para que o usuário nunca perca suas franquias e marcas.
  if (!apiHasSetup && mirrorHasSetup) {
    const recovered = {
      ...apiState,
      businesses: mirror.businesses || [],
      franchises: mirror.franchises || [],
      manualEntries: (apiState.manualEntries?.length || 0) > 0 ? apiState.manualEntries : (mirror.manualEntries || []),
      bills: (apiState.bills?.length || 0) > 0 ? apiState.bills : (mirror.bills || []),
      employees: (apiState.employees?.length || 0) > 0 ? apiState.employees : (mirror.employees || []),
      products: (apiState.products?.length || 0) > 0 ? apiState.products : (mirror.products || []),
      suppliers: (apiState.suppliers?.length || 0) > 0 ? apiState.suppliers : (mirror.suppliers || []),
    };
    return formatCloudState(recovered);
  }

  if (stateTimestamp(mirror) > stateTimestamp(apiState)) {
    return formatCloudState(keepNewServerItems(mergeNonEmptyCollections(formatCloudState(mirror), apiState), apiState));
  }
  return mergeNonEmptyCollections(formatCloudState(apiState), mirror);
}

function getLocalFallbackState(): CloudState {
  try {
    const cached = localStorage.getItem("gestaofranquias_cloud_state") || localStorage.getItem("sofiacfo_cloud_state");
    if (cached) {
      const parsed = sanitizeClientValue(JSON.parse(cached));
      const hasRecoverableData = parsed && (
        (Array.isArray(parsed.businesses) && parsed.businesses.length > 0) ||
        (Array.isArray(parsed.franchises) && parsed.franchises.length > 0) ||
        (Array.isArray(parsed.manualEntries) && parsed.manualEntries.length > 0) ||
        (Array.isArray(parsed.employees) && parsed.employees.length > 0)
      );
      if (hasRecoverableData && Array.isArray(parsed.businesses)) {
        return formatCloudState(parsed);
      }
    }
  } catch (e) {}

  return {
    version: 1,
    lastUpdated: new Date().toISOString(),
    cloudConfigs: initialConfigs,
    configs: initialConfigs,
    auditLogs: [],
    businesses: initialBusinesses,
    franchises: initialFranchises,
    employees: initialEmployees,
    users: initialUsers,
    manualEntries: initialManualEntries,
    bills: initialBills,
    dreParams: {},
    paymentMethods: defaultPaymentMethods,
    businessRules: defaultBusinessRules,
    royalties: { biz1: 0.06, biz2: 0.05, biz3: 0.07 },
    permissions: {},
    vtConfigs: {},
    systemSettings: {
      appName: "Teste de Gestão de Franquias",
      companyName: "Teste de Gestão de Franquias",
      cnpjMatriz: "12.345.678/0001-90",
    },
    intercompanyRules: [],
  };
}

/** Última versão confirmada neste navegador (sem dados sensíveis), respeitando a limpeza de dados. */
function lerUltimaVersaoLocal(): CloudState | null {
  try {
    const raw = localStorage.getItem("gestaofranquias_cloud_state");
    if (!raw) return null;
    const parsed = applyClearMark(sanitizeClientValue(JSON.parse(raw))) as CloudState;
    return parsed && Array.isArray(parsed.businesses) && mirrorHasRecoverableData(parsed) ? formatCloudState(parsed) : null;
  } catch {
    return null;
  }
}

/** Estado do armazenamento, para a tela avisar quando os dados não estão protegidos. */
export function situacaoArmazenamento(): { permanente: boolean; copiaFirebasePausada: boolean; nuvem: typeof situacaoNuvem } {
  let pausada = false;
  try {
    const marcada = Number(localStorage.getItem("fs_write_quota_marked_at_v2") || 0);
    pausada = localStorage.getItem("fs_write_quota_exhausted_v2") === "1" && Date.now() - marcada < 8 * 60 * 60 * 1000;
  } catch {}
  return { permanente: serverStorageMode === "durable", copiaFirebasePausada: pausada, nuvem: situacaoNuvem };
}

export async function fetchServerState(): Promise<CloudState> {
  try {
    const health = await fetchHealth();
    // Servidor com armazenamento permanente: ele é a fonte única para todos que usam o sistema.
    // A cópia do Firebase só é lida quando o armazenamento acabou de ser ligado e precisa receber os dados.
    const duravel = health?.storage === "durable";
    const rawMirror = duravel && !serverNeedsSeed ? null : await readFirebaseMirror();
    const res = await fetchWithTimeout("/api/state", {}, 15000);
    const data = await safeResponseJSON(res, "Failed to load server state");
    const apiState = formatCloudState(data);
    if (duravel && !serverNeedsSeed) {
      const unico = formatCloudState(apiState);
      try { localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(unico))); } catch {}
      rememberConfirmed(unico);
      return unico;
    }
    // O espelho também passa pela regra da limpeza (cópia antiga volta sem dados operacionais).
    let mirroredState = rawMirror ? (applyClearMark(rawMirror) as CloudState) : null;
    // A cópia do Firebase pode ainda não ter recebido a última gravação feita neste aparelho.
    if (latestConfirmedState && (!mirroredState || stateTimestamp(mirroredState) < stateTimestamp(latestConfirmedState))) {
      mirroredState = latestConfirmedState;
    }
    const mirrorWasStale = Boolean(rawMirror && mirroredState && rawMirror.lastUpdated !== mirroredState.lastUpdated);
    // Em Vercel sem BLOB_READ_WRITE_TOKEN, a instância pode voltar ao seed após
    // um cold start. O espelho Firestore é a cópia durável criada após cada
    // salvamento e deve prevalecer nesse modo. As gravações confirmadas pelos
    // handlers aguardam a escrita do espelho antes de atualizar a tela, então
    // uma importação nova não é substituída por uma cópia antiga.
    const migratedMirror = mergeIntercompanyMigrations(apiState, mirroredState);
    // Sem armazenamento permanente o servidor volta a uma cópia antiga a cada
    // atualização do site. Vale a versão mais nova entre o espelho e a última
    // que este navegador confirmou; nada que só exista no servidor é descartado.
    // Só desconfia do servidor quando ele acabou de ligar com a cópia antiga (estado de fábrica).
    const ephemeral = health?.storage === "ephemeral-fallback" && health?.estadoDeFabrica !== false;
    const localConfirmado = ephemeral ? lerUltimaVersaoLocal() : null;
    const baseMirror = migratedMirror && mirrorHasRecoverableData(migratedMirror) ? formatCloudState(migratedMirror) : null;
    const baseEfemera = [baseMirror, localConfirmado]
      .filter((c): c is CloudState => Boolean(c))
      .sort((a, b) => stateTimestamp(b) - stateTimestamp(a))[0] || null;
    const state = ephemeral && baseEfemera
      ? formatCloudState(keepNewServerItems(baseEfemera, apiState))
      // Com armazenamento permanente, o servidor é a única verdade: nenhuma cópia antiga (espelho ou navegador)
      // é misturada — senão contas pagas ou excluídas voltariam depois de uma atualização do site.
      : health?.storage === "durable" ? formatCloudState(apiState) : chooseAuthoritativeState(apiState, mirroredState);
    // O servidor ficou para trás (recém-atualizado): devolve a ele a versão recuperada.
    if (ephemeral && baseEfemera && (health?.estadoDeFabrica || stateTimestamp(state) > stateTimestamp(apiState)) && ["dono", "equipe", "admin"].includes(currentProfile())) {
      serverNeedsSeed = true;
    }
    // O cofre de acessos vem sempre do servidor quando ele tem um; senão,
    // mantém o que já está guardado na cópia durável.
    if (ephemeral && baseEfemera === localConfirmado && Array.isArray(apiState.users) && apiState.users.length) state.users = apiState.users;
    const accessVault = apiState.accessVault || mirroredState?.accessVault;
    if (accessVault) state.accessVault = accessVault; else delete state.accessVault;

    // Atualiza o espelho de forma assíncrona (não bloqueante) para evitar travamento da tela
    if (health?.storage !== "durable" && (!mirroredState || mirrorWasStale || stateTimestamp(state) >= stateTimestamp(mirroredState))) {
      void writeFirebaseMirror(state, { allowEmptyReset: mirrorWasStale || Boolean(state.operationalClearedAt) }).catch(() => {});
    }

    try {
      localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(state)));
      localStorage.removeItem("sofiacfo_cloud_state");
    } catch (e) {}
    rememberConfirmed(state);

    // Armazenamento permanente recém-conectado: grava nele a versão atual (com o espelho), uma vez.
    if (serverNeedsSeed && ["dono", "equipe", "admin"].includes(currentProfile())) {
      serverNeedsSeed = false;
      const batch: Record<string, any> = {};
      for (const key of SEED_SECTIONS) if ((state as any)[key] !== undefined) batch[key] = (state as any)[key];
      try {
        const seedRes = await fetchWithTimeout("/api/state/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batch, base: baseAtual(), user: "Migração para armazenamento permanente" }) }, 45000);
        const seeded = await safeResponseJSON(seedRes, "Falha ao gravar a versão atual");
        if (seeded?.state) { const s2 = formatCloudState(seeded.state); rememberConfirmed(s2); return s2; }
      } catch (error) {
        serverNeedsSeed = true;
        console.warn("Não foi possível gravar a versão atual no armazenamento permanente:", error);
      }
    }

    return state;
  } catch (err: any) {
    // Sessão recusada (comum logo após uma atualização do site): a tela precisa
    // pedir login de novo, senão fica "logada" só com a cópia local e nada volta ao servidor.
    if (/Sessão expirada|401/.test(String(err?.message || ""))) throw err;
    try {
      const firebaseState = await readFirebaseMirror();
      if (firebaseState && Array.isArray(firebaseState.businesses) && Array.isArray(firebaseState.franchises)) {
        const recovered = formatCloudState(firebaseState);
        try {
          localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(recovered)));
        } catch (e) {}
        return recovered;
      }
    } catch (firebaseError) {
      console.warn("Could not recover state from Firebase mirror:", firebaseError);
    }
    try {
      const fallback = getLocalFallbackState();
      if (fallback && ((fallback.franchises && fallback.franchises.length > 0) || (fallback.businesses && fallback.businesses.length > 0))) {
        return fallback;
      }
    } catch {}
    console.warn("Could not reach /api/state:", err);
    throw err;
  }
}

export async function fetchConfigs(): Promise<{ configs: ConfigItem[]; lastUpdated: string }> {
  const res = await fetchWithTimeout("/api/config");
  return safeResponseJSON(res, "Failed to fetch configs");
}

export async function updateSingleConfig(key: string, value: any, modifiedBy?: string, userId?: string) {
  const res = await fetchWithTimeout(`/api/config/${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value, modifiedBy, userId }),
  });
  const result = await safeResponseJSON(res, "Failed to update configuration");
  if (result?.state) await mirrorInBackground(formatCloudState(result.state));
  return result;
}

export async function saveCloudConfig(
  key: string,
  value: any,
  category: string,
  label: string,
  modifiedBy: string,
  userId?: string
): Promise<CloudState> {
  const result = await updateSingleConfig(key, value, modifiedBy, userId);
  return result?.state ? formatCloudState(result.state) : fetchServerState();
}

export async function updateBulkConfig(updates: Array<{ key: string; value: any }>, modifiedBy?: string, userId?: string) {
  const res = await fetchWithTimeout("/api/config/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ updates, modifiedBy, userId }),
  });
  const result = await safeResponseJSON(res, "Failed to bulk update configurations");
  if (result?.state) await mirrorInBackground(formatCloudState(result.state));
  return result;
}

export async function fetchAuditLogs(limite = 50): Promise<{ auditLogs: AuditLog[] }> {
  try {
    const res = await fetchWithTimeout(`/api/config/audit?limite=${limite}`, {}, 8000);
    return await safeResponseJSON(res, "Failed to fetch audit logs");
  } catch (e) {
    return { auditLogs: [] };
  }
}

let stateSyncChain: Promise<void> = Promise.resolve();

/** Seções que o Dono/Equipe reenviam junto quando o servidor não tem cópia permanente. */
const SEED_SECTIONS = [
  "businesses", "franchises", "employees", "manualEntries", "bills", "dreParams", "paymentMethods", "businessRules",
  "royalties", "matrizFunds", "royaltyHistory", "vtConfigs", "systemSettings", "products", "suppliers", "intercompanyRules",
  "notasFiscais", "restauranteParams", "nfeCertVault",
  "planoContas", "atasReunioes", "chamados", "baseConhecimento", "relatoriosAgendados",
] as const;

function currentProfile(actor?: { profile?: string }): string {
  if (actor?.profile) return String(actor.profile).toLowerCase();
  try {
    const raw = sessionStorage.getItem("gestao_user_session") || localStorage.getItem("gestao_user_session");
    return String(raw ? JSON.parse(raw)?.profile || "" : "").toLowerCase();
  } catch { return ""; }
}

/* ---------- Fila de alterações que ainda não chegaram ao servidor (nada se perde) ---------- */
const FILA_KEY = "gestaofranquias_fila_salvar_v1";
export const MSG_GUARDADO = "O servidor não respondeu agora. Sua alteração ficou guardada neste aparelho e será salva sozinha assim que a conexão voltar — não precisa refazer, e não limpe os dados do navegador.";
type ItemFila = { section: string; data: any; base?: string; user?: string; userProfile?: string; userTenant?: string; userLogin?: string; em: string; tentativas?: number };
function lerFila(): ItemFila[] {
  try { const f = JSON.parse(localStorage.getItem(FILA_KEY) || "[]"); return Array.isArray(f) ? f : []; } catch { return []; }
}
function gravarFila(f: ItemFila[]) {
  try { if (f.length) localStorage.setItem(FILA_KEY, JSON.stringify(f)); else localStorage.removeItem(FILA_KEY); } catch {}
  try { window.dispatchEvent(new CustomEvent("fila-salvar", { detail: { pendentes: f.length } })); } catch {}
}
function guardarNaFila(item: Omit<ItemFila, "em">) {
  const fila = lerFila();
  const anterior = fila.find((i) => i.section === item.section);
  // A lista mais nova da seção já contém as alterações anteriores; fica a base mais antiga (protege o que outros lançaram).
  const base = anterior?.base && item.base ? [anterior.base, item.base].sort()[0] : anterior?.base || item.base;
  gravarFila([...fila.filter((i) => i.section !== item.section), { ...item, base, em: new Date().toISOString() }]);
}
export function pendentesParaSalvar(): number { return lerFila().length; }
export function mensagemDeErroAmigavel(erro: unknown): string {
  const m = String((erro as any)?.message || erro || "");
  if (!m || /Failed to (sync|parse)|Failed to fetch|NetworkError|aborted|AbortError|timeout|Load failed|503|502|504/i.test(m)) return "Não foi possível falar com o servidor agora. Confira a internet e tente de novo em instantes.";
  return m;
}
let enviandoFila = false;
/** Envia o que ficou guardado. Chamada sozinha a cada 20 s, ao voltar a internet e ao voltar para a aba. */
export async function enviarFila(): Promise<CloudState | null> {
  if (enviandoFila) return null;
  const fila = lerFila();
  if (!fila.length) return null;
  enviandoFila = true;
  let ultimo: CloudState | null = null;
  try {
    for (const item of fila) {
      const envio = async () => {
        const res = await fetchWithTimeout("/api/state/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section: item.section, data: rebasearParaEnvio(item.section, item.data), base: item.base, user: item.user, userProfile: item.userProfile, userTenant: item.userTenant, userLogin: item.userLogin }) }, 45000);
        if (!res.ok) {
          const err = await safeResponseJSON(res, "Falha ao salvar").catch((e) => e);
          const msg = String(err?.error || err?.message || res.status);
          // Recusa definitiva (permissão, dado inválido): sai da fila para não travar as outras; o motivo fica no aviso.
          if (res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status)) { gravarFila(lerFila().filter((i) => i.em !== item.em)); throw Object.assign(new Error(msg), { definitivo: true }); }
          throw new Error(msg);
        }
        const r = await safeResponseJSON(res, "Falha ao salvar");
        gravarFila(lerFila().filter((i) => i.em !== item.em));
        if (r?.state) { ultimo = formatCloudState(r.state); rememberConfirmed(ultimo); }
      };
      const vez = stateSyncChain.then(envio, envio);
      stateSyncChain = vez.then(() => undefined, () => undefined);
      try { await vez; } catch (e: any) {
        if (e?.definitivo) { try { window.dispatchEvent(new CustomEvent("fila-recusada", { detail: { secao: item.section, motivo: e.message } })); } catch {} continue; }
        break; // servidor ainda fora: tenta de novo depois
      }
    }
  } finally { enviandoFila = false; }
  if (ultimo) { try { window.dispatchEvent(new CustomEvent("fila-salva", { detail: ultimo })); } catch {} }
  return ultimo;
}
if (typeof window !== "undefined") {
  try {
    window.setInterval(() => { void enviarFila(); }, 20000);
    window.addEventListener("online", () => { void enviarFila(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void enviarFila(); });
    window.setTimeout(() => { void enviarFila(); }, 4000);
  } catch {}
}

function rebasearParaEnvio(section: string, dados: any): any {
  if (!latestConfirmedState || !SECOES_REBASE.has(section)) return dados;
  const baseDaTela = acharBase(historicoEstados, section, dados);
  const novo = (latestConfirmedState as any)[section];
  if (!baseDaTela || baseDaTela.lastUpdated === latestConfirmedState.lastUpdated || novo === undefined) return dados;
  try { return rebase3((baseDaTela as any)[section], dados, novo); } catch { return dados; }
}
const SECOES_REBASE = new Set(["businesses", "franchises", "employees", "users", "manualEntries", "bills", "products", "suppliers", "intercompanyRules", "notasFiscais", "matrizFunds", "royaltyHistory", "paymentMethods", "planoContas", "atasReunioes", "chamados", "baseConhecimento", "relatoriosAgendados", "dreParams", "vtConfigs", "restauranteParams", "royalties", "permissions"]);
export async function syncStateSection(section: string, dadosOriginais: any, user?: string, actor?: { profile?: string; tenant?: string; login?: string }, credential?: { userId: string; password: string }): Promise<CloudState> {
  const operation = async (): Promise<CloudState> => {
    // Sem cópia permanente no servidor, cada instância pode ter acordado com dados antigos.
    // Então o Dono envia junto a versão completa que a tela já confirmou: o servidor responde
    // com os dados certos e nada some ao salvar.
    const ephemeral = serverStorageMode === "ephemeral-fallback";
    const canSeed = (ephemeral || serverNeedsSeed) && !credential && latestConfirmedState && ["dono", "equipe", "admin"].includes(currentProfile(actor));
    // A tela pode ter montado a lista a partir de uma versão antiga (ex.: várias conciliações seguidas, ou outra aba).
    // Aplica só o que ESTA ação mudou por cima da versão mais nova: nada do que já foi salvo é desfeito.
    const data = credential ? dadosOriginais : rebasearParaEnvio(section, dadosOriginais);
    let payload: any = { section, data, base: baseAtual(), user, userProfile: actor?.profile, userTenant: actor?.tenant, userLogin: actor?.login, credential };
    if (canSeed) {
      const batch: Record<string, any> = {};
      for (const key of SEED_SECTIONS) {
        const value = (latestConfirmedState as any)[key];
        if (value !== undefined) batch[key] = value;
      }
      if (SEED_SECTIONS.includes(section as any)) {
        batch[section] = data;
        payload = { batch, base: baseAtual(), user, userProfile: actor?.profile, userTenant: actor?.tenant, userLogin: actor?.login };
      } else {
        // Seção fora da lista (ex.: acessos): primeiro alinha o servidor, depois grava a seção.
        await fetchWithTimeout("/api/state/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batch, base: baseAtual(), user }) }, 45000).catch(() => undefined);
      }
    }
    const res = await fetchWithTimeout("/api/state/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, 45000);
    if (!res.ok) {
      const err = await safeResponseJSON(res, "Failed to sync state section").catch((e) => e);
      throw new Error(err?.message || err?.error || "Failed to sync state section");
    }
    const result = await safeResponseJSON(res, "Failed to parse sync response");
    if (result?.state) {
      // O backend acabou de confirmar a gravação; não mesclar uma leitura
      // antiga do Firebase por cima da resposta, especialmente em exclusões.
      const state = formatCloudState(result.state);
      if (ephemeral) {
        // Sem cópia permanente no servidor, o espelho na nuvem é o que guarda o dado:
        // só confirma o salvamento depois de gravar nele.
        rememberConfirmed(state);
        await writeFirebaseMirror(state).catch(() => false);
      } else {
        await mirrorInBackground(state);
      }
      return state;
    }
    return fetchServerState();
  };

  const baseNaHora = baseAtual();
  // Uma falha passageira (rede, servidor acordando) é repetida sozinha: o usuário não precisa clicar de novo.
  const withRetry = async (): Promise<CloudState> => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await operation();
      } catch (error: any) {
        lastError = error;
        const msg = String(error?.message || "");
        const permanent = /inválid|não pode|não podem|Operadores|franqueado só|perfil|credencial|Sessão|login/i.test(msg);
        if (permanent) throw error;
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
      }
    }
    // Falha passageira mesmo depois de 3 tentativas: a alteração NÃO se perde. Fica guardada neste aparelho
    // e é enviada sozinha assim que o servidor responder (com a mesma regra que protege o que outras pessoas fizeram).
    if (!credential) {
      guardarNaFila({ section, data: dadosOriginais, base: baseNaHora, user, userProfile: actor?.profile, userTenant: actor?.tenant, userLogin: actor?.login });
      throw new Error(MSG_GUARDADO);
    }
    throw new Error(mensagemDeErroAmigavel(lastError));
  };
  const queuedOperation = stateSyncChain.then(withRetry, withRetry);
  stateSyncChain = queuedOperation.then(() => undefined, () => undefined);
  return queuedOperation;
}

export async function saveDreParams(tenantId: string, params: DreParams, userName: string, userId?: string, baseDreParams?: Record<string, DreParams>, actor?: { profile?: string; tenant?: string; login?: string }): Promise<CloudState> {
  const currentDreParams = baseDreParams || latestConfirmedState?.dreParams || (await fetchServerState()).dreParams;
  const updatedDreParams = {
    ...currentDreParams,
    [tenantId]: params,
  };
  return syncStateSection("dreParams", updatedDreParams, userName, actor);
}

export async function savePaymentRules(methods: PaymentMethod[], rules: BusinessRule, userName: string, userId?: string): Promise<CloudState> {
  await syncStateSection("paymentMethods", methods, userName);
  return syncStateSection("businessRules", rules, userName);
}

export async function saveVtConfig(tenantId: string, config: VTConfig, userName: string, userId?: string): Promise<CloudState> {
  const currentState = latestConfirmedState || (await fetchServerState());
  const updated = {
    ...currentState.vtConfigs,
    [tenantId]: config,
  };
  return syncStateSection("vtConfigs", updated, userName);
}

export async function saveRoyalties(rates: Record<string, number>, userName: string, userId?: string): Promise<CloudState> {
  return syncStateSection("royalties", rates, userName);
}

export async function saveFranchises(franchises: FranchiseUnit[], userName: string): Promise<CloudState> {
  return syncStateSection("franchises", franchises, userName);
}

export async function saveBusinesses(businesses: Business[], userName: string): Promise<CloudState> {
  return syncStateSection("businesses", businesses, userName);
}

export async function saveSuppliers(suppliers: RegisteredSupplier[], userName: string, actor?: { profile?: string; tenant?: string; login?: string }): Promise<CloudState> {
  return syncStateSection("suppliers", suppliers, userName, actor);
}

export async function saveProducts(products: HomologatedProduct[], userName: string, actor?: { profile?: string; tenant?: string; login?: string }): Promise<CloudState> {
  return syncStateSection("products", products, userName, actor);
}

export async function saveSystemSettings(settings: SystemSettings, userName: string, userId?: string): Promise<CloudState> {
  return syncStateSection("systemSettings", settings, userName);
}

export async function saveIntercompanyRules(rules: IntercompanyRule[], userName: string): Promise<CloudState> {
  return syncStateSection("intercompanyRules", rules, userName);
}

export async function resetDatabase(): Promise<CloudState> {
  const res = await fetchWithTimeout("/api/state/reset", { 
    method: "POST", 
    headers: { "Content-Type": "application/json" }, 
    body: JSON.stringify({ confirm: "RESETAR_BASE" }) 
  });
  if (!res.ok) throw new Error("Failed to reset database");
  return fetchServerState();
}

export async function clearOperationalData(): Promise<CloudState> {
  const res = await fetchWithTimeout("/api/state/clear-operational", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: "APAGAR DADOS OPERACIONAIS" }),
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload?.error || "Não foi possível apagar os dados operacionais.");
  }
  const payload = await safeResponseJSON(res, "Não foi possível ler o estado após a limpeza.");
  rememberClearMark(payload?.state?.operationalClearedAt, payload?.state?.operationalClearToken);
  const state = formatCloudState(payload?.state || payload);
  await writeFirebaseMirror(state, { allowEmptyReset: true });
  try {
    localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(state)));
    localStorage.removeItem("sofiacfo_cloud_state");
  } catch (e) {}
  return state;
}

/* ---------- Cópias de segurança guardadas na nuvem (antes de apagar e uma por dia) ---------- */
export interface CopiaSeguranca { id: string; tipo: "dia" | "antes_apagar"; criadaEm: string; motivo: string; quem?: string }
export async function listarCopias(): Promise<CopiaSeguranca[]> {
  const res = await fetchWithTimeout("/api/copias", {}, 30000);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.error || "Não foi possível listar as cópias.");
  return payload.copias || [];
}
export async function previaRestauracao(id: string, unitIds: string[]): Promise<{ total: number; contagem: Record<string, number>; parametros: number; unidadesNaCopia: Array<{ id: string; name: string }>; excluidosDeProposito?: number; voltar?: { total: number; novos: number; alterados: number } }> {
  const res = await fetchWithTimeout("/api/copias/previa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, unitIds }) }, 30000);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.error || "Não foi possível abrir a cópia.");
  return payload;
}
export async function restaurarDaCopia(id: string, unitIds: string[], modo: "faltando" | "voltar" = "faltando"): Promise<{ state: CloudState; restaurados: number }> {
  const res = await fetchWithTimeout("/api/copias/restaurar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, unitIds, confirm: "RESTAURAR", modo }) }, 60000);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.error || "Não foi possível restaurar.");
  const state = formatCloudState(payload.state);
  rememberConfirmed(state);
  try { localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(state))); } catch {}
  return { state, restaurados: Number(payload.restaurados) || 0 };
}

/** Exclui unidades (ou uma marca e todas as unidades dela) com todos os dados delas. Guarda cópia antes. */
export async function excluirUnidadesOuMarca(pedido: { unitIds?: string[]; marcaId?: string }): Promise<{ state: CloudState; apagados: number; unidades: string[] }> {
  const res = await fetchWithTimeout("/api/unidades/excluir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...pedido, confirm: "EXCLUIR" }) }, 45000);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.error || "Não foi possível excluir.");
  const state = formatCloudState(payload.state);
  rememberConfirmed(state);
  try { localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(state))); } catch {}
  return { state, apagados: Number(payload.apagados) || 0, unidades: payload.unidades || [] };
}

/** Apaga só os dados escolhidos das unidades escolhidas. Devolve o novo estado e a cópia do que saiu. */
export async function clearUnitsData(pedido: { unitIds: string[]; itens: string[]; inicio?: string; fim?: string }): Promise<{ state: CloudState; apagados: number; copia: any }> {
  const res = await fetchWithTimeout("/api/state/clear-units", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...pedido, confirm: "APAGAR DADOS DA UNIDADE" }),
  }, 45000);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload?.error || "Não foi possível apagar os dados das unidades.");
  const state = formatCloudState(payload.state);
  rememberConfirmed(state);
  try { localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(state))); } catch {}
  return { state, apagados: Number(payload.apagados) || 0, copia: payload.copia };
}

export async function createManualEntryAPI(entry: Partial<ManualEntry>) {
  const res = await fetchWithTimeout("/api/entries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
  return safeResponseJSON(res, "Failed to create entry");
}

export async function createManualEntriesBulkAPI(entries: Array<Partial<ManualEntry>>) {
  const res = await fetchWithTimeout("/api/entries/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entries }),
  });
  return safeResponseJSON(res, "Failed to create bulk entries");
}

function manualEntryIdentity(entry: Pick<ManualEntry, "tenant" | "date" | "value" | "desc" | "turno"> & { type?: string }): string {
  const normalizedText = String(entry.desc || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
  const numericValue = Number(entry.value);
  const valueKey = Number.isFinite(numericValue) ? numericValue.toFixed(2) : String(entry.value || "");
  return [String(entry.tenant || "dono"), String(entry.date || "").slice(0, 10), String(entry.type || "").toLowerCase(), valueKey, normalizedText, entry.turno || ""].join("|");
}

async function persistReturnedState(state: CloudState): Promise<CloudState> {
  const formatted = formatCloudState(state);
  await mirrorInBackground(formatted);
  return formatted;
}

export async function createManualEntry(entry: Partial<ManualEntry>, userName?: string, userId?: string): Promise<CloudState> {
  let backendState: any = null;
  try {
    const result = await createManualEntryAPI(entry);
    if (result?.state) backendState = result.state;
  } catch (err) {
    console.warn("Backend create entry API notice, syncing directly with cloud:", err);
  }

  // A resposta do backend acabou de confirmar a gravação e contém o ID real,
  // as deduplicações e a classificação intercompany. Nunca a substitua por
  // uma leitura possivelmente atrasada do espelho Firebase.
  if (backendState) return persistReturnedState(backendState);

  const currentState = (await readFirebaseMirror()) || getLocalFallbackState();
  const currentEntries = Array.isArray(currentState.manualEntries) ? currentState.manualEntries : [];
  const newEntry: ManualEntry = {
    id: entry.id || `m_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    tenant: entry.tenant || "dono",
    type: entry.type || "despesa",
    date: entry.date || new Date().toISOString().slice(0, 10),
    value: Number(entry.value) || 0,
    desc: entry.desc || "Lançamento",
    turno: entry.turno,
    apelido: entry.apelido,
    catId: entry.catId || (entry.type === "entrada" ? "receita" : "outros"),
    catName: entry.catName || "Despesa",
    pay: entry.pay || "pix",
    note: entry.note,
    sourceFile: entry.sourceFile,
    conciliationStatus: entry.conciliationStatus || "matched",
    isIntercompany: entry.isIntercompany,
    excludedFromDre: entry.excludedFromDre,
    intercompanyRuleId: entry.intercompanyRuleId,
    intercompanyReason: entry.intercompanyReason,
    counterpartyDocument: entry.counterpartyDocument,
    sourceAccount: entry.sourceAccount,
    destinationAccount: entry.destinationAccount,
    created: entry.created || new Date().toISOString(),
  };

  const updatedEntries = [newEntry, ...currentEntries.filter((e) => e.id !== newEntry.id)];
  const updatedState: CloudState = {
    ...(backendState ? formatCloudState(backendState) : currentState),
    manualEntries: updatedEntries,
    lastUpdated: new Date().toISOString(),
  };

  await writeFirebaseMirror(updatedState);
  try {
    localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(updatedState)));
  } catch {}

  return updatedState;
}

export async function createManualEntriesBulk(entries: Array<Partial<ManualEntry>>, userName?: string, userId?: string): Promise<CloudState> {
  let backendState: any = null;
  try {
    const result = await createManualEntriesBulkAPI(entries);
    if (result?.state) backendState = result.state;
  } catch (err) {
    console.warn("Backend bulk entry API notice, syncing directly with cloud:", err);
  }

  // O backend é a fonte autoritativa da importação: ele gera os IDs finais,
  // ignora duplicatas e aplica as regras LAVO/intercompany. Recriar as linhas
  // no cliente fazia a mesma base aparecer com outros IDs e podia reintroduzir
  // um espelho Firebase antigo nas demais telas.
  if (backendState) return persistReturnedState(backendState);

  const currentState = (await readFirebaseMirror()) || getLocalFallbackState();
  const existingEntries = Array.isArray(currentState.manualEntries) ? currentState.manualEntries : [];
  const now = Date.now();

  const knownIdentities = new Set(existingEntries.map((entry) => manualEntryIdentity(entry)));
  const newFullEntries: ManualEntry[] = entries
    .map((e, idx) => ({
      id: e.id || `m_${now}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      tenant: e.tenant || "dono",
      type: e.type || "despesa",
      date: e.date || new Date().toISOString().slice(0, 10),
      value: Number(e.value) || 0,
      desc: e.desc || "Lançamento",
      turno: e.turno,
      apelido: e.apelido,
      catId: e.catId || (e.type === "entrada" ? "receita" : "outros"),
      catName: e.catName || "Despesa",
      pay: e.pay || "Importação",
      note: e.note,
      sourceFile: e.sourceFile,
      conciliationStatus: e.conciliationStatus || "matched",
      isIntercompany: e.isIntercompany,
      excludedFromDre: e.excludedFromDre,
      intercompanyRuleId: e.intercompanyRuleId,
      intercompanyReason: e.intercompanyReason,
      counterpartyDocument: e.counterpartyDocument,
      sourceAccount: e.sourceAccount,
      destinationAccount: e.destinationAccount,
      created: e.created || new Date().toISOString(),
    }))
    .filter((entry) => {
      const identity = manualEntryIdentity(entry);
      if (knownIdentities.has(identity)) return false;
      knownIdentities.add(identity);
      return true;
    });

  const newIds = new Set(newFullEntries.map((e) => e.id));
  const combinedEntries = [...newFullEntries, ...existingEntries.filter((e) => !newIds.has(e.id))];

  const stateToSave: CloudState = {
    ...(backendState ? formatCloudState(backendState) : currentState),
    manualEntries: combinedEntries,
    lastUpdated: new Date().toISOString(),
  };

  await writeFirebaseMirror(stateToSave);
  try {
    localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(stateToSave)));
  } catch {}

  return stateToSave;
}

export async function deleteManualEntryAPI(id: string) {
  const res = await fetchWithTimeout(`/api/entries/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return safeResponseJSON(res, "Failed to delete entry");
}

export async function deleteManualEntry(id: string, userName?: string, userId?: string): Promise<CloudState> {
  let backendState: any = null;
  try {
    const result = await deleteManualEntryAPI(id);
    if (result?.state) backendState = result.state;
  } catch (err) {
    console.warn("Backend delete API notice, proceeding with cloud sync:", err);
  }
  if (backendState) return persistReturnedState(backendState);

  const currentState = (await readFirebaseMirror()) || getLocalFallbackState();
  const currentEntries = Array.isArray(currentState.manualEntries) ? currentState.manualEntries : [];
  const updatedEntries = currentEntries.filter((e: any) => e.id !== id);

  const updatedState: CloudState = {
    ...(backendState ? formatCloudState(backendState) : currentState),
    manualEntries: updatedEntries,
    lastUpdated: new Date().toISOString(),
  };

  await writeFirebaseMirror(updatedState);
  try {
    localStorage.setItem("gestaofranquias_cloud_state", JSON.stringify(sanitizeClientValue(updatedState)));
  } catch {}

  return updatedState;
}

/** Devolve ao servidor os acessos guardados na cópia durável (após reinícios). */
export async function restoreAccessVault(): Promise<void> {
  try {
    // Pergunta antes ao servidor se a cópia do Firebase vale aqui (no teste local ela fica desligada).
    if (serverStorageMode === undefined) await fetchHealth();
    const mirror = await readFirebaseMirror(4000);
    if (!mirror?.accessVault) return;
    await fetchWithTimeout("/api/auth/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vault: mirror.accessVault }),
    }, 8000);
  } catch {}
}

/** Chave pública do reCAPTCHA (null = desligado). */
export async function captchaConfigAPI(): Promise<string | null> {
  try { const r = await fetch("/api/auth/captcha", { credentials: "include" }); const j = await r.json(); return j?.siteKey || null; } catch { return null; }
}

export async function loginAPI(username: string, password: string, captchaToken?: string) {
  await restoreAccessVault();
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, ...(captchaToken ? { captchaToken } : {}) }),
    credentials: "include",
  });
  const data = await safeResponseJSON(res, "Credenciais inválidas").catch((error: Error) => {
    throw Object.assign(error, { status: res.status, retryAfter: res.headers.get("Retry-After") });
  });
  if (data?.token) {
    setAuthToken(data.token);
  }
  return data;
}

/** "Esqueci minha senha": o servidor manda um link para o e-mail cadastrado. */
export async function pedirNovaSenhaAPI(login: string): Promise<{ ok: boolean; message: string }> {
  const res = await fetch("/api/auth/esqueci-senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login }), credentials: "include" });
  return safeResponseJSON(res, "Não foi possível pedir a nova senha.");
}

/** Grava a nova senha usando o código do link recebido por e-mail. */
export async function redefinirSenhaAPI(u: string, token: string, senha: string): Promise<{ ok: boolean; login: string; message: string }> {
  const res = await fetch("/api/auth/redefinir-senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ u, token, senha }), credentials: "include" });
  return safeResponseJSON(res, "Não foi possível alterar a senha.");
}

export async function verifyMfaAPI(payload: { challengeToken?: string; setupToken?: string; secret?: string; code: string }) {
  const res = await fetch("/api/auth/mfa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    credentials: "include",
  });
  const data = await safeResponseJSON(res, "Não foi possível validar o MFA");
  if (data?.token) {
    setAuthToken(data.token);
  }
  return data;
}

export async function logoutAPI() {
  setAuthToken("");
  const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  const result = await safeResponseJSON(res, "Não foi possível encerrar a sessão");
  try {
    ["sofiacfo_cloud_state", "gestaofranquias_cloud_state", "sofiacfo_user_session", "gestao_user_session", "gestao_auth_token"].forEach((key) => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
  } catch {}
  return result;
}

export const loginApi = loginAPI;

export function subscribeToEvents(onUpdate: (state: CloudState) => void, onStorageStatus?: (durable: boolean) => void): () => void {
  let pollInterval: any = null;
  let pollInFlight = false;

  // Atualização a cada 45 s e só com a aba visível (antes 8 s: gastava o limite gratuito do armazenamento).
  // Ao voltar para a aba, atualiza na hora.
  const visivel = () => typeof document === "undefined" || document.visibilityState === "visible";
  const aoVoltar = () => { if (visivel()) void tick(); };
  try { document.addEventListener("visibilitychange", aoVoltar); } catch {}
  const tick = async () => {
    if (pollInFlight || !visivel()) return;
    pollInFlight = true;
    try {
      const [fresh, health] = await Promise.all([fetchServerState(), fetchHealth()]);
      onUpdate(fresh);
      onStorageStatus?.(health?.storage === "durable");
    } catch (e) {
      console.warn("Periodic sync poll failed:", e);
    } finally {
      pollInFlight = false;
    }
  };
  pollInterval = setInterval(() => { void tick(); }, 45000);

  return () => {
    try { document.removeEventListener("visibilitychange", aoVoltar); } catch {}
    if (pollInterval) {
      clearInterval(pollInterval);
    }
  };
}

/** Cópia de segurança: todos os dados de negócio (sem senhas nem tokens) num arquivo. */
export function montarCopiaSeguranca(state: CloudState): string {
  const dados: Record<string, any> = {};
  for (const key of SEED_SECTIONS) if ((state as any)[key] !== undefined && key !== "nfeCertVault") dados[key] = (state as any)[key];
  return JSON.stringify({ tipo: "gestao-franquias-backup", versao: 1, geradoEm: new Date().toISOString(), lastUpdated: state.lastUpdated, dados: sanitizeClientValue(dados) }, null, 2);
}

/** Restaura um arquivo de backup: só devolve o que está faltando (nunca apaga nem troca o que existe). */
export async function restaurarCopiaSeguranca(conteudo: string): Promise<CloudState> {
  let parsed: any;
  try { parsed = JSON.parse(conteudo); } catch { throw new Error("Arquivo inválido: não é uma cópia de segurança do sistema."); }
  if (parsed?.tipo !== "gestao-franquias-backup" || !parsed?.dados || typeof parsed.dados !== "object") {
    throw new Error("Arquivo inválido: não é uma cópia de segurança do sistema.");
  }
  const res = await fetchWithTimeout("/api/copias/restaurar-arquivo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ arquivo: parsed, confirm: "RESTAURAR" }) }, 60000);
  const result = await safeResponseJSON(res, "Não foi possível restaurar a cópia.");
  if (!res.ok) throw new Error(result?.error || "Não foi possível restaurar a cópia.");
  const state = formatCloudState(result.state);
  rememberConfirmed(state);
  return state;
}

/** Baixa uma cópia do servidor como arquivo de backup neste computador. */
export async function baixarCopiaDoServidor(id: string): Promise<void> {
  const res = await fetchWithTimeout("/api/copias/baixar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }, 45000);
  const r = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(r?.error || "Não foi possível baixar a cópia.");
  const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `backup-franquias-${id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Backup na hora, guardado no servidor (aparece na lista de cópias). */
export async function fazerBackupAgora(): Promise<{ id: string; criadaEm: string }> {
  const res = await fetchWithTimeout("/api/copias/agora", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }, 45000);
  const r = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(r?.error || "Não foi possível fazer o backup agora.");
  return r;
}

// ── Mensagem de erro na tela (para o cliente tirar print) ────────────────
export interface ErroSistema { codigo?: string; mensagem: string; status?: number; rota?: string; tela?: string; quando?: string }
/** Mostra o cartão de erro (ErroNaTela) com código, hora e onde aconteceu. */
export function avisarErroSistema(e: ErroSistema): void {
  try { window.dispatchEvent(new CustomEvent<ErroSistema>("erro-sistema", { detail: { ...e, quando: e.quando || new Date().toISOString() } })); } catch {}
}
export const codigoErroLocal = () => `E-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

// ── Log de erros ──────────────────────────────────────────────────────────
const errosEnviados = new Map<string, number>();
/** Envia um erro da tela para o log (sem travar nada; repete no máximo 1 vez por minuto). */
export function reportarErroTela(mensagem: string, detalhe?: string, tela?: string, codigo?: string): void {
  try {
    const chave = `${tela || ""}|${mensagem}`.slice(0, 300);
    const agora = Date.now();
    if ((errosEnviados.get(chave) || 0) > agora - 60000) return;
    errosEnviados.set(chave, agora);
    void fetchWithTimeout("/api/erros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensagem: String(mensagem).slice(0, 500), detalhe: String(detalhe || "").slice(0, 1500), tela: tela || "", codigo, rota: typeof location !== "undefined" ? location.pathname + location.hash : "" }),
    }, 10000).catch(() => undefined);
  } catch {}
}

export async function buscarLogErros(): Promise<any[]> {
  const res = await fetchWithTimeout("/api/erros", { method: "GET" }, 20000);
  const data = await safeResponseJSON(res, "Não foi possível carregar o log de erros.");
  return Array.isArray(data?.erros) ? data.erros : [];
}

// ── Freelancers, reembolsos e aprovações ─────────────────────────────────
async function postJson(url: string, body: any, erroPadrao: string): Promise<any> {
  const res = await fetchWithTimeout(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 60000);
  return safeResponseJSON(res, erroPadrao);
}
export async function salvarFreelancerAPI(f: any): Promise<{ freelancer: any; state: CloudState }> {
  const r = await postJson("/api/freelancers", f, "Não foi possível salvar o freelancer.");
  return { freelancer: r.freelancer, state: formatCloudState(r.state) };
}
export async function criarSolicitacaoAPI(s: any): Promise<{ solicitacao: any; state: CloudState }> {
  const r = await postJson("/api/solicitacoes", s, "Não foi possível enviar a solicitação.");
  return { solicitacao: r.solicitacao, state: formatCloudState(r.state) };
}
export async function acaoSolicitacaoAPI(id: string, acao: "aprovar" | "recusar" | "pagar" | "cancelar", extra: Record<string, any> = {}): Promise<{ solicitacao: any; state: CloudState }> {
  const r = await postJson(`/api/solicitacoes/${encodeURIComponent(id)}/acao`, { acao, ...extra }, "Não foi possível concluir a ação.");
  return { solicitacao: r.solicitacao, state: formatCloudState(r.state) };
}

/** Reduz fotos (máx. 1600 px, JPG) antes de enviar; PDF vai como está (até 3 MB). */
async function prepararArquivo(file: File): Promise<{ tipo: string; base64: string; nome: string }> {
  const paraBase64 = (buf: ArrayBuffer) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (file.size > 3 * 1024 * 1024) throw new Error("PDF grande demais (máximo 3 MB).");
    return { tipo: "application/pdf", base64: paraBase64(await file.arrayBuffer()), nome: file.name };
  }
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error("Envie foto ou PDF.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error("Não foi possível abrir a foto (formato não suportado pelo navegador).")); i.src = url; });
    const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * escala); canvas.height = Math.round(img.naturalHeight * escala);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob: Blob = await new Promise((ok, erro) => canvas.toBlob((b) => (b ? ok(b) : erro(new Error("Falha ao preparar a foto."))), "image/jpeg", 0.78));
    return { tipo: "image/jpeg", base64: paraBase64(await blob.arrayBuffer()), nome: file.name.replace(/\.[^.]+$/, "") + ".jpg" };
  } finally { URL.revokeObjectURL(url); }
}
export async function enviarAnexoAPI(file: File, tenantId: string): Promise<{ id: string; nome: string; tipo: string; tamanho: number }> {
  const p = await prepararArquivo(file);
  const r = await postJson("/api/anexos", { nome: p.nome, tipo: p.tipo, dataBase64: p.base64, tenantId }, "Não foi possível enviar o arquivo.");
  return r.anexo;
}
/** Abre o anexo numa nova aba (com a sessão da pessoa). */
export async function abrirAnexoAPI(id: string): Promise<void> {
  const aba = window.open("", "_blank");
  const res = await fetchWithTimeout(`/api/anexos/${encodeURIComponent(id)}`, { method: "GET" }, 60000);
  if (!res.ok) { aba?.close(); const d = await res.json().catch(() => ({})); throw new Error(d?.error || "Não foi possível abrir o anexo."); }
  const url = URL.createObjectURL(await res.blob());
  if (aba) aba.location.href = url; else window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function excluirFechamentoAPI(id: string, atualizadoEm?: string): Promise<CloudState> {
  const r = await postJson("/api/vendas/excluir", { id, atualizadoEm }, "Não foi possível excluir o fechamento.");
  return formatCloudState(r.state);
}

export async function salvarVendaAPI(v: any): Promise<{ venda: any; state: CloudState }> {
  const r = await postJson("/api/vendas", v, "Não foi possível salvar as vendas.");
  return { venda: r.venda, state: formatCloudState(r.state) };
}

/** Análise do fechamento de caixa pela IA (Claude). Lança erro com `naoConfigurada` se a chave não existe. */
export async function analisarFechamentoIA(payload: any): Promise<{ resumo: string; alertas: Array<{ nivel: "erro" | "atencao" | "ok"; campo: string; mensagem: string }>; modelo?: string }> {
  const res = await fetchWithTimeout("/api/ia/fechamento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, 65000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || "Não foi possível analisar com a IA."), { naoConfigurada: Boolean(data?.naoConfigurada) });
  return data;
}

export async function statusIA(): Promise<{ configurada: boolean; provedores: string[] }> {
  const res = await fetchWithTimeout("/api/ia/status", {}, 15000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Não foi possível ver a IA.");
  return data;
}

export async function perguntarAssistenteIA(payload: { tela: "fechamento" | "aprovacoes" | "erros" | "contas"; tenantId?: string; contexto?: unknown; conversa: Array<{ papel: "usuario" | "assistente"; texto: string }> }): Promise<{ resposta: string; modelo?: string; avisoIA?: string }> {
  const res = await fetchWithTimeout("/api/ia/assistente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, 65000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || "O assistente não respondeu agora."), { naoConfigurada: Boolean(data?.naoConfigurada) });
  return data;
}

// ── Contas a receber ──
export async function salvarContaReceberAPI(c: any): Promise<{ conta: any; state: CloudState }> {
  const r = await postJson("/api/contas-receber", c, "Não foi possível salvar a conta a receber.");
  return { conta: r.conta, state: formatCloudState(r.state) };
}
export async function acaoContaReceberAPI(id: string, acao: "receber" | "reabrir" | "cancelar" | "excluir", extra: Record<string, any> = {}): Promise<{ conta?: any; state: CloudState }> {
  const r = await postJson(`/api/contas-receber/${encodeURIComponent(id)}/acao`, { acao, ...extra }, "Não foi possível concluir a ação.");
  return { conta: r.conta, state: formatCloudState(r.state) };
}

// ── Histórico de alterações ──
export async function buscarHistoricoAPI(filtro: { registro?: string; secao?: string; limite?: number } = {}): Promise<any[]> {
  const q = new URLSearchParams(Object.entries(filtro).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]));
  const res = await fetchWithTimeout(`/api/historico?${q.toString()}`, { method: "GET" }, 20000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Não foi possível carregar o histórico.");
  return data.historico || [];
}

/** A IA completa a leitura de boleto/nota a partir do texto do PDF (quando estiver ligada). */
export async function lerDocumentoIA(texto: string): Promise<{ favorecido: string; descricao: string; valor: number; vencimento: string; cnpj: string; modelo?: string }> {
  const res = await fetchWithTimeout("/api/ia/documento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) }, 65000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "A IA não leu o documento.");
  return data;
}

/** Copia configurações (DRE, VT, restaurante, contas fixas) de uma loja modelo para outra. */
export async function clonarLojaAPI(origem: string, destino: string, itens: string[], substituir: boolean): Promise<{ feito: string[]; pulado: string[]; state: CloudState }> {
  const r = await postJson("/api/unidades/clonar", { origem, destino, itens, substituir }, "Não foi possível clonar a loja.");
  return { feito: r.feito, pulado: r.pulado, state: formatCloudState(r.state) };
}

export async function salvarReferenciaSegmentoAPI(segmento: string, faixas: any): Promise<CloudState> {
  const r = await postJson("/api/referencia-segmento", { segmento, faixas }, "Não foi possível salvar as faixas.");
  return formatCloudState(r.state);
}

// ── Notificações push ──
export async function pushChaveAPI(): Promise<{ publica: string; tipos: Array<{ id: string; nome: string; descricao: string; perfis: string[] }> }> {
  const res = await fetchWithTimeout("/api/push/chave", { method: "GET" }, 20000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "Não foi possível preparar as notificações.");
  return d;
}
export async function pushMinhasAPI(): Promise<{ inscricoes: Array<{ id: string; endpoint: string; tipos: string[]; aparelho?: string; criadoEm: string; ultimoEnvio?: string }>; padrao: string[] }> {
  const res = await fetchWithTimeout("/api/push/minhas", { method: "GET" }, 20000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "Não foi possível ler as notificações.");
  return d;
}
export const pushInscreverAPI = (subscription: any, tipos: string[] | undefined, aparelho: string) => postJson("/api/push/inscrever", { subscription, tipos, aparelho }, "Não foi possível ativar as notificações.");
export const pushPreferenciasAPI = (endpoint: string, tipos: string[]) => postJson("/api/push/preferencias", { endpoint, tipos }, "Não foi possível salvar.");
export const pushSairAPI = (endpoint: string) => postJson("/api/push/sair", { endpoint }, "Não foi possível desativar.");
export const pushTesteAPI = (): Promise<{ enviados: number; falharam: number }> => postJson("/api/push/teste", {}, "Não foi possível enviar o teste.");

// ── Configuração da IA (chave salva no sistema) ──
export interface SituacaoIA { ativos: string[]; preferido: string | null; provedores: Array<{ id: string; nome: string; configurado: boolean; origem: "vercel" | "sistema" | null; final: string | null; salvaEm: string | null; salvaPor: string | null; precisaSalvarDeNovo: boolean }> }
export async function iaConfigAPI(): Promise<SituacaoIA> {
  const res = await fetchWithTimeout("/api/ia/config", { method: "GET" }, 20000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "Não foi possível ler a configuração da IA.");
  return d;
}
export const iaSalvarChaveAPI = (provedor: string, chave: string): Promise<SituacaoIA> => postJson("/api/ia/config", { provedor, chave }, "Não foi possível salvar a chave.");
export const iaRemoverChaveAPI = (provedor: string): Promise<SituacaoIA> => postJson("/api/ia/config", { provedor, remover: true }, "Não foi possível remover a chave.");
export const iaPreferidoAPI = (preferido: string): Promise<SituacaoIA> => postJson("/api/ia/config", { preferido }, "Não foi possível salvar.");
export const iaTestarAPI = (provedor: string): Promise<{ ok: boolean; mensagem: string }> => postJson("/api/ia/config/testar", { provedor }, "Não foi possível testar.");

/** Agente de IA (qualquer tela): responde com os dados que a pessoa enxerga; funciona mesmo sem chave de IA. */
export async function perguntarAgenteAPI(payload: { conversa: Array<{ papel: "usuario" | "assistente"; texto: string }>; tenantId?: string; businessId?: string; tela?: string }): Promise<{ resposta: string; acoes: Array<{ rotulo: string; tela: string }>; modelo: string; modo: "ia" | "basico" }> {
  const res = await fetchWithTimeout("/api/ia/agente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, 65000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "O assistente não respondeu agora.");
  return d;
}

export interface TelegramStatus { configurado: boolean; bot: string | null; origem: string | null; vinculado: boolean; desde: string | null; podeConfigurar: boolean; conversa?: boolean }
export async function telegramStatusAPI(): Promise<TelegramStatus> {
  const res = await fetchWithTimeout("/api/telegram/status", { method: "GET" }, 20000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "Não foi possível ler o Telegram.");
  return d;
}
export const telegramConfigAPI = (body: { token?: string; remover?: boolean }) => postJson("/api/telegram/config", body, "Não foi possível salvar o Telegram.");
export const telegramVincularAPI = (chatId?: string) => postJson("/api/telegram/vincular", chatId ? { chatId } : {}, "Não foi possível ligar o seu Telegram.");
export const telegramLigarConversaAPI = () => postJson("/api/telegram/ligar-conversa", {}, "Não foi possível ligar a conversa pelo chat.");
export async function telegramDiagnosticoAPI(): Promise<{ itens: Array<{ ok: boolean; titulo: string; detalhe: string }> }> {
  const res = await fetchWithTimeout("/api/telegram/diagnostico", { method: "GET" }, 25000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "Não foi possível fazer o diagnóstico.");
  return d;
}
export const telegramTestarAPI = () => postJson("/api/telegram/testar", {}, "Não foi possível enviar o teste.");
export const telegramDesvincularAPI = () => postJson("/api/telegram/desvincular", {}, "Não foi possível desligar.");

export interface WhatsAppStatus { configurado: boolean; numero: string | null; modelo: string | null; origem: string | null; vinculado: boolean; foneFinal: string | null; podeConfigurar: boolean }
export async function whatsappStatusAPI(): Promise<WhatsAppStatus> {
  const res = await fetchWithTimeout("/api/whatsapp/status", { method: "GET" }, 20000);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d?.error || "Não foi possível ler o WhatsApp.");
  return d;
}
export const whatsappConfigAPI = (body: { token?: string; phoneId?: string; modelo?: string; idioma?: string; remover?: boolean }) => postJson("/api/whatsapp/config", body, "Não foi possível salvar o WhatsApp.");
export const whatsappVincularAPI = (telefone: string) => postJson("/api/whatsapp/vincular", { telefone }, "Não foi possível cadastrar o seu WhatsApp.");
export const whatsappTestarAPI = () => postJson("/api/whatsapp/testar", {}, "Não foi possível enviar o teste.");
export const whatsappDesvincularAPI = () => postJson("/api/whatsapp/desvincular", {}, "Não foi possível desligar.");

export async function textoDaImagem(imagem: { mime: string; base64: string }, tenantId?: string): Promise<string> {
  const res = await fetchWithTimeout("/api/ia/fechamento-leitura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcrever: true, imagens: [imagem], tenantId }) }, 65000);
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) throw new Error("Sua sessão terminou. Entre novamente para ler a imagem.");
    if (res.status === 413) throw new Error("A imagem ficou muito grande. Envie um recorte menor.");
    throw new Error(dados.error || "A leitura está indisponível. Tente novamente em instantes.");
  }
  if (!dados.texto?.trim()) throw new Error("Nenhum texto foi reconhecido. Tente uma imagem mais nítida.");
  return dados.texto;
}

export interface FechamentoLidoIA { data: string; valores: Record<string, number>; totalPdv: number; fundoInicial: number; sangria: number; observacao: string; avisos: string[]; modelo?: string }
/** Lê o fechamento com a IA. Com `segundoAgente`, outra IA (diferente de `primeiro`) relê os mesmos documentos para conferir. */
export async function lerFechamentoIA(payload: { texto?: string; imagens?: Array<{ mime: string; base64: string }>; tenantId?: string; segundoAgente?: boolean; primeiro?: string }): Promise<FechamentoLidoIA> {
  const res = await fetchWithTimeout("/api/ia/fechamento-leitura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }, 65000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || "A IA não conseguiu ler agora."), { naoConfigurada: Boolean(data?.naoConfigurada) });
  return data;
}

export async function resolverErrosAPI(ids: string[], desfazer = false): Promise<any[]> {
  const res = await fetchWithTimeout("/api/erros/resolver", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, desfazer }) }, 30000);
  const data = await safeResponseJSON(res, "Não foi possível atualizar o log de erros.");
  return Array.isArray(data?.erros) ? data.erros : [];
}
