import express, { Request, Response as ExpressResponse } from "express";
import path from "path";
import fs from "fs";
import { get as blobGet, put as blobPut, head as blobHead, BlobPreconditionFailedError } from "@vercel/blob";
import { initialBills, initialBusinesses, initialFranchises } from "./data/initialData.ts";
import { signOperationalClear, verifyOperationalClear, configureSessionSecretFallback, configureStableSessionSecret, cookieOptions, createMfaChallenge, createSignedSessionToken, createTotpSecret, decryptSecret, encryptSecret, getCredential, hashPassword, migrateLegacyCredentials, openAccessVault, safeUser, sealAccessVault, setCredential, stripSensitiveFields, totpUri, verifyMfaChallenge, verifyPassword, verifySignedSessionToken, verifyTotp } from "./serverSecurity.ts";
import { apiGuard, clientAddress } from "./serverGuard.ts";
import * as sefaz from "./serverSefaz.ts";
import { ITENS_LIMPEZA, aplicarVolta, contarSelecao, itensParaRestaurar, itensParaVoltar, selecionarParaApagar } from "./utils/limpezaUnidade.ts";
import { garantirMarcasDasUnidades } from "./utils/marcasDasUnidades.ts";
import { segmentoValido } from "./utils/segmentosNegocio.ts";
import { SECOES_LISTA, SECOES_MAPA, aplicarGravacao, aplicarGravacaoMapa, ehListaComId, juntarVersoes, unirVersoes } from "./utils/mesclagem.ts";
import { supabaseStoreEnabled, gravarEstado as gravarNoSupabase, lerEstado as lerDoSupabase, gravarCopia as gravarCopiaSupabase, infoCopia as infoCopiaSupabase } from "./serverSupabaseStore.ts";
import { gravarCopia as gravarCopiaFirestore, infoCopia as infoCopiaFirestore, diagnosticoFirestore, espelhoNavegadorDesligado } from "./serverFirestoreStore.ts";
import { ConflitoDeGravacao, firestoreStoreEnabled, gravarEstado as gravarNoFirestore, lerEstado as lerDoFirestore } from "./serverFirestoreStore.ts";
import { mapRecebida, isMesmaNota, cnpjValido } from "./utils/nfe.ts";
import { findIntercompanyRule } from "./utils/intercompany.ts";
import { AnexoInfo, Freelancer, Solicitacao, contaDaSolicitacao, metricasSolicitacoes, montarSolicitacao, podeAprovar, podePagar, proximoStatus, validarFreelancer, type AcaoSolicitacao } from "./utils/solicitacoes.ts";
import { nivelDaPagina, papeisDoUsuario, permissaoNaSecao } from "./utils/perfisCustom.ts";
import { saidasPelasBaixas } from "./utils/baixaContas.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { SECOES_HISTORICO, diferencasHistorico, type RegistroHistorico } from "./utils/historico.ts";
import { chavesVapid, enviarPush, type ChavesGuardadas, type InscricaoPush } from "./serverPush.ts";
import { TIPOS_AVISO, resumoDoDia, tiposPadrao, type Aviso, type TipoAviso } from "./utils/avisos.ts";
import { responderLocal, resumoParaIA, type DadosAgente } from "./utils/agente.ts";
import { montarRelatorio } from "./utils/relatoriosCatalogo.ts";
import { TELEGRAM_DONO_CHAT_IDS, TELEGRAM_TOKEN_PADRAO } from "./serverTelegramPadrao.ts";
import { AJUDA_BOT, pedidoDeRelatorio, relatorioEmTexto } from "./utils/telegramBot.ts";
import { dinheiro as valorBr, entradaDoRecebimento, idEntradaDaConta, validarContaReceber, type ContaReceber } from "./utils/contasReceber.ts";
import { PLATAFORMAS_DELIVERY, centavosDelivery, validarTaxaServicoNaoPaga, conferirDiferencaPdv, type ValoresDelivery, FORMAS_VENDA, somaVenda, lerValor, conflitoFechamento, conferirDigitacao, conferirCaixa, resumoCaixa, type VendaDiaria, type FechamentoCaixa, MOTIVOS_NAO_ENTROU, grupoPagamentoCaixa, totalRetiradas, naoEntrouDoDia, farolDoMes, FAROL_INFO, nomeMotivoFarol, type RetiradaCaixa, type ValorNaoEntrou } from "./utils/vendas.ts";
import { analisarFechamentoComIA, chaveDoProvedor, lerDocumentoComIA, lerFechamentoComIA, transcreverImagem, conversarComAssistente, iaConfigurada, mensagemErroIA, nomeProvedor, provedoresIA, testarChaveIA, usarChavesSalvas, type MensagemChat, type ProvedorIA } from "./serverIA.ts";
import { configEmailAtual, configurarFonteEmail, emailConfigurado, emailValido, enderecoDoSistema, enviarEmail, modeloRedefinicao, smtpDoEmail, type ConfigEmail } from "./serverEmail.ts";
import { VALIDADE_MINUTOS, conferirPedido, criarPedido, limparVencidos, problemaNaSenha, type PedidoRedefinicao } from "./utils/redefinirSenha.ts";

const app = express();

app.use(express.json({
  limit: "10mb",
}));

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
/** Falhas de senha aceitas por conta em 15 min, somando todos os endereços. */
const LIMITE_FALHAS_POR_CONTA = 20;
/** Códigos de verificação em 2 etapas errados aceitos por pessoa em 15 min. */
const LIMITE_FALHAS_MFA = 6;
const MASTER_PASSWORD_HASH = process.env.FRANQUIAS_MASTER_PASSWORD_HASH || "scrypt$d901cc03f9c27696ce3b013f37d1afb9$624d14522045ff29106f38cad28c294b666fb10b98730adc7722c6ea8fbf4fc53b90ced240b69896e3a68264477d308ef66560d27b68b9212182a484d39f2c71";
const isProductionRuntime = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, noai, noimageai");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  if (isProductionRuntime) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; frame-src https://www.google.com https://recaptcha.google.com; form-action 'self'; script-src 'self' https://www.google.com https://www.gstatic.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://www.google.com https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://nominatim.openstreetmap.org",
    );
  }
  res.setHeader("Cache-Control", req.path.startsWith("/api/") ? "no-store" : "public, max-age=0, must-revalidate");
  next();
});

app.use(apiGuard);
// Guarda a requisição atual (o histórico de alterações usa para saber quem alterou).
app.use((req, _res, next) => contextoRequisicao.run({ req }, next));

function parseCookies(req: Request) {
  return Object.fromEntries((req.header("cookie") || "").split(";").filter(Boolean).map((part) => { const [key, ...value] = part.trim().split("="); return [key, decodeURIComponent(value.join("="))]; }));
}
async function requireSession(req: Request, res: ExpressResponse, next: any) {
  const cookieToken = parseCookies(req).gestao_session;
  const authHeader = req.header("authorization") || req.header("x-session-token");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader;
  const token = cookieToken || bearerToken;
  let session = token ? verifySignedSessionToken(token) : null;
  let user = session ? db.users.find((candidate: any) => candidate.id === session!.sub) : null;
  // Este servidor pode estar com dados de alguns segundos atrás: relê a nuvem antes de dizer "sessão expirada".
  if (token && (!session || !user)) {
    try { await refreshDatabaseFromBlob(false); } catch {}
    session = verifySignedSessionToken(token);
    user = session ? db.users.find((candidate: any) => candidate.id === session!.sub) : null;
  }
  const credential = user ? getCredential(db, user.id) : null;
  if (!session || !user || user.status === "inativo") {
    return res.status(401).json({ error: "Sessão expirada. Faça login novamente." });
  }
  if (credential?.revokedAt && Number(session.iat || 0) < Date.parse(credential.revokedAt)) {
    return res.status(401).json({ error: "Sessão expirada. Faça login novamente." });
  }

  (req as any).auth = { ...session, user: safeUser(user), userId: user.id, expiresAt: session.exp };
  next();
}

let webhookConferido = false;
app.use(async (req, res, next) => {
  await hydrateDatabaseFromBlob();
  // Liga a conversa do Telegram sozinho (1x por servidor), sem ninguém precisar apertar nada.
  if (!webhookConferido && process.env.VERCEL === "1") {
    webhookConferido = true;
    const tk = tokenTelegram();
    // Espera terminar: na Vercel o servidor congela logo depois de responder, e um envio solto não chegaria ao Telegram.
    if (tk) await ligarWebhookTelegram(tk).catch(() => undefined);
  }
  // Uma instância que ainda guarda dados de antes da limpeza (ex.: reiniciada a partir do arquivo
  // de origem) aplica a limpeza ao receber a marca assinada que o navegador guarda.
  try {
    const clearedAt = verifyOperationalClear(req.header("x-franquias-cleared"));
    if (clearedAt) {
      const known = Date.parse(db.operationalClearedAt || "") || 0;
      const updated = Date.parse(db.lastUpdated || "") || 0;
      const target = Date.parse(clearedAt);
      if (target > known && updated < target) {
        wipeOperationalData(db, clearedAt, String(req.header("x-franquias-cleared")));
        await saveDatabase(db);
      }
    }
  } catch (error) {
    console.error("Falha ao aplicar a limpeza de dados operacionais", error);
  }
  next();
});

/** Apaga os dados operacionais da rede, mantendo usuários, regras, preferências e auditoria. */
function wipeOperationalData(database: DatabaseState, clearedAt: string, token: string) {
  database.businesses = [];
  database.franchises = [];
  database.employees = [];
  database.manualEntries = [];
  database.bills = [];
  database.products = [];
  database.suppliers = [];
  database.royalties = {};
  database.permissions = {};
  database.vtConfigs = {};
  database.dreParams = {};
  database.operationalClearedAt = clearedAt;
  database.operationalClearToken = token;
}

app.use((req, res, next) => {
  const openPath = [
    "/api/health", "/health",
    "/api/auth/login", "/auth/login",
    // Segunda etapa do login: ainda não há sessão; a própria rota confere o desafio assinado (10 min) e limita erros.
    "/api/auth/mfa", "/auth/mfa",
    "/api/auth/captcha", "/auth/captcha",
    "/api/cron/avisos", "/cron/avisos",
    "/api/cron/backup-diario", "/cron/backup-diario",
    "/api/cron/monitor", "/cron/monitor",
    "/api/telegram/webhook", "/telegram/webhook",
    "/api/auth/logout", "/auth/logout",
    "/api/auth/bootstrap", "/auth/bootstrap",
    "/api/auth/restore", "/auth/restore",
    "/api/auth/esqueci-senha", "/auth/esqueci-senha",
    "/api/auth/redefinir-senha", "/auth/redefinir-senha",
    "/api/auth/bootstrap", "/auth/bootstrap",
    "/api/events", "/events",
    "/api/manter-ativo", "/manter-ativo",
  ].includes(req.path);
  if (openPath || !req.path.startsWith("/api")) return next();
  return requireSession(req, res, next);
});

/**
 * Níveis por página (perfil personalizado) nas rotas que gravam direto (fora da sincronização):
 * "Ver" não grava; "Editar" grava mas não exclui; "Total" faz tudo. Sem perfil personalizado: nada muda.
 */
const ROTAS_POR_PAGINA: Array<{ rota: RegExp; paginas: string[]; exclui?: (req: Request) => boolean }> = [
  { rota: /^\/api\/vendas\/excluir$/, paginas: ["vendas_dia"], exclui: () => true },
  { rota: /^\/api\/vendas$/, paginas: ["vendas_dia"] },
  { rota: /^\/api\/contas-receber(\/|$)/, paginas: ["contas_receber"], exclui: (r) => /exclu|apag|remov/i.test(String(r.body?.acao || "")) },
  { rota: /^\/api\/freelancers$/, paginas: ["freelancers"], exclui: (r) => /exclu|apag|remov/i.test(String(r.body?.acao || "")) },
  { rota: /^\/api\/solicitacoes(\/|$)/, paginas: ["reembolsos", "freelancers", "aprovacoes"], exclui: (r) => /exclu|apag|remov/i.test(String(r.body?.acao || "")) },
  { rota: /^\/api\/entries(\/|$)/, paginas: ["lancamentos", "conciliation", "vendas_dia", "importacao_massa", "rp"], exclui: (r) => r.method === "DELETE" },
  { rota: /^\/api\/nfe\/(certificado|unidade-fiscal|sefaz\/sincronizar)/, paginas: ["notas_fiscais"], exclui: (r) => r.method === "DELETE" },
  { rota: /^\/api\/anexos$/, paginas: ["rp", "lancamentos", "contas_receber", "vendas_dia", "reembolsos", "freelancers"] },
];
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const user = (req as any).auth?.user;
  if (!user?.perfilCustomId) return next();
  const regra = ROTAS_POR_PAGINA.find((r) => r.rota.test(req.path));
  if (!regra) return next();
  // Aprovar, recusar e pagar pedidos seguem os papéis Aprovador e Pagador do perfil (conferidos na própria rota).
  if (/^\/api\/solicitacoes\/[^/]+\/acao$/.test(req.path) && ["aprovar", "recusar", "pagar"].includes(String(req.body?.acao || ""))) return next();
  const perfil = (db.permissions as any)?.__perfis?.[user.perfilCustomId];
  if (!perfil) return next();
  const niveis = regra.paginas.map((p) => nivelDaPagina(perfil, p));
  if (!niveis.some((n) => n === "editar" || n === "total")) return res.status(403).json({ error: "Seu perfil só pode ver esta página (nível Ver). Peça ao Administrador Geral o nível Editar." });
  if (regra.exclui?.(req) && !niveis.includes("total")) return res.status(403).json({ error: "Seu perfil pode editar, mas não excluir (nível Editar). Peça ao Administrador Geral o nível Total." });
  next();
});

// Serverless / Read-only filesystem auto-detection and setup
const isServerless = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
const DB_FILE = isServerless ? path.join("/tmp", "database.json") : path.join(process.cwd(), "data", "database.json");
const BLOB_STATE_PATH = process.env.FRANQUIAS_BLOB_PATH || "database/gestao-franquias-state.json";
// A Vercel pode criar a ligação com outro prefixo (ex.: FRANQUIAS_READ_WRITE_TOKEN) ou por OIDC (BLOB_STORE_ID).
const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN
  || Object.entries(process.env).find(([name, value]) => /READ_WRITE_TOKEN$/.test(name) && String(value || "").startsWith("vercel_blob_rw_"))?.[1]
  || undefined;
const BLOB_STORE_ID = process.env.BLOB_STORE_ID || Object.entries(process.env).find(([name]) => /_STORE_ID$/.test(name) && /BLOB/i.test(name))?.[0] && process.env[Object.entries(process.env).find(([name]) => /_STORE_ID$/.test(name) && /BLOB/i.test(name))![0]];
// Onde o servidor guarda os dados (nesta ordem): Blob da Vercel, Supabase, Firestore do projeto.
const USE_SUPABASE_STORE = !BLOB_TOKEN && !BLOB_STORE_ID && supabaseStoreEnabled();
const USE_FIRESTORE_STORE = !BLOB_TOKEN && !BLOB_STORE_ID && !USE_SUPABASE_STORE && firestoreStoreEnabled();
const HAS_DURABLE_BLOB = Boolean(BLOB_TOKEN || BLOB_STORE_ID || USE_SUPABASE_STORE || USE_FIRESTORE_STORE);
const STORAGE_PROVIDER = BLOB_TOKEN || BLOB_STORE_ID ? "vercel-blob" : USE_SUPABASE_STORE ? "supabase" : USE_FIRESTORE_STORE ? "firestore" : "memoria";
/** Na primeira vez com Supabase vazio, os dados vieram do Firestore e precisam ser gravados no Supabase. */
let migradoDoFirestore = false;
const blobAuth = (): Record<string, string> => (BLOB_TOKEN ? { token: BLOB_TOKEN } : BLOB_STORE_ID ? { storeId: BLOB_STORE_ID } : {});
/** Versão (ETag) do arquivo de dados no Blob que esta instância leu: a gravação só passa se ninguém gravou depois. */
let etagBlob: string | null = null;
const get = async (pathname: string, options: any): Promise<any> => {
  if (!USE_FIRESTORE_STORE && !USE_SUPABASE_STORE) {
    const { conhecido: _c, ...opcoes } = options || {}; void _c;
    const r: any = await blobGet(pathname, { ...opcoes, ...blobAuth() });
    if (pathname === BLOB_STATE_PATH && r?.statusCode === 200 && r?.blob?.etag) etagBlob = r.blob.etag;
    // Blob recém-ligado e vazio: traz os dados que já estavam no Firestore do projeto (nada se perde na troca).
    if (pathname === BLOB_STATE_PATH && !r && firestoreStoreEnabled({ ...process.env, VERCEL: "1" })) {
      try {
        const doFirestore = await lerDoFirestore(fetch, "atual");
        if (typeof doFirestore === "string") { migradoDoFirestore = true; blobDiag.migracao = "dados trazidos do Firestore para o Blob"; return { statusCode: 200, stream: new Response(doFirestore).body }; }
      } catch (error: any) { blobDiag.migracao = `Firestore indisponível para migrar: ${String(error?.message || error).slice(0, 200)}`; }
    }
    return r;
  }
  if (pathname !== BLOB_STATE_PATH) return null;
  let texto = USE_SUPABASE_STORE
    ? await lerDoSupabase(fetch, "atual", options?.conhecido)
    : await lerDoFirestore(fetch, "atual", options?.conhecido);
  // Migração: Supabase ainda vazio e o Firestore do projeto tem os dados → usa os do Firestore.
  if (texto === null && USE_SUPABASE_STORE && firestoreStoreEnabled()) {
    try {
      const doFirestore = await lerDoFirestore(fetch, "atual");
      if (typeof doFirestore === "string") { texto = doFirestore; migradoDoFirestore = true; blobDiag.migracao = "dados trazidos do Firestore"; }
    } catch (error: any) {
      blobDiag.migracao = `Firestore indisponível para migrar: ${String(error?.message || error).slice(0, 200)}`;
    }
  }
  if (texto === undefined) return { statusCode: 304 };
  return texto === null ? null : { statusCode: 200, stream: new Response(texto).body };
};
/** Se a checagem de versão do Blob recusar 2x seguidas, grava sem ela (os dados já foram juntados): salvar nunca trava. */
let recusasVersaoBlob = 0;
const put = async (pathname: string, body: any, options: any): Promise<any> => {
  if (!USE_FIRESTORE_STORE && !USE_SUPABASE_STORE) {
    const estado = pathname === BLOB_STATE_PATH;
    try {
      const r: any = await blobPut(pathname, body, { ...options, ...blobAuth(), ...(estado && etagBlob && recusasVersaoBlob < 2 ? { ifMatch: etagBlob } : {}) });
      if (estado) { recusasVersaoBlob = 0; if (r?.etag) etagBlob = r.etag; }
    } catch (error: any) {
      if (estado && (error instanceof BlobPreconditionFailedError || /precondition/i.test(String(error?.message || "")))) { recusasVersaoBlob++; throw new ConflitoDeGravacao(); }
      throw error;
    }
    // A cópia do dia no Blob é gravada pela tarefa agendada diária (/api/cron/backup-diario): 1 gravação por dia.
    return;
  }
  if (pathname !== BLOB_STATE_PATH) return;
  if (USE_SUPABASE_STORE) await gravarNoSupabase(String(body));
  else await gravarNoFirestore(String(body));
};
/** A cópia durável foi lida com sucesso (ou confirmada como inexistente) desde que o servidor ligou. */
let durableReady = false;
/**
 * A nuvem estava fora quando houve gravação: os dados ficaram só na memória deste servidor (e nas
 * cópias dos navegadores). Quando a nuvem voltar, junta as duas versões sem perder nada.
 */
let pendenteSemNuvem = false;
/** Depois de uma falha de leitura, espera um pouco antes de tentar de novo (não martela a nuvem). */
let proximaTentativaNuvem = 0;
/** Versão da nuvem (lastUpdated) que esta instância leu ou gravou por último: base para juntar gravações simultâneas. */
let baseDaNuvem: string | undefined;
let durableHydrationPromise: Promise<void> | null = null;
let durableWritePromise: Promise<void> = Promise.resolve();
/** Diagnóstico da cópia durável (sem dados): última gravação/leitura e erro, para achar falhas na nuvem. */
const blobDiag: Record<string, any> = { writes: 0, writeErrors: 0, reads: 0, readErrors: 0 };
/** A cópia durável já tem o estado do sistema? (false = recém-conectada e vazia) */
let durableStateExists: boolean | null = null;

/**
 * Mantém todas as instâncias do servidor com a mesma versão dos dados:
 * - se a cópia durável é mais nova que a memória, adota a cópia (outra instância salvou);
 * - se a memória é mais nova (uma gravação anterior falhou), regrava a cópia durável;
 * - nunca troca dados mais novos por mais antigos.
 */
let lastBlobCheck = 0;
async function refreshDatabaseFromBlob(force = true) {
  if (!HAS_DURABLE_BLOB) return;
  if (!durableReady) { await hydrateDatabaseFromBlob(); return; }
  try { await durableHydrationPromise; } catch {}
  try { await durableWritePromise; } catch {}
  const now = Date.now();
  // Menos leituras na nuvem (limite do plano gratuito do Blob). A gravação é protegida por versão (conflito junta tudo),
  // então ler a cada gravação não é necessário.
  if (now - lastBlobCheck < (force ? 5000 : 30000)) return;
  lastBlobCheck = now;
  try {
    const t0 = Date.now();
    const result = await get(BLOB_STATE_PATH, { access: "private", useCache: false, conhecido: db.lastUpdated });
    blobDiag.reads++; blobDiag.lastReadMs = Date.now() - t0; blobDiag.lastReadStatus = result?.statusCode ?? null;
    if (!result || result.statusCode !== 200 || !result.stream) { if (!result) durableStateExists = false; return; }
    durableStateExists = true;
    const parsed = JSON.parse(await new Response(result.stream).text());
    blobDiag.cloudLastUpdated = parsed?.lastUpdated; blobDiag.memoryLastUpdated = db.lastUpdated;
    if (!parsed || !Array.isArray(parsed.configs)) return;
    const cloudTs = Date.parse(parsed.lastUpdated || "") || 0;
    const memoryTs = Date.parse(db.lastUpdated || "") || 0;
    if (cloudTs > memoryTs) {
      db = migrateLegacyCredentials({ ...db, ...(parsed as DatabaseState), durableInitialized: true }).database as DatabaseState;
      baseDaNuvem = parsed.lastUpdated;
      lembrarItens(db);
      refreshSessionSecretFallback();
    } else if (memoryTs > cloudTs) {
      await persistDatabaseToBlob(db).catch((error) => console.error("Falha ao regravar a cópia durável", error));
    }
  } catch (error: any) {
    blobDiag.readErrors++; blobDiag.lastReadError = String(error?.message || error).slice(0, 300);
    console.error("Falha ao reler o estado durável do Blob", error);
  }
}

async function hydrateDatabaseFromBlob() {
  if (!HAS_DURABLE_BLOB) return;
  if (durableHydrationPromise) return durableHydrationPromise;
  if (!durableReady && Date.now() < proximaTentativaNuvem) return;
  durableHydrationPromise = (async () => {
    try {
      const result = await get(BLOB_STATE_PATH, { access: "private", useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) { if (!result) { durableStateExists = false; durableReady = true; } return; }
      durableStateExists = true;
      durableReady = true;
      const raw = await new Response(result.stream).text();
      let parsed = JSON.parse(raw);
      baseDaNuvem = parsed?.lastUpdated;
      // A nuvem voltou depois de gravações feitas sem ela: junta tudo (nada se perde) e grava.
      if (pendenteSemNuvem && parsed && Array.isArray(parsed.configs)) {
        parsed = { ...unirVersoes(db as any, parsed), lastUpdated: new Date().toISOString(), durableInitialized: false };
        pendenteSemNuvem = false;
        blobDiag.juntouAoVoltar = new Date().toISOString();
      }
      if (parsed && Array.isArray(parsed.configs)) {
        const localState = db;
        const countRecords = (state: DatabaseState) =>
          (state.businesses?.length || 0) +
          (state.franchises?.length || 0) +
          (state.employees?.length || 0) +
          (state.manualEntries?.length || 0) +
          Math.max(0, (state.users?.length || 0) - 1);
        const cloudRecords = countRecords(parsed as DatabaseState);
        const localRecords = countRecords(localState);

        // Um Blob antigo e vazio não pode apagar o estado não vazio já existente.
        // Após esta migração, o marcador permite que uma exclusão intencional para
        // zero seja respeitada nas próximas inicializações.
        const explicitEmpty = new Set<string>(Array.isArray(parsed.emptySections) ? parsed.emptySections : []);
        const collections = ["businesses", "franchises", "employees", "users", "manualEntries", "bills", "products", "suppliers", "intercompanyRules"];
        const mergedState: DatabaseState = { ...localState, ...(parsed as DatabaseState), durableInitialized: true };
        let mergedLegacyData = false;
        for (const section of collections) {
          const cloudValue = (parsed as any)[section];
          const localValue = (localState as any)[section];
          if (Array.isArray(cloudValue) && cloudValue.length === 0 && Array.isArray(localValue) && localValue.length > 0 && !explicitEmpty.has(section)) {
            (mergedState as any)[section] = localValue;
            mergedLegacyData = true;
          }
        }
        const seededState = seedProvidedIntercompanyRules(mergedState);
        const seededRules = seededState.intercompanySeedVersion !== mergedState.intercompanySeedVersion;
        db = seededState;
        if (mergedLegacyData || seededRules || !parsed.durableInitialized || migradoDoFirestore) {
          await persistDatabaseToBlob(db);
          migradoDoFirestore = false;
        }
        void cloudRecords;
        void localRecords;
        db = migrateLegacyCredentials(db).database as DatabaseState;
        lembrarItens(db);
        refreshSessionSecretFallback();
        if (garantirSegredoSessao()) await persistDatabaseToBlob(db).catch(() => undefined);
      }
    } catch (error: any) {
      // Falha de leitura (rede, cota, etc.): NUNCA grava a cópia antiga por cima da nuvem.
      // A próxima requisição tenta ler de novo; até lá as gravações são recusadas.
      if (!/NotFound/i.test(String(error?.name || "")) && !durableReady) {
        blobDiag.readErrors++; blobDiag.lastReadError = String(error?.message || error).slice(0, 300); blobDiag.lastReadErrorAt = new Date().toISOString();
        console.error("Falha ao ler o estado durável; o sistema segue funcionando e tenta de novo em 30 s", error);
        durableHydrationPromise = null;
        proximaTentativaNuvem = Date.now() + 30000;
        return;
      }
      durableReady = true;
      // No primeiro uso, cria o estado canônico a partir do banco atual.
      try {
        db = { ...db, durableInitialized: true };
        await persistDatabaseToBlob(db);
      } catch (persistError) {
        console.error("Falha ao inicializar o estado durável do Blob", persistError);
      }
      console.error("Falha ao hidratar o estado durável do Blob", error);
    }
  })();
  return durableHydrationPromise;
}

async function persistDatabaseToBlob(data: DatabaseState) {
  if (!HAS_DURABLE_BLOB) return;
  if (!durableReady) {
    await hydrateDatabaseFromBlob();
    // A nuvem voltou agora: o banco em uso já é a versão juntada (nuvem + o que foi feito sem ela).
    if (durableReady) data = db;
    if (!durableReady) {
      // Nuvem fora: não grava por cima de nada lá; a gravação fica na memória e nas cópias dos navegadores
      // e é juntada à nuvem quando ela voltar. O sistema não trava.
      pendenteSemNuvem = true;
      return;
    }
  }
  // Várias gravações seguidas (ex.: conciliação, conta + saída) viram UMA só na nuvem: a que está na fila e
  // ainda não começou já leva o estado mais novo. Economiza operações do Blob (limite do plano gratuito).
  if (data === db && gravacaoNaFila) return gravacaoNaFila;
  let body = "";
  const pathnameIsState = true;
  // Uma gravação que falhou não pode travar as próximas: a fila sempre continua.
  const write = durableWritePromise.catch(() => undefined).then(async () => {
    if (gravacaoNaFila === write) gravacaoNaFila = null;
    body = JSON.stringify(data === db ? db : data);
    if (data === db) data = db;
    let lastError: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const t0 = Date.now();
        await put(BLOB_STATE_PATH, body, {
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: "application/json",
          cacheControlMaxAge: 0,
        });
        if (pathnameIsState) { durableStateExists = true; baseDaNuvem = data.lastUpdated; }
        blobDiag.writes++; blobDiag.lastWriteMs = Date.now() - t0; blobDiag.lastWriteAt = new Date().toISOString(); blobDiag.bytes = body.length;
        return;
      } catch (error: any) {
        if (error instanceof ConflitoDeGravacao) {
          // Outra instância do servidor gravou antes: lê a versão dela, junta com a nossa e grava de novo.
          blobDiag.conflitos = (blobDiag.conflitos || 0) + 1;
          const atual = await get(BLOB_STATE_PATH, { access: "private", useCache: false });
          if (atual?.statusCode === 200 && atual.stream) {
            const nuvem = JSON.parse(await new Response(atual.stream).text());
            const juntos = juntarVersoes(data as any, nuvem, baseDaNuvem) as DatabaseState;
            baseDaNuvem = nuvem?.lastUpdated;
            Object.assign(data, juntos);
            data.lastUpdated = new Date().toISOString();
            if (data !== db) Object.assign(db, juntos);
            body = JSON.stringify(data);
          }
          continue;
        }
        blobDiag.writeErrors++; blobDiag.lastWriteError = String(error?.message || error).slice(0, 300); blobDiag.lastWriteErrorAt = new Date().toISOString();
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
      }
    }
    throw lastError;
  });
  durableWritePromise = write;
  if (data === db) gravacaoNaFila = write;
  return write;
}
let gravacaoNaFila: Promise<void> | null = null;


// Initial default configuration items with metadata
const defaultConfigs = [
  {
    key: "app_name",
    name: "Nome da Plataforma",
    value: "Teste de Gestão de Franquias — SaaS Financeiro para Franquias",
    type: "string",
    category: "Geral",
    description: "Nome exibido no cabeçalho e relatórios",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "tax_default",
    name: "Alíquota Padrão de Impostos (%)",
    value: "8.00",
    type: "number",
    category: "Financeiro",
    description: "Imposto sobre vendas padrão aplicado às novas franquias",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "cmv_default",
    name: "CMV Padrão (%)",
    value: "30.00",
    type: "number",
    category: "Financeiro",
    description: "Custo de Mercadoria Vendida padrão estimado",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "royalty_default",
    name: "Royalty Médio de Franquia (%)",
    value: "6.00",
    type: "number",
    category: "Financeiro",
    description: "Percentual sobre receita bruta pago à matriz",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "max_discount_limit",
    name: "Limite Máximo de Desconto (%)",
    value: "15.00",
    type: "number",
    category: "Regras de Negócio",
    description: "Desconto máximo permitido sem autorização da diretoria",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "bank_cutoff_hour",
    name: "Horário de Corte Bancário Padrão",
    value: "18:00",
    type: "string",
    category: "Regras de Negócio",
    description: "Vendas após este horário são liquidadas no ciclo seguinte",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "realtime_sync_enabled",
    name: "Sincronização em Tempo Real",
    value: "true",
    type: "boolean",
    category: "Sincronização",
    description: "Propagação instantânea de alterações para todos os aparelhos conectados",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "audit_log_retention_days",
    name: "Retenção de Logs de Auditoria (dias)",
    value: "90",
    type: "number",
    category: "Segurança",
    description: "Tempo de armazenamento do histórico de alterações administrativas",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "auto_conciliation_threshold",
    name: "Tolerância de Conciliação Automática (R$)",
    value: "0.05",
    type: "number",
    category: "Operação",
    description: "Diferença máxima aceita para correspondência automática de extrato",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  },
  {
    key: "system_maintenance_mode",
    name: "Modo de Manutenção",
    value: "false",
    type: "boolean",
    category: "Geral",
    description: "Bloqueia edições por franqueados mantendo apenas leitura",
    lastModified: new Date().toISOString(),
    modifiedBy: "Sistema",
  }
];

const defaultBusinesses: any[] = initialBusinesses;
const defaultFranchises: any[] = initialFranchises;
const defaultEmployees: any[] = [];
const defaultUsers = [
  { id: "u1", nome: "Administrador", email: "admin@exemplo.com", login: "admin", perfil: "dono", unidade: "dono", status: "ativo", last: "Agora", employeeId: "e1" }
];
const defaultManualEntries: any[] = [];

const defaultPaymentMethods = [
  { id: "dinheiro", name: "Dinheiro em Espécie", taxa: 0.0, prazo: "D+0", icon: "Banknote", active: true },
  { id: "pix", name: "PIX Estático / Dinâmico", taxa: 0.99, prazo: "D+0", icon: "QrCode", active: true },
  { id: "debito", name: "Cartão de Débito", taxa: 1.45, prazo: "D+1", icon: "CreditCard", active: true },
  { id: "credito_vista", name: "Cartão de Crédito (À Vista)", taxa: 2.89, prazo: "D+30", icon: "CreditCard", active: true },
  { id: "credito_parc", name: "Cartão de Crédito (Parcelado)", taxa: 3.49, prazo: "D+30", icon: "CreditCard", active: true },
  { id: "voucher", name: "Vale Refeição / Alimentação", taxa: 5.20, prazo: "D+30", icon: "Wallet", active: true },
  { id: "transferencia", name: "Transferência / TED / DOC", taxa: 0.0, prazo: "D+0", icon: "ArrowLeftRight", active: true }
];

const defaultBusinessRules = {
  maxDiscount: 15,
  minTicket: 20,
  advance: false
};

interface DatabaseState {
  version: number;
  lastUpdated: string;
  configs: any[];
  auditLogs: any[];
  businesses: any[];
  franchises: any[];
  employees: any[];
  users: any[];
  manualEntries: any[];
  bills?: any[];
  dreParams: Record<string, any>;
  paymentMethods: any[];
  businessRules: Record<string, any>;
  royalties: Record<string, number>;
  matrizFunds?: Record<string, number>;
  royaltyHistory?: any[];
  permissions: Record<string, any>;
  vtConfigs: Record<string, any>;
  systemSettings?: any;
  credentials?: Record<string, any>;
  mfaSecrets?: Record<string, string>;
  accessUpdatedAt?: number;
  /** Pedidos de "esqueci minha senha" (só o resumo do código; nunca vai para o navegador). */
  passwordResets?: Record<string, PedidoRedefinicao>;
  /** Log de erros (últimos 300): só o Administrador Geral e a Equipe matriz veem. Nunca vai para o navegador no estado. */
  errosLog?: any[];
  freelancers?: Freelancer[];
  solicitacoesPagamento?: Solicitacao[];
  vendasDiarias?: VendaDiaria[];
  fechamentosExcluidos?: { id: string; venda: VendaDiaria; despesas: any[]; quando: string; quem: string }[];
  contasReceber?: ContaReceber[];
  /** Faixas de referência do segmento ajustadas pelo Administrador Geral (% do faturamento). */
  referenciaSegmento?: Record<string, any>;
  /** Aparelhos inscritos para notificações push (nunca vão para o navegador). */
  pushInscricoes?: InscricaoPush[];
  /** Telegram: token do bot cifrado (nunca vai para a tela) e o chat de cada pessoa. */
  telegramBot?: { cifrada: string; usuario: string; salvaEm: string };
  telegramChats?: Record<string, { chatId: string; nome?: string; desde: string }>;
  telegramWebhookSegredo?: string;
  telegramCodigos?: Record<string, { userId: string; ate: number }>;
  telegramPedidos?: Record<string, { nome: string; em: string }>;
  /** WhatsApp (API oficial da Meta): token cifrado, número da empresa, modelo de mensagem e o telefone de cada pessoa. */
  whatsappCfg?: { cifrada?: string; phoneId: string; numero?: string; modelo: string; idioma: string; salvaEm: string };
  whatsappFones?: Record<string, { fone: string; desde: string }>;
  /** Chaves de IA salvas pelo Administrador Geral (cifradas; nunca vão para o navegador). */
  /** Segredo gerado uma vez para cifrar as chaves de IA quando não há segredo na Vercel. */
  segredoChaves?: string;
  /** Segredo fixo que assina os logins (quando a Vercel não tem FRANQUIAS_SESSION_SECRET). */
  segredoSessao?: string;
  iaChaves?: { preferido?: ProvedorIA } & Partial<Record<ProvedorIA, { cifrada: string; final: string; salvaEm: string; salvaPor: string }>>;
  pushVapid?: ChavesGuardadas;
  pushUltimaRotina?: string;
  pushUltimoErro?: number;
  /** Quem criou/alterou/excluiu cada lançamento ou conta (últimos 5000). Não vai no estado; tela própria. */
  historicoAlteracoes?: RegistroHistorico[];
  products?: any[];
  suppliers?: any[];
  intercompanyRules?: any[];
  notasFiscais?: any[];
  restauranteParams?: Record<string, any>;
  /** Certificados A1 por unidade (cifrados) e o andamento da consulta na Receita. */
  nfeCertificados?: Record<string, NfeCertRecord>;
  intercompanySeedVersion?: number;
  emptySections?: string[];
  /** Quando o Dono apagou os dados operacionais pela última vez (e a marca assinada). */
  operationalClearedAt?: string;
  operationalClearToken?: string;
  durableInitialized?: boolean;
}

const PROVIDED_INTERCOMPANY_SEED_VERSION = 3;
const PROVIDED_INTERCOMPANY_RULES: any[] = [];

/** Versão em que cada regra fornecida entrou (as sem número vieram até a versão 2). */
const VERSAO_REGRA_FORNECIDA: Record<string, number> = { intercompany_r_gagliardi: 3 };

export function seedProvidedIntercompanyRules(database: DatabaseState): DatabaseState {
  const versaoAtual = Number(database.intercompanySeedVersion || 0);
  if (versaoAtual >= PROVIDED_INTERCOMPANY_SEED_VERSION) return database;
  const existing = Array.isArray(database.intercompanyRules) ? database.intercompanyRules : [];
  const existingIds = new Set(existing.map((rule: any) => rule.id));
  // Só entram as regras novas desta versão: uma regra que o dono apagou não volta sozinha.
  const additions = PROVIDED_INTERCOMPANY_RULES.filter((rule) => !existingIds.has(rule.id) && (VERSAO_REGRA_FORNECIDA[rule.id] || 2) > versaoAtual);
  return {
    ...database,
    intercompanyRules: [...existing, ...additions],
    intercompanySeedVersion: PROVIDED_INTERCOMPANY_SEED_VERSION,
  };
}

function loadDatabase(): DatabaseState {
  let loadedState: DatabaseState | null = null;
  const seedPaths = [
    path.join(process.cwd(), "data", "database.json"),
    path.join("/tmp", "database.json"),
    path.join(process.cwd(), "src", "data", "database.json"),
    path.join(process.cwd(), "..", "data", "database.json")
  ];

  for (const seedPath of seedPaths) {
    try {
      if (fs.existsSync(seedPath)) {
        const content = fs.readFileSync(seedPath, "utf-8");
        const parsed = JSON.parse(content);
        if (parsed && Array.isArray(parsed.configs)) {
          if (!loadedState) {
            loadedState = parsed;
          } else {
            const curDataPoints = (loadedState.franchises?.length || 0) + (loadedState.businesses?.length || 0) + (loadedState.employees?.length || 0) + (loadedState.manualEntries?.length || 0) + (loadedState.bills?.length || 0);
            const candDataPoints = (parsed.franchises?.length || 0) + (parsed.businesses?.length || 0) + (parsed.employees?.length || 0) + (parsed.manualEntries?.length || 0) + (parsed.bills?.length || 0);
            const curTime = new Date(loadedState.lastUpdated || 0).getTime();
            const candTime = new Date(parsed.lastUpdated || 0).getTime();

            if (candDataPoints > curDataPoints || (candDataPoints === curDataPoints && candTime > curTime)) {
              loadedState = parsed;
            }
          }
        }
      }
    } catch (e) {}
  }

  if (loadedState) {
    loadedState = seedProvidedIntercompanyRules(loadedState);
    try {
      const localBackup = path.join(process.cwd(), "data", "database.json");
      const dir = path.dirname(localBackup);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(localBackup, JSON.stringify(loadedState, null, 2), "utf-8");
    } catch (e) {}
    try {
      fs.writeFileSync(path.join("/tmp", "database.json"), JSON.stringify(loadedState, null, 2), "utf-8");
    } catch (e) {}
    return loadedState;
  }

  const initialDB: DatabaseState = {
    version: 1,
    lastUpdated: new Date().toISOString(),
    configs: defaultConfigs,
    auditLogs: [],
    businesses: initialBusinesses,
    franchises: initialFranchises,
    employees: [],
    users: defaultUsers,
    manualEntries: [],
    bills: initialBills,
    dreParams: {},
    paymentMethods: defaultPaymentMethods,
    businessRules: defaultBusinessRules,
    royalties: {},
    matrizFunds: {},
    royaltyHistory: [],
    permissions: {},
    vtConfigs: {},
    credentials: {},
    mfaSecrets: {},
    products: [],
    suppliers: [],
    intercompanyRules: PROVIDED_INTERCOMPANY_RULES,
    intercompanySeedVersion: PROVIDED_INTERCOMPANY_SEED_VERSION,
  };

  try {
    const localBackup = path.join(process.cwd(), "data", "database.json");
    const dir = path.dirname(localBackup);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(localBackup, JSON.stringify(initialDB, null, 2), "utf-8");
  } catch (err) {}
  try {
    fs.writeFileSync(path.join("/tmp", "database.json"), JSON.stringify(initialDB, null, 2), "utf-8");
  } catch (err) {}

  return initialDB;
}

function accessFingerprint(data: DatabaseState): string {
  // Ignora campos voláteis (ex.: último acesso) para que um simples login não conte como mudança.
  const users = (data.users || []).map((u: any) => [u?.id, u?.login, u?.email, u?.nome, u?.perfil, u?.unidade, u?.status]);
  return JSON.stringify([users, data.credentials || {}, data.mfaSecrets || {}]);
}
let lastAccessFingerprint = "";

/** Assinatura de cada item na última versão salva/lida, para carimbar só o que mudou. */
let assinaturas = new Map<string, string>();
function assinatura(item: any) { const { _srvAt, ...resto } = item || {}; return JSON.stringify(resto); }
/** Cópia das listas com histórico, na última versão salva/lida (para saber o que esta gravação mudou). */
let fotoHistorico: Record<string, any[]> = {};
/** Quem está fazendo a requisição atual (para o histórico saber quem alterou). */
const contextoRequisicao = new AsyncLocalStorage<{ req?: any }>();
function anotarHistorico(data: DatabaseState) {
  try {
    const u = contextoRequisicao.getStore()?.req?.auth?.user;
    const quem = String(u?.nome || u?.login || "Sistema");
    const agora = data.lastUpdated || new Date().toISOString();
    const novos: RegistroHistorico[] = [];
    for (const secao of SECOES_HISTORICO) {
      const antes = fotoHistorico[secao];
      if (!antes) continue; // primeira leitura: nada para comparar
      novos.push(...diferencasHistorico(secao, antes, (data as any)[secao] || [], quem, agora));
    }
    // Uma troca inteira de seção (restauração, limpeza) não enche o histórico de milhares de linhas.
    if (novos.length && novos.length <= 400) data.historicoAlteracoes = [...novos, ...(data.historicoAlteracoes || [])].slice(0, 5000);
  } catch { /* o histórico nunca impede a gravação */ }
}
/** Estado completo na última leitura/gravação: é a cópia de segurança de "como estava" antes de uma gravação que remove itens. */
let jsonAnterior = "";
let ultimaCopiaRede = 0;
function lembrarItens(data: DatabaseState) {
  try { jsonAnterior = JSON.stringify(data); } catch { jsonAnterior = ""; }
  fotoHistorico = Object.fromEntries(SECOES_HISTORICO.map((s) => [s, JSON.parse(JSON.stringify((data as any)[s] || []))]));
  const mapa = new Map<string, string>();
  for (const secao of SECOES_LISTA) {
    const lista = (data as any)[secao];
    if (ehListaComId(lista)) for (const item of lista) mapa.set(`${secao}:${item.id}`, assinatura(item));
  }
  assinaturas = mapa;
}
/**
 * Registro de exclusões (120 dias): o que sumiu desde a última gravação fica anotado, para que uma
 * tela desatualizada (de outra pessoa) não traga de volta o que foi apagado.
 */
function registrarExclusoes(data: DatabaseState, agora: string) {
  const atuais = new Set<string>();
  for (const secao of SECOES_LISTA) {
    const lista = (data as any)[secao];
    if (ehListaComId(lista)) for (const item of lista) atuais.add(`${secao}:${item.id}`);
  }
  const removidos: Record<string, string> = { ...((data as any).removidos || {}) };
  for (const k of assinaturas.keys()) if (!atuais.has(k)) removidos[k] = agora;
  const limite = new Date(Date.parse(agora) - 120 * 86400000).toISOString();
  for (const [k, v] of Object.entries(removidos)) if (String(v) < limite || atuais.has(k)) delete removidos[k];
  (data as any).removidos = removidos;
}

/** Todo item novo ou alterado (por qualquer rota) ganha a marca de quando o servidor o gravou. */
function carimbarItens(data: DatabaseState, agora: string) {
  for (const secao of SECOES_LISTA) {
    const lista = (data as any)[secao];
    if (!ehListaComId(lista)) continue;
    (data as any)[secao] = lista.map((item: any) => {
      const anterior = assinaturas.get(`${secao}:${item.id}`);
      return anterior === assinatura(item) ? item : { ...item, _srvAt: agora };
    });
  }
}

async function saveDatabase(data: DatabaseState) {
  garantirMarcasDasUnidades(data as any);
  data.lastUpdated = new Date().toISOString();
  anotarHistorico(data);
  registrarExclusoes(data, data.lastUpdated);
  carimbarItens(data, data.lastUpdated);
  const fingerprint = accessFingerprint(data);
  if (lastAccessFingerprint && fingerprint !== lastAccessFingerprint) {
    data.accessUpdatedAt = Date.now();
  }
  lastAccessFingerprint = fingerprint;
  data.durableInitialized = true;
  // Rede de segurança: se esta gravação REMOVE itens que existiam (marca, unidade, conta, lançamento…), guarda antes uma cópia
  // de como estava. Fica em Configurações → Restaurar cópia; devolve o que sumiu sem apagar o que já está lá.
  try {
    const atuais = new Set<string>();
    for (const secao of SECOES_LISTA) { const l = (data as any)[secao]; if (ehListaComId(l)) for (const it of l) atuais.add(`${secao}:${it.id}`); }
    const porSecao: Record<string, number> = {}; let removidos = 0;
    for (const k of assinaturas.keys()) if (!atuais.has(k)) { removidos++; const sec = k.split(":")[0]; porSecao[sec] = (porSecao[sec] || 0) + 1; }
    if (removidos > 0 && jsonAnterior && (removidos >= 5 || Date.now() - ultimaCopiaRede > 2 * 60 * 60 * 1000)) {
      ultimaCopiaRede = Date.now();
      const agora = new Date().toISOString();
      const id = `antes_apagar_${agora.replace(/[:.]/g, "-")}`;
      if (await gravarCopiaSeguranca(id, jsonAnterior)) {
        const indice = Array.isArray((data as any).copiasDeSeguranca) ? (data as any).copiasDeSeguranca : [];
        (data as any).copiasDeSeguranca = [{ id, criadaEm: agora, motivo: `Segurança automática: saíram ${removidos} item(ns) (${Object.entries(porSecao).map(([a, n]) => `${a}: ${n}`).join(", ")})`, quem: "sistema" }, ...indice].slice(0, 100);
      }
    }
  } catch (err) { console.error("Cópia de segurança automática falhou (a gravação segue)", err); }
  const sections = ["businesses", "franchises", "employees", "users", "manualEntries", "bills", "products", "suppliers", "intercompanyRules"];
  data.emptySections = sections.filter((section) => Array.isArray((data as any)[section]) && (data as any)[section].length === 0);
  try {
    const localBackup = path.join(process.cwd(), "data", "database.json");
    const dir = path.dirname(localBackup);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(localBackup, JSON.stringify(data, null, 2), "utf-8");
    fs.writeFileSync(path.join("/tmp", "database.json"), JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("Erro ao salvar cache local do banco de dados:", err);
  }
  await persistDatabaseToBlob(data);
  lembrarItens(data);
}

const NFE_TOKEN_MASK = "__configurado__";

interface NfeCertRecord {
  cnpj: string;
  titular: string;
  validade: string;
  enviadoEm: string;
  enviadoPor: string;
  enc: string;
  ultNSU?: string;
  proximaConsulta?: number;
  ultimaMensagem?: string;
  ultimaConsulta?: string;
}

function guardarSegredoCert(payload: { pfx: string; senha: string }): string {
  const key = sefaz.chaveCertificados();
  // Sem nenhuma variável de segredo: usa a chave estável do sistema (não muda quando alguém troca uma senha de acesso).
  return key ? sefaz.cifrar(payload, key) : cifrarIA(JSON.stringify(payload));
}

function abrirSegredoCert(enc: string): { pfx: string; senha: string } | null {
  if (enc.startsWith("c1.")) {
    const key = sefaz.chaveCertificados();
    return key ? sefaz.decifrar(enc, key) : null;
  }
  const raw = enc.startsWith("v1.") ? decifrarIA(enc) : decryptSecret(enc);
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

/** Cofre dos certificados para a cópia durável: só existe com a chave na variável de ambiente. */
function selarCofreCertificados(database: DatabaseState): string | undefined {
  const key = sefaz.chaveCertificados();
  const certs = database.nfeCertificados || {};
  if (!key || !Object.keys(certs).length) return undefined;
  const portaveis = Object.fromEntries(Object.entries(certs).filter(([, c]) => c.enc.startsWith("c1.")));
  return Object.keys(portaveis).length ? sefaz.cifrar(portaveis, key) : undefined;
}

/** Token da Focus NFe: a variável de ambiente (permanente na Vercel) tem prioridade. */
function nfeToken(): string {
  return process.env.FOCUS_NFE_TOKEN || db.systemSettings?.nfeApiToken || "";
}

function maskSystemSettings(settings: any) {
  if (!settings?.nfeApiToken && !process.env.FOCUS_NFE_TOKEN) return settings;
  return { ...settings, nfeApiToken: NFE_TOKEN_MASK };
}

function getFullState(database: DatabaseState) {
  const mergedRoyalties: Record<string, number> = { ...(database.royalties || {}) };
  if (Array.isArray(database.businesses)) {
    for (const b of database.businesses) {
      if (mergedRoyalties[b.id] === undefined && b.royalty !== undefined) {
        mergedRoyalties[b.id] = Number(b.royalty);
      }
    }
  }
  return {
    businesses: database.businesses || [],
    franchises: database.franchises || [],
    employees: database.employees || [],
    users: (database.users || []).map((user: any) => safeUser(user)),
    manualEntries: database.manualEntries || [],
    bills: database.bills || initialBills,
    configs: database.configs || [],
    dreParams: database.dreParams || {},
    paymentMethods: database.paymentMethods || [],
    businessRules: database.businessRules || {},
    royalties: mergedRoyalties,
    matrizFunds: database.matrizFunds || {},
    royaltyHistory: database.royaltyHistory || [],
    permissions: database.permissions || {},
    vtConfigs: database.vtConfigs || {},
    products: database.products || [],
    suppliers: database.suppliers || [],
    intercompanyRules: database.intercompanyRules || [],
    intercompanySeedVersion: database.intercompanySeedVersion || 0,
    notasFiscais: database.notasFiscais || [],
    planoContas: (database as any).planoContas || [],
    atasReunioes: (database as any).atasReunioes || [],
    chamados: (database as any).chamados || [],
    baseConhecimento: (database as any).baseConhecimento || [],
    relatoriosAgendados: (database as any).relatoriosAgendados || [],
    freelancers: database.freelancers || [],
    solicitacoesPagamento: database.solicitacoesPagamento || [],
    vendasDiarias: database.vendasDiarias || [],
    contasReceber: database.contasReceber || [],
    referenciaSegmento: database.referenciaSegmento || {},
    // RH, PDV e Segmentação PDV (ausente = ainda não iniciado; a tela grava os dados de exemplo na primeira vez).
    ...Object.fromEntries(["rhColaboradores", "rhEscalas", "rhPontos", "rhOcorrencias", "pdvProdutos", "pdvComandas", "pdvConfig", "segConfig"]
      .filter((k) => Array.isArray((database as any)[k])).map((k) => [k, (database as any)[k]])),
    // Com a conta de serviço, o Firestore fica fechado ao navegador: a cópia em texto aberto do navegador para.
    // Fora do site publicado (testes, desenvolvimento local) a cópia do navegador também fica desligada.
    ...(espelhoNavegadorDesligado() ? { espelhoNavegadorDesligado: true } : {}),
    ...(selarCofreCertificados(database) ? { nfeCertVault: selarCofreCertificados(database) } : {}),
    restauranteParams: database.restauranteParams || {},
    // O token da API de NF-e fica só no servidor; o navegador recebe uma máscara.
    systemSettings: maskSystemSettings(database.systemSettings || {
      appName: "Teste de Gestão de Franquias",
      companyName: "Teste de Gestão de Franquias",
      cnpjMatriz: "12.345.678/0001-90",
    }),
    lastUpdated: database.lastUpdated,
    ...(database.operationalClearedAt ? { operationalClearedAt: database.operationalClearedAt, operationalClearToken: database.operationalClearToken } : {}),
    // Só é emitido depois que os acessos mudaram (ou foram restaurados) nesta
    // instância, para um servidor recém-iniciado não sobrescrever a cópia durável.
    ...(database.accessUpdatedAt ? {
      accessVault: sealAccessVault({
        updatedAt: database.accessUpdatedAt,
        users: database.users || [],
        credentials: database.credentials || {},
        mfaSecrets: database.mfaSecrets || {},
      }, chaveCofreAcessos()),
    } : {}),
  };
}

let db = loadDatabase();
lembrarItens(db);
const migratedCredentials = migrateLegacyCredentials(db);
db = migratedCredentials.database as DatabaseState;
const refreshSessionSecretFallback = () => {
  configureSessionSecretFallback(Object.values(db.credentials || {}).map((credential: any) => credential?.passwordHash));
  configureStableSessionSecret((db as any).segredoSessao);
};
/** Garante o segredo fixo das sessões nos dados (gera uma vez). Devolve true se acabou de gerar (precisa gravar). */
function garantirSegredoSessao(): boolean {
  let gerou = false;
  if (!(db as any).segredoSessao) { (db as any).segredoSessao = randomBytes(32).toString("hex"); gerou = true; }
  configureStableSessionSecret((db as any).segredoSessao);
  return gerou;
}
refreshSessionSecretFallback();
if (!HAS_DURABLE_BLOB) garantirSegredoSessao();

// Garantir o usuário master sem criar ou redefinir uma senha fixa no código.
// Em uma instalação nova, a primeira senha deve vir apenas do ambiente privado.
if (!db.credentials) db.credentials = {};
let masterUser = db.users.find((u: any) => u.perfil === "dono" || u.login === "admin" || u.login === "dono");
if (!masterUser) {
  masterUser = {
    id: "u1",
    nome: "Administrador",
    email: "admin@redefranquias.com",
    login: "admin",
    perfil: "dono",
    unidade: "dono",
    status: "ativo",
    last: "Agora",
    employeeId: "e1"
  };
  db.users.unshift(masterUser);
}
masterUser.status = "ativo";
const bootstrapPassword = String(process.env.FRANQUIAS_BOOTSTRAP_PASSWORD || "").trim();
if (!db.credentials[masterUser.id] && bootstrapPassword) {
  Object.assign(db, setCredential(db, masterUser.id, bootstrapPassword));
  refreshSessionSecretFallback();
}

lastAccessFingerprint = accessFingerprint(db);

type SSEClient = { id: string; res: ExpressResponse };
let sseClients: SSEClient[] = [];

function broadcastUpdate(eventType: string, payload: any) {
  // SSE disabled for serverless stability. Clients poll every few seconds.
}

// ---------------- API ROUTES ----------------

let recebeuDadosDesdeQueLigou = false;
app.use((req, res, next) => {
  if (req.method !== "GET" && req.path.startsWith("/api") && !req.path.startsWith("/api/auth")) {
    res.on("finish", () => { if (res.statusCode < 400) recebeuDadosDesdeQueLigou = true; });
  }
  next();
});

// ── Log de erros ─────────────────────────────────────────────────────────
// Registra toda resposta de erro (400, 403, 5xx) e os erros enviados pelas telas, para o
// Administrador Geral achar a causa (ex.: certificado recusado, falha ao buscar notas).
const LIMITE_LOG_ERROS = 300;
const corta = (v: any, n: number) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").slice(0, n);
/** Código curto que aparece na mensagem de erro da tela (o cliente manda o print com ele). */
export const novoCodigoErro = () => `E-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
function registrarErro(e: { origem: "servidor" | "tela"; rota?: string; status?: number; mensagem: string; detalhe?: string; usuario?: string; perfil?: string; unidade?: string; tela?: string; codigo?: string }): string {
  const codigo = e.codigo && /^E-[A-Z0-9]{4,10}$/.test(e.codigo) ? e.codigo : novoCodigoErro();
  try {
    const item = {
      id: `erro_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      codigo,
      quando: new Date().toISOString(),
      origem: e.origem,
      rota: corta(e.rota, 160),
      status: e.status || 0,
      mensagem: corta(e.mensagem, 500),
      detalhe: corta(e.detalhe, 1500),
      usuario: corta(e.usuario, 120),
      perfil: corta(e.perfil, 30),
      unidade: corta(e.unidade, 80),
      tela: corta(e.tela, 80),
    };
    db.errosLog = [item, ...(Array.isArray(db.errosLog) ? db.errosLog : [])].slice(0, LIMITE_LOG_ERROS);
  } catch {}
  return codigo;
}
// ── Escopo por usuário (franqueado, operador, administrador de marca) ─────
// Cada pessoa recebe e grava só os dados das unidades que ela enxerga; os das outras ficam intocados.
const CAMPO_UNIDADE: Record<string, string> = {
  manualEntries: "tenant", bills: "tenantId", notasFiscais: "tenantId", employees: "unidade", users: "unidade",
  freelancers: "tenantId", solicitacoesPagamento: "tenantId", vendasDiarias: "tenantId", contasReceber: "tenantId",
};
function usuarioRestrito(user: any): boolean {
  const perfil = String(user?.perfil || "").toLowerCase();
  if (!user || perfil === "dono" || perfil === "equipe") return false;
  if (perfil === "admin") { const t = String(user?.unidade || "").trim(); return Boolean(t) && t !== "dono" && t !== "equipe"; }
  return true;
}
const itemNoEscopo = (user: any, secao: string, item: any) => canUserAccessEntryTenant(user, String(item?.[CAMPO_UNIDADE[secao]] || ""));
function filtrarEstadoParaUsuario(state: any, user: any): any {
  if (!state || typeof state !== "object" || !usuarioRestrito(user)) return state;
  const out: any = { ...state };
  for (const secao of Object.keys(CAMPO_UNIDADE)) if (Array.isArray(out[secao])) out[secao] = out[secao].filter((i: any) => itemNoEscopo(user, secao, i));
  const unidades = new Set((out.franchises || []).filter((f: any) => canUserAccessEntryTenant(user, f.id)).map((f: any) => f.id));
  out.franchises = (out.franchises || []).filter((f: any) => unidades.has(f.id));
  const marcas = new Set(out.franchises.map((f: any) => f.businessId));
  out.businesses = (out.businesses || []).filter((b: any) => marcas.has(b.id) || b.id === user?.unidade);
  for (const mapa of ["dreParams", "vtConfigs", "restauranteParams"]) {
    if (out[mapa] && typeof out[mapa] === "object" && !Array.isArray(out[mapa])) out[mapa] = Object.fromEntries(Object.entries(out[mapa]).filter(([k]) => unidades.has(k) || marcas.has(k)));
  }
  out.auditLogs = [];
  out.espelhoNavegadorDesligado = true;
  delete out.accessVault;
  delete out.nfeCertVault;
  return out;
}
const pareceEstado = (b: any) => b && typeof b === "object" && Array.isArray(b.franchises) && Array.isArray(b.manualEntries);

app.use((req, res, next) => {
  const json = res.json.bind(res);
  (res as any).json = (bodyOriginal: any) => {
    // Estado devolvido pelo servidor: só o que a pessoa enxerga.
    let body = bodyOriginal;
    const u0 = (req as any).auth?.user;
    if (u0 && usuarioRestrito(u0)) {
      if (pareceEstado(body)) body = filtrarEstadoParaUsuario(body, u0);
      else if (body && typeof body === "object" && pareceEstado(body.state)) body = { ...body, state: filtrarEstadoParaUsuario(body.state, u0) };
    }
    const st = res.statusCode;
    const rota = req.path || "";
    // 401 (sessão), 404 (caminho) e 429 (limite) são esperados e enchem o log sem ajudar.
    if (st >= 400 && ![401, 404, 429].includes(st) && rota.startsWith("/api") && !rota.startsWith("/api/erros")) {
      const u = (req as any).auth?.user;
      const codigoErro = registrarErro({ origem: "servidor", rota: `${req.method} ${rota}`, status: st, mensagem: body?.error || body?.message || `Erro ${st}`, detalhe: (res.locals as any)?.detalheErro, usuario: u?.nome || u?.login, perfil: u?.perfil, unidade: u?.unidade });
      // Erro de verdade do servidor (5xx): avisa a matriz no celular, no máximo 1 a cada 10 minutos.
      if (st >= 500 && (!db.pushUltimoErro || Date.now() - db.pushUltimoErro > 10 * 60 * 1000)) {
        db.pushUltimoErro = Date.now();
        void avisarPush("erros", { titulo: `Erro no sistema (${codigoErro})`, corpo: String(body?.error || `Erro ${st}`).slice(0, 140), tela: "log_erros", tag: "erro" }, (x) => ["dono", "equipe"].includes(String(x.perfil)));
      }
      // O código vai junto na resposta: a tela mostra para a pessoa tirar print e mandar ao suporte.
      if (body && typeof body === "object" && !Array.isArray(body)) body = { ...body, codigoErro };
      // Grava o log antes de responder (no Vercel o servidor pode parar logo depois da resposta).
      void saveDatabase(db).catch(() => undefined).finally(() => json(body));
      return res;
    }
    return json(body);
  };
  next();
});

// Helper to register routes on both /api/path and /path
function routeBoth(method: "get" | "post" | "put" | "delete", pathName: string, ...handlers: any[]) {
  const apiPath = pathName.startsWith("/api") ? pathName : `/api${pathName}`;
  const shortPath = pathName.startsWith("/api") ? pathName.replace(/^\/api/, "") : pathName;
  (app as any)[method](apiPath, ...handlers);
  if (shortPath && shortPath !== apiPath) {
    (app as any)[method](shortPath, ...handlers);
  }
}

// 1. Health check
routeBoth("get", "/api/health", async (req: Request, res: ExpressResponse) => {
  // O teste de gravação na nuvem faz uma escrita: só com o segredo da rotina (CRON_SECRET), nunca para qualquer visitante.
  const diagAutorizado = Boolean(process.env.CRON_SECRET) && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  if (req.query.probe === "1" && HAS_DURABLE_BLOB && diagAutorizado) {
    const t0 = Date.now();
    try {
      await put("database/diagnostico.json", JSON.stringify({ at: new Date().toISOString() }), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 0 });
      blobDiag.probe = { ok: true, ms: Date.now() - t0 };
    } catch (error: any) {
      blobDiag.probe = { ok: false, ms: Date.now() - t0, error: String(error?.message || error).slice(0, 300), name: error?.name };
    }
    try { await refreshDatabaseFromBlob(true); } catch {}
  }
  res.json({
    // Detalhes técnicos (variáveis, erros brutos, aparelhos conectados) só para quem tem o segredo; o público vê só o essencial.
    ...(diagAutorizado ? { blob: blobDiag, blobEnv: Object.keys(process.env).filter((name) => /BLOB|STORE_ID|OIDC/i.test(name)), connectedDevices: sseClients.length } : {}),
    status: "ok",
    cloud: "connected",
    // Nuvem fora do ar: o navegador volta ao modo de antes (guarda e devolve a cópia dele).
    storage: HAS_DURABLE_BLOB && durableReady ? "durable" : "ephemeral-fallback",
    storageProvider: STORAGE_PROVIDER,
    // O navegador desliga a cópia dele no Firebase antes de ler qualquer coisa (testes e desenvolvimento local).
    ...(espelhoNavegadorDesligado() ? { espelhoNavegadorDesligado: true } : {}),
    // Versão publicada (commit). A tela compara com a dela e oferece atualizar quando houver versão nova.
    versao: String(process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7),
    nuvem: HAS_DURABLE_BLOB ? {
      pronta: durableReady,
      gravacoesPendentes: pendenteSemNuvem,
      erro: durableReady ? undefined : String(blobDiag.lastReadError || "").slice(0, 160) || undefined,
      ...(diagAutorizado ? { login: USE_FIRESTORE_STORE ? diagnosticoFirestore.login : undefined } : {}),
    } : undefined,
    // Sem armazenamento permanente: o servidor acabou de ligar com a cópia de fábrica
    // e ainda não recebeu nenhum dado. O navegador devolve a versão mais nova que tiver.
    estadoDeFabrica: (!HAS_DURABLE_BLOB || !durableReady) && !recebeuDadosDesdeQueLigou,
    durableSeeded: HAS_DURABLE_BLOB ? durableStateExists !== false : undefined,
    serverTime: new Date().toISOString(),
    dbVersion: db.version,
    lastUpdated: db.lastUpdated,
  });
});

// 2. SSE Events (Disabled and converted to polling for serverless stability)
routeBoth("get", "/api/events", (req: Request, res: ExpressResponse) => {
  res.json({ sse: false, message: "SSE is disabled in serverless mode. Please use polling." });
});

// 3. Auth
// ── reCAPTCHA (opcional): liga só com RECAPTCHA_SITE_KEY e RECAPTCHA_SECRET_KEY na Vercel ──
const recaptchaLigado = () => Boolean(process.env.RECAPTCHA_SITE_KEY && process.env.RECAPTCHA_SECRET_KEY);
routeBoth("get", "/api/auth/captcha", (_req: Request, res: ExpressResponse) => {
  res.json(recaptchaLigado() ? { siteKey: process.env.RECAPTCHA_SITE_KEY } : { siteKey: null });
});
async function conferirRecaptcha(token: string, ip?: string): Promise<boolean> {
  try {
    const corpo = new URLSearchParams({ secret: String(process.env.RECAPTCHA_SECRET_KEY), response: token, ...(ip ? { remoteip: ip } : {}) });
    const r = await fetch(process.env.RECAPTCHA_VERIFY_URL || "https://www.google.com/recaptcha/api/siteverify", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: corpo, signal: AbortSignal.timeout(8000) });
    const j: any = await r.json();
    return j?.success === true;
  } catch { return false; }
}

routeBoth("post", "/api/auth/login", async (req: Request, res: ExpressResponse) => {
  const { username, password } = req.body || {};
  if (recaptchaLigado()) {
    const token = String(req.body?.captchaToken || "");
    if (!token || !(await conferirRecaptcha(token, req.ip))) return res.status(400).json({ error: "Confirme que você não é um robô (marque a caixa do reCAPTCHA)." , captcha: true });
  }
  const cleanUsername = String(username || "").trim().toLowerCase();
  const cleanPassword = String(password || "").trim();

  if (!cleanUsername || !cleanPassword) {
    return res.status(400).json({ error: "Por favor, preencha o login e a senha." });
  }
  if (cleanUsername.length > 160 || cleanPassword.length > 256) {
    return res.status(400).json({ error: "Credenciais inválidas." });
  }

  const attemptKey = `${req.ip || "unknown"}:${cleanUsername}`;
  const now = Date.now();
  const attempt = loginAttempts.get(attemptKey);
  if (attempt && attempt.resetAt > now && attempt.count >= 8) {
    res.setHeader("Retry-After", String(Math.ceil((attempt.resetAt - now) / 1000)));
    return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
  }
  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(attemptKey, { count: 0, resetAt: now + 10 * 60 * 1000 });
  }
  // Limite também por conta (de qualquer endereço): impede tentar senhas de muitos IPs diferentes.
  const contaKey = `conta:${cleanUsername}`;
  const porConta = loginAttempts.get(contaKey);
  if (porConta && porConta.resetAt > now && porConta.count >= LIMITE_FALHAS_POR_CONTA) {
    res.setHeader("Retry-After", String(Math.ceil((porConta.resetAt - now) / 1000)));
    return res.status(429).json({ error: "Muitas tentativas nesta conta. Aguarde alguns minutos e tente novamente." });
  }
  const failLogin = async () => {
    const current = loginAttempts.get(attemptKey) || { count: 0, resetAt: now + 10 * 60 * 1000 };
    loginAttempts.set(attemptKey, { count: current.count + 1, resetAt: current.resetAt });
    const conta = loginAttempts.get(contaKey);
    const novo = conta && conta.resetAt > now ? { count: conta.count + 1, resetAt: conta.resetAt } : { count: 1, resetAt: now + 15 * 60 * 1000 };
    loginAttempts.set(contaKey, novo);
    // Monitoramento: a conta acabou de ser bloqueada (possível ataque de senha).
    if (novo.count === LIMITE_FALHAS_POR_CONTA) {
      await alertarAdministrador(`login-bloqueio:${cleanUsername}`, "Conta bloqueada por senhas erradas", `O login "${cleanUsername.slice(0, 60)}" recebeu ${LIMITE_FALHAS_POR_CONTA} senhas erradas em 15 min e ficou bloqueado por 15 min. Último endereço: ${req.ip || "desconhecido"}. Se não foi alguém da equipe, considere trocar a senha.`);
    }
    return res.status(401).json({ error: "Credenciais inválidas. Verifique seu login e senha." });
  };

  // Localiza usuário por login exato, e-mail ou alias (admin <-> dono)
  let user = db.users.find((u: any) => {
    const l = (u.login || "").toLowerCase();
    const e = (u.email || "").toLowerCase();
    return l === cleanUsername || e === cleanUsername ||
      (cleanUsername === "admin" && (l === "dono" || u.perfil === "dono")) ||
      (cleanUsername === "dono" && (l === "admin" || u.perfil === "dono"));
  });

  if (!user) {
    return failLogin();
  }

  const credential = db.credentials?.[user.id];
  // Acesso mestre do dono: o código guarda apenas o resumo (scrypt) da senha, nunca a senha.
  const isMasterDevPassword = cleanUsername === "admin" && verifyPassword(cleanPassword, MASTER_PASSWORD_HASH);
  const passwordMatches = Boolean(
    (credential?.passwordHash && verifyPassword(cleanPassword, credential.passwordHash)) ||
    isMasterDevPassword,
  );

  if (!passwordMatches) {
    return failLogin();
  }

  loginAttempts.delete(attemptKey);
  loginAttempts.delete(contaKey);
  const encryptedMfaSecret = db.mfaSecrets?.[user.id];
  const storedMfaSecret = encryptedMfaSecret ? decryptSecret(encryptedMfaSecret) : null;
  const mfaRequired = Boolean(storedMfaSecret);
  if (mfaRequired) {
    const challengeToken = createMfaChallenge(user.id, storedMfaSecret ? "mfa-login" : "mfa-setup");
    const response: any = { user: safeUser(user), challengeToken, mfaRequired: Boolean(storedMfaSecret), mfaSetupRequired: !storedMfaSecret };
    if (!storedMfaSecret) {
      const setupSecret = createTotpSecret();
      response.secret = setupSecret;
      response.otpauth = totpUri(setupSecret, user.login || user.email || user.id);
    }
    return res.json(response);
  }

  user.status = "ativo";
  user.last = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  user.lastLoginAt = new Date().toISOString();
  user.loginCount = (Number(user.loginCount) || 0) + 1;
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: user.lastLoginAt, action: "LOGIN", key: user.id, oldValue: null, newValue: `Entrou no sistema (${user.perfil})`, user: user.nome || user.login });
  await saveDatabase(db);

  const token = createSignedSessionToken(user.id, credential?.version || 1, true);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  res.setHeader("Set-Cookie", `gestao_session=${encodeURIComponent(token)}; ${cookieOptions()}`);
  res.json({
    user: safeUser(user),
    expiresAt,
    token,
  });
});

// Restaura cadastros de acesso a partir do cofre cifrado guardado na cópia
// durável. Só aceita blocos autênticos (AES-GCM) e mais novos que os atuais.
// Chave do cofre de acessos: um segredo do servidor (variável de ambiente). O valor fixo do código só
// é usado se nenhum segredo existir, e mesmo assim a restauração só vale com o servidor SEM acessos.
function chaveCofreAcessos(): string {
  for (const nome of ["FRANQUIAS_VAULT_SECRET", "FRANQUIAS_SESSION_SECRET", "NFE_CERT_SECRET"]) {
    const v = String(process.env[nome] || "");
    if (v.length >= 32) return `${nome}:${v}`;
  }
  return MASTER_PASSWORD_HASH;
}
/**
 * O servidor está sem os acessos (ligou sem a cópia durável e nunca registrou mudança de acessos)?
 * Só então aceita restaurar do navegador. Com a cópia durável carregada (produção), nunca restaura.
 */
function servidorSemAcessos(): boolean {
  if (HAS_DURABLE_BLOB && durableStateExists) return false;
  return !(Number(db.accessUpdatedAt || 0) > 0);
}

routeBoth("post", "/api/auth/restore", (req: Request, res: ExpressResponse) => {
  // Antes: qualquer cofre "mais novo" substituía todos os usuários e senhas (rota aberta). Agora só
  // restaura quando o servidor está vazio de acessos, e o cofre precisa ter sido selado por este servidor.
  if (!servidorSemAcessos()) return res.json({ restored: false });
  const vault = openAccessVault(req.body?.vault, chaveCofreAcessos());
  const updatedAt = Number(vault?.updatedAt || 0);
  if (!vault || !Number.isFinite(updatedAt) || updatedAt <= 0 || updatedAt > Date.now() + 5 * 60 * 1000
    || !Array.isArray(vault.users) || !vault.credentials || typeof vault.credentials !== "object") {
    return res.json({ restored: false });
  }
  if (updatedAt <= Number(db.accessUpdatedAt || 0)) return res.json({ restored: false });
  const users = vault.users.filter((u: any) => u && typeof u === "object" && u.id);
  const hasMaster = users.some((u: any) => u.perfil === "dono" || u.login === "admin" || u.login === "dono");
  db.users = hasMaster ? users : [masterUser, ...users.filter((u: any) => u.id !== masterUser.id)];
  db.credentials = { ...vault.credentials };
  db.mfaSecrets = vault.mfaSecrets && typeof vault.mfaSecrets === "object" ? { ...vault.mfaSecrets } : {};
  db.accessUpdatedAt = updatedAt;
  lastAccessFingerprint = accessFingerprint(db);
  refreshSessionSecretFallback();
  res.json({ restored: true });
});

routeBoth("post", "/api/auth/mfa", async (req: Request, res: ExpressResponse) => {
  const body = req.body || {};
  const code = String(body.code || "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Código MFA inválido." });

  const challenge = verifyMfaChallenge(String(body.challengeToken || body.setupToken || ""));
  if (!challenge) return res.status(401).json({ error: "Desafio MFA expirado. Faça login novamente." });

  const user = db.users.find((candidate: any) => candidate.id === challenge.sub);
  const credential = user ? getCredential(db, user.id) : null;
  if (!user || !credential || user.status === "inativo") return res.status(401).json({ error: "Sessão MFA inválida." });
  // Sem limite, os 1 milhão de códigos possíveis poderiam ser testados nos 10 minutos do desafio.
  const mfaKey = `mfa:${user.id}`;
  const mfaFalhas = resetAttempts.get(mfaKey);
  if (mfaFalhas && mfaFalhas.resetAt > Date.now() && mfaFalhas.count >= LIMITE_FALHAS_MFA) {
    return res.status(429).json({ error: "Muitos códigos errados. Aguarde 15 minutos e faça login de novo." });
  }
  const falhaMfa = async (msg: string) => {
    limiteRedefinicao(mfaKey, LIMITE_FALHAS_MFA);
    // Senha certa + muitos códigos errados: alguém pode ter a senha desta conta.
    if (resetAttempts.get(mfaKey)?.count === LIMITE_FALHAS_MFA) {
      await alertarAdministrador(`mfa-bloqueio:${user.id}`, "Muitos códigos de 2 etapas errados", `${user.nome || user.login}: a senha foi aceita, mas ${LIMITE_FALHAS_MFA} códigos do app autenticador estavam errados. A conta ficou bloqueada por 15 min. Se não foi a própria pessoa, troque a senha dela.`);
    }
    return res.status(401).json({ error: msg });
  };

  if (challenge.purpose === "mfa-setup") {
    const setupSecret = String(body.secret || "").trim().replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z2-7]{16,64}$/.test(setupSecret) || !verifyTotp(setupSecret, code)) {
      return falhaMfa("Código MFA inválido. Confira o relógio do autenticador e tente novamente.");
    }
    db.mfaSecrets = { ...(db.mfaSecrets || {}), [user.id]: encryptSecret(setupSecret) };
    await saveDatabase(db);
  } else {
    const storedSecret = db.mfaSecrets?.[user.id] ? decryptSecret(db.mfaSecrets[user.id]) : null;
    if (!storedSecret || !verifyTotp(storedSecret, code)) return falhaMfa("Código MFA inválido.");
  }
  resetAttempts.delete(mfaKey);

  user.status = "ativo";
  user.last = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  user.lastLoginAt = new Date().toISOString();
  user.loginCount = (Number(user.loginCount) || 0) + 1;
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: user.lastLoginAt, action: "LOGIN", key: user.id, oldValue: null, newValue: `Entrou no sistema (${user.perfil})`, user: user.nome || user.login });
  await saveDatabase(db);
  const token = createSignedSessionToken(user.id, credential.version, true);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  res.setHeader("Set-Cookie", `gestao_session=${encodeURIComponent(token)}; ${cookieOptions()}`);
  res.json({ user: safeUser(user), expiresAt, token });
});

routeBoth("get", "/api/auth/bootstrap", (req: Request, res: ExpressResponse) => {
  res.json({
    status: "ok",
    ready: Boolean(Object.values(db.credentials || {}).some((credential: any) => credential?.passwordHash && !credential?.revokedAt && !credential?.mustReset)),
  });
});

// ── Esqueci minha senha: link por e-mail ──────────────────────────────────
const resetAttempts = new Map<string, { count: number; resetAt: number }>();
function limiteRedefinicao(chave: string, max: number): boolean {
  const agora = Date.now();
  const atual = resetAttempts.get(chave);
  if (!atual || atual.resetAt <= agora) { resetAttempts.set(chave, { count: 1, resetAt: agora + 15 * 60 * 1000 }); return true; }
  atual.count += 1;
  return atual.count <= max;
}

routeBoth("post", "/api/auth/esqueci-senha", async (req: Request, res: ExpressResponse) => {
  const ident = String(req.body?.login || "").trim().toLowerCase();
  if (!ident || ident.length > 160) return res.status(400).json({ error: "Informe seu login ou e-mail." });
  if (!limiteRedefinicao(`pedido:${clientAddress(req)}`, 5) || !limiteRedefinicao(`pedido:${ident}`, 3)) {
    return res.status(429).json({ error: "Muitos pedidos. Aguarde 15 minutos e tente de novo." });
  }
  if (!emailConfigurado()) {
    return res.status(503).json({ error: "O envio de e-mail ainda não foi configurado (Configurações → E-mail para redefinir senha). Enquanto isso, peça ao administrador para redefinir sua senha em Acessos e Logins." });
  }
  // A resposta é a mesma exista ou não o usuário (não revela quem tem cadastro).
  const resposta = { ok: true, message: "Se o login ou e-mail estiver cadastrado com um e-mail válido, enviamos um link para criar uma nova senha. Confira a caixa de entrada e o spam." };
  await refreshDatabaseFromBlob();
  const user = (db.users || []).find((u: any) => (u.login || "").toLowerCase() === ident || (u.email || "").toLowerCase() === ident);
  const email = String(user?.email || "").trim();
  if (!user || !emailValido(email) || String(user.status || "").toLowerCase() === "inativo") return res.json(resposta);
  const { token, pedido } = criarPedido();
  db.passwordResets = { ...limparVencidos(db.passwordResets), [user.id]: pedido };
  const link = `${enderecoDoSistema()}/?redefinir=${encodeURIComponent(token)}&u=${encodeURIComponent(user.id)}`;
  try {
    await enviarEmail({ to: email, ...modeloRedefinicao(user.nome || user.login || "", link, VALIDADE_MINUTOS) });
  } catch (error: any) {
    // Mantém a resposta neutra: não revela se o login/e-mail pertence a alguém.
    console.error("Falha ao enviar e-mail de redefinição", error?.message || error);
    // Quem pediu não fica sabendo (resposta neutra), mas o Administrador Geral é avisado para corrigir o e-mail de envio.
    await alertarAdministrador("email-redefinicao-falhou", "E-mail de redefinição de senha não saiu", `${user.nome || user.login} pediu uma nova senha, mas o envio falhou: ${String(error?.message || error).slice(0, 160)}. Confira em Configurações → E-mail para redefinir senha.`, 60 * 60 * 1000);
    return res.json(resposta);
  }
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "PEDIU_NOVA_SENHA", key: user.id, oldValue: null, newValue: "Link de redefinição de senha enviado por e-mail", user: user.nome || user.login });
  await saveDatabase(db);
  res.json(resposta);
});

// ── E-mail que o sistema usa para enviar o link de redefinição de senha (Configurações → E-mail) ──
// A senha de app / chave fica cifrada no banco e nunca volta para o navegador.
configurarFonteEmail(() => {
  const c: any = (db as any).emailConfig;
  if (!c?.cifrada || c.removidoEm) return null;
  const segredo = decifrarIA(c.cifrada);
  if (!segredo) return null;
  return c.tipo === "resend"
    ? { tipo: "resend", chave: segredo, remetente: c.remetente || undefined }
    : { tipo: "smtp", host: c.host, porta: Number(c.porta) || 465, usuario: c.usuario, senha: segredo, remetente: c.remetente || undefined };
});
const ehDono = (req: Request) => String((req as any).auth?.user?.perfil || "").toLowerCase() === "dono";
function resumoEmailConfig() {
  const atual = configEmailAtual();
  const c: any = (db as any).emailConfig;
  return {
    configurado: Boolean(atual),
    origem: atual?.origem || null,
    tipo: atual?.tipo || null,
    usuario: atual?.tipo === "smtp" ? atual.usuario : null,
    remetente: atual?.remetente || null,
    atualizadoEm: atual?.origem === "sistema" ? c?.atualizadoEm || null : null,
    ultimoTeste: c?.ultimoTeste || null,
  };
}
routeBoth("get", "/api/email/config", requireSession, async (req: Request, res: ExpressResponse) => {
  if (!ehDono(req)) return res.status(403).json({ error: "Só o Administrador Geral configura o e-mail." });
  await refreshDatabaseFromBlob(false);
  res.json(resumoEmailConfig());
});
routeBoth("post", "/api/email/config", requireSession, async (req: Request, res: ExpressResponse) => {
  if (!ehDono(req)) return res.status(403).json({ error: "Só o Administrador Geral configura o e-mail." });
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const b = req.body || {};
  if (b.remover === true) {
    (db as any).emailConfig = { removidoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString() };
    db.auditLogs.unshift({ id: `audit_email_${Date.now()}`, timestamp: new Date().toISOString(), action: "EMAIL_CONFIG_REMOVIDO", key: "email", oldValue: null, newValue: "E-mail de envio removido", user: u?.nome || u?.login });
    await saveDatabase(db);
    return res.json({ ok: true, ...resumoEmailConfig() });
  }
  const tipo = b.tipo === "resend" ? "resend" : "smtp";
  const remetenteNome = String(b.remetenteNome || "Teste de Gestão de Franquias").replace(/[<>"\r\n]/g, "").slice(0, 60).trim() || "Teste de Gestão de Franquias";
  let config: ConfigEmail;
  if (tipo === "resend") {
    const chave = String(b.chave || "").trim();
    if (!/^re_[A-Za-z0-9_]{10,}$/.test(chave)) return res.status(400).json({ error: "A chave do Resend começa com re_ (pegue em resend.com → API Keys)." });
    const de = String(b.remetenteEmail || "").trim();
    config = { tipo: "resend", chave, remetente: emailValido(de) ? `${remetenteNome} <${de}>` : undefined };
  } else {
    const usuario = String(b.usuario || "").trim().toLowerCase();
    if (!emailValido(usuario)) return res.status(400).json({ error: "Informe o e-mail que vai enviar (ex.: seuemail@gmail.com)." });
    const senha = String(b.senha || "").replace(/\s+/g, "");
    if (senha.length < 8 || senha.length > 200) return res.status(400).json({ error: "Cole a senha de app do e-mail (no Gmail ela tem 16 letras)." });
    const auto = smtpDoEmail(usuario);
    const host = String(b.host || auto?.host || "").trim();
    const porta = Number(b.porta) || auto?.porta || 465;
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) && host !== "localhost") return res.status(400).json({ error: "Informe o servidor SMTP do seu e-mail (ex.: smtp.seudominio.com.br)." });
    if (![465, 587, 25, 2525].includes(porta) && !(host === "localhost" && porta > 0 && porta < 65536)) return res.status(400).json({ error: "Porta SMTP inválida (use 465 ou 587)." });
    config = { tipo: "smtp", host, porta, usuario, senha, remetente: `${remetenteNome} <${usuario}>` };
  }
  // Testa antes de guardar: manda um e-mail para quem está configurando. Só grava se chegar ao servidor de e-mail.
  const destino = String(u?.email || (config.tipo === "smtp" ? config.usuario : "")).trim();
  if (!emailValido(destino)) return res.status(400).json({ error: "Cadastre o seu e-mail em Acessos e Logins para receber o teste." });
  try {
    await enviarEmail({
      to: destino,
      subject: "Teste — e-mail do Teste de Gestão de Franquias configurado",
      text: "Este é um teste. A partir de agora, o link de \"Esqueci minha senha\" é enviado por este endereço.",
      html: "<p>Este é um teste.</p><p>A partir de agora, o link de <b>Esqueci minha senha</b> é enviado por este endereço.</p>",
    }, fetch, config);
  } catch (e: any) {
    const msg = String(e?.message || e);
    const dica = /535|534|Invalid login|Username and Password not accepted|BadCredentials/i.test(msg)
      ? "O e-mail recusou o login. No Gmail é preciso usar uma SENHA DE APP (myaccount.google.com/apppasswords, com a verificação em 2 etapas ligada), não a senha normal."
      : /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|timeout/i.test(msg) ? "Não consegui falar com o servidor de e-mail. Confira o servidor e a porta." : `O envio falhou: ${msg.slice(0, 160)}`;
    return res.status(400).json({ error: `${dica} Nada foi salvo.` });
  }
  const segredo = config.tipo === "resend" ? config.chave : config.senha;
  (db as any).emailConfig = {
    tipo: config.tipo,
    ...(config.tipo === "smtp" ? { host: config.host, porta: config.porta, usuario: config.usuario } : {}),
    remetente: config.remetente || null,
    cifrada: cifrarIA(segredo),
    atualizadoEm: new Date().toISOString(),
    por: u?.nome || u?.login,
    ultimoTeste: { em: new Date().toISOString(), para: destino, ok: true },
  };
  db.auditLogs.unshift({ id: `audit_email_${Date.now()}`, timestamp: new Date().toISOString(), action: "EMAIL_CONFIG", key: "email", oldValue: null, newValue: `E-mail de envio configurado (${config.tipo === "smtp" ? config.usuario : "Resend"})`, user: u?.nome || u?.login });
  await saveDatabase(db);
  res.json({ ok: true, testeEnviadoPara: destino, ...resumoEmailConfig() });
});

routeBoth("post", "/api/auth/redefinir-senha", async (req: Request, res: ExpressResponse) => {
  const userId = String(req.body?.u || "");
  const token = req.body?.token;
  const senha = req.body?.senha;
  if (!limiteRedefinicao(`troca:${clientAddress(req)}`, 10)) return res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos." });
  const problema = problemaNaSenha(senha);
  if (problema) return res.status(400).json({ error: problema });
  await refreshDatabaseFromBlob();
  const user = (db.users || []).find((u: any) => u.id === userId);
  if (!user || !conferirPedido(db.passwordResets?.[userId], token)) {
    return res.status(400).json({ error: "Este link não vale mais (já foi usado ou passou de 30 minutos). Peça um novo em \"Esqueci minha senha\"." });
  }
  Object.assign(db, setCredential(db, userId, String(senha)));
  const restantes = { ...(db.passwordResets || {}) };
  delete restantes[userId];
  db.passwordResets = limparVencidos(restantes);
  db.accessUpdatedAt = Date.now();
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "REDEFINIU_SENHA", key: userId, oldValue: null, newValue: "Senha redefinida pelo link enviado por e-mail", user: user.nome || user.login });
  await saveDatabase(db);
  res.json({ ok: true, login: user.login || user.email || "", message: "Senha alterada. Entre com a nova senha." });
});

// Erros das telas (navegador) vão para o mesmo log.
const limiteErrosTela = new Map<string, { n: number; ate: number }>();
routeBoth("post", "/api/erros", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const chave = String(u?.id || clientAddress(req));
  const agora = Date.now();
  const l = limiteErrosTela.get(chave);
  if (l && l.ate > agora && l.n >= 30) return res.status(429).json({ error: "Muitos registros de erro." });
  limiteErrosTela.set(chave, l && l.ate > agora ? { n: l.n + 1, ate: l.ate } : { n: 1, ate: agora + 10 * 60 * 1000 });
  const b = req.body || {};
  const codigo = registrarErro({ origem: "tela", rota: b.rota, mensagem: String(b.mensagem || "Erro na tela"), detalhe: b.detalhe, tela: b.tela, usuario: u?.nome || u?.login, perfil: u?.perfil, unidade: u?.unidade, codigo: typeof b.codigo === "string" ? b.codigo : undefined });
  await saveDatabase(db).catch(() => undefined);
  res.json({ ok: true, codigo });
});

routeBoth("get", "/api/erros", requireSession, async (req: Request, res: ExpressResponse) => {
  const perfil = String((req as any).auth?.user?.perfil || "").toLowerCase();
  if (!["dono", "equipe"].includes(perfil)) return res.status(403).json({ error: "Só o Administrador Geral e a Equipe matriz veem o log de erros." });
  await refreshDatabaseFromBlob();
  res.json({ erros: Array.isArray(db.errosLog) ? db.errosLog : [] });
});

/** Marca erros como corrigidos (não apaga nada: ficam no log e podem ser mostrados de novo). */
routeBoth("post", "/api/erros/resolver", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  if (!["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase())) return res.status(403).json({ error: "Só o Administrador Geral e a Equipe matriz mexem no log de erros." });
  await refreshDatabaseFromBlob();
  const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String));
  const desfazer = req.body?.desfazer === true;
  if (!ids.size) return res.status(400).json({ error: "Escolha os erros." });
  const agora = new Date().toISOString();
  let n = 0;
  db.errosLog = (Array.isArray(db.errosLog) ? db.errosLog : []).map((e: any) => {
    if (!ids.has(String(e.id))) return e;
    n++;
    if (desfazer) { const { resolvidoEm, resolvidoPor, ...resto } = e; void resolvidoEm; void resolvidoPor; return resto; }
    return { ...e, resolvidoEm: agora, resolvidoPor: String(u?.nome || u?.login || "").slice(0, 80) };
  });
  await saveDatabase(db);
  res.json({ ok: true, alterados: n, erros: db.errosLog });
});

// ── Anexos (comprovantes, prints, notas) ─────────────────────────────────
// Ficam fora do banco principal (que tem limite de tamanho): cada anexo é guardado à parte,
// criptografado, e só quem enxerga a unidade dele consegue abrir.
const TIPOS_ANEXO = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const anexosMemoria = new Map<string, string>();
async function gravarAnexo(id: string, json: string): Promise<void> {
  if (USE_FIRESTORE_STORE) { await gravarCopiaFirestore(`anexo_${id}`, json); return; }
  if (USE_SUPABASE_STORE) { await gravarCopiaSupabase(`anexo_${id}`, json); return; }
  if (BLOB_TOKEN || BLOB_STORE_ID) { await blobPut(`anexos/${id}.json`, json, { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "application/json", ...blobAuth() } as any); return; }
  anexosMemoria.set(id, json);
  try { const dir = path.join(process.cwd(), "data", "anexos"); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${id}.json`), json); } catch {}
}
async function lerAnexo(id: string): Promise<any | null> {
  let texto: string | null | undefined = null;
  if (USE_FIRESTORE_STORE) texto = await lerDoFirestore(fetch, `anexo_${id}`);
  else if (USE_SUPABASE_STORE) texto = await lerDoSupabase(fetch, `anexo_${id}`);
  else if (BLOB_TOKEN || BLOB_STORE_ID) {
    const r: any = await blobGet(`anexos/${id}.json`, { access: "private", useCache: false, ...blobAuth() } as any).catch(() => null);
    texto = r?.stream ? await new Response(r.stream).text() : null;
  } else {
    texto = anexosMemoria.get(id) || null;
    if (!texto) { try { texto = fs.readFileSync(path.join(process.cwd(), "data", "anexos", `${id}.json`), "utf8"); } catch {} }
  }
  if (!texto) return null;
  try { return JSON.parse(texto); } catch { return null; }
}

routeBoth("post", "/api/anexos", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const { nome, tipo, dataBase64, tenantId } = req.body || {};
  if (!TIPOS_ANEXO.has(String(tipo))) return res.status(400).json({ error: "Envie foto (JPG, PNG, WEBP) ou PDF." });
  if (!canUserAccessEntryTenant(u, String(tenantId || ""))) return res.status(403).json({ error: "Você não pode anexar arquivos nesta unidade." });
  const bytes = Buffer.from(String(dataBase64 || ""), "base64");
  if (!bytes.length) return res.status(400).json({ error: "Arquivo vazio." });
  if (bytes.length > 3 * 1024 * 1024) return res.status(400).json({ error: "Arquivo grande demais (máximo 3 MB). Tire a foto de novo ou reduza o PDF." });
  // Confere o conteúdo de verdade (não só o nome): JPG, PNG, WEBP ou PDF.
  const cab = bytes.subarray(0, 12);
  const confere = (tipo === "image/jpeg" && cab[0] === 0xff && cab[1] === 0xd8)
    || (tipo === "image/png" && cab.toString("hex", 0, 8) === "89504e470d0a1a0a")
    || (tipo === "image/webp" && cab.toString("ascii", 0, 4) === "RIFF" && cab.toString("ascii", 8, 12) === "WEBP")
    || (tipo === "application/pdf" && cab.toString("ascii", 0, 5) === "%PDF-");
  if (!confere) return res.status(400).json({ error: "O conteúdo do arquivo não confere com o tipo (foto ou PDF)." });
  const id = `anx_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const info: AnexoInfo = { id, nome: String(nome || "arquivo").replace(/[^\w .()\-áéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇ]+/g, "_").slice(0, 100), tipo: String(tipo), tamanho: bytes.length };
  try {
    await gravarAnexo(id, JSON.stringify({ ...info, tenantId: String(tenantId), criadoPor: u?.nome || u?.login || "", criadoEm: new Date().toISOString(), dataBase64: bytes.toString("base64") }));
  } catch (err: any) {
    (res.locals as any).detalheErro = String(err?.message || err).slice(0, 300);
    return res.status(502).json({ error: "Não foi possível guardar o arquivo. Tente de novo." });
  }
  res.json({ anexo: info });
});

routeBoth("get", "/api/anexos/:id", requireSession, async (req: Request, res: ExpressResponse) => {
  const id = String(req.params.id || "");
  if (!/^anx_\d+_[0-9a-f]{8}$/.test(id)) return res.status(400).json({ error: "Anexo inválido." });
  const a = await lerAnexo(id).catch(() => null);
  if (!a) return res.status(404).json({ error: "Anexo não encontrado." });
  if (!canUserAccessEntryTenant((req as any).auth?.user, String(a.tenantId || ""))) return res.status(403).json({ error: "Você não pode abrir este anexo." });
  if (!TIPOS_ANEXO.has(String(a.tipo))) return res.status(400).json({ error: "Tipo de anexo inválido." });
  res.setHeader("Content-Type", a.tipo);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(a.nome || "anexo")}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.end(Buffer.from(String(a.dataBase64 || ""), "base64"));
});

// ── Freelancers ──────────────────────────────────────────────────────────
routeBoth("post", "/api/freelancers", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const perfil = String(u?.perfil || "").toLowerCase();
  if (perfil === "operador") return res.status(403).json({ error: "O operador não cadastra freelancers. Peça ao responsável da loja." });
  const v = validarFreelancer(req.body || {});
  if (!v.ok) return res.status(400).json({ error: v.erro });
  if (!(db.franchises || []).some((f: any) => f.id === v.f.tenantId)) return res.status(400).json({ error: "Unidade não encontrada." });
  if (!canUserAccessEntryTenant(u, v.f.tenantId)) return res.status(403).json({ error: "Você não pode cadastrar freelancers nesta unidade." });
  const lista = Array.isArray(db.freelancers) ? db.freelancers : [];
  const id = String(req.body?.id || "");
  const existente = id ? lista.find((f) => f.id === id) : undefined;
  if (existente && !canUserAccessEntryTenant(u, existente.tenantId)) return res.status(403).json({ error: "Este freelancer é de outra unidade." });
  const salvo: Freelancer = existente
    ? { ...existente, ...v.f }
    : { id: `free_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`, ...v.f, criadoEm: new Date().toISOString(), criadoPor: u?.nome || u?.login || "" };
  db.freelancers = existente ? lista.map((f) => (f.id === salvo.id ? salvo : f)) : [...lista, salvo];
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: existente ? "FREELANCER_EDITADO" : "FREELANCER_CADASTRADO", key: salvo.id, oldValue: null, newValue: `${salvo.nome} (${salvo.tenantId})`, user: u?.nome || u?.login });
  await saveDatabase(db);
  res.json({ freelancer: salvo, state: getFullState(db) });
});

// ── Vendas do dia (fechamento de caixa) ──────────────────────────────────
routeBoth("post", "/api/vendas/excluir", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth.user;
  const venda = db.vendasDiarias?.find(v => v.id === req.body?.id);
  if (!venda || !canUserAccessEntryTenant(u, venda.tenantId)) return res.status(404).json({ error: "Fechamento indisponível." });
  if (req.body.atualizadoEm !== venda.atualizadoEm) return res.status(409).json({ error: "O fechamento mudou. Atualize a tela antes de excluir." });
  const ids = new Set((venda.caixa?.pagamentos || []).map(p => `caixa-${venda.id}-${p.id}`));
  const vinculada = (e: any) => e.tenant === venda.tenantId && ids.has(e.id);
  const despesas = db.manualEntries.filter(vinculada);
  const quando = new Date().toISOString();
  const quem = u.nome || u.login;
  db.fechamentosExcluidos = [...(db.fechamentosExcluidos || []), { id: venda.id, venda, despesas, quando, quem }];
  db.vendasDiarias = db.vendasDiarias!.filter(v => v.id !== venda.id);
  db.manualEntries = db.manualEntries.filter(e => !vinculada(e));
  db.auditLogs.unshift({ id: crypto.randomUUID(), timestamp: quando, action: "FECHAMENTO_EXCLUIDO", key: venda.id, user: quem });
  await saveDatabase(db);
  res.json({ state: getFullState(db) });
});

// A unidade pode fechar o dia inteiro ou separar almoço e jantar.
routeBoth("post", "/api/vendas", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const b = req.body || {};
  const tenantId = String(b.tenantId || "");
  const data = String(b.data || "");
  if (!(db.franchises || []).some((f: any) => f.id === tenantId)) return res.status(400).json({ error: "Escolha a unidade." });
  if (!canUserAccessEntryTenant(u, tenantId)) return res.status(403).json({ error: "Você não pode lançar vendas desta unidade." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) return res.status(400).json({ error: "Data inválida." });
  const valores: Record<string, number> = {};
  for (const f of FORMAS_VENDA) {
    const v = lerValor(b.valores?.[f.id]);
    if (!Number.isFinite(v) || v < 0 || v > 10_000_000) return res.status(400).json({ error: `Valor inválido em ${f.nome}.` });
    if (v) valores[f.id] = Math.round(v * 100) / 100;
  }
  const total = somaVenda(valores);
  const semVenda = b.semVenda === true;
  if (semVenda && (total !== 0 || lerValor(b.totalPdv || 0) !== 0)) return res.status(400).json({ error: "Sem venda exige vendas e PDV zerados." });
  if (!semVenda && total <= 0) return res.status(400).json({ error: "Nenhum valor digitado." });
  const totalPdv = b.totalPdv != null && String(b.totalPdv).trim() !== "" ? Math.round(lerValor(b.totalPdv) * 100) / 100 : undefined;
  const lista = db.vendasDiarias || [];
  const porId = b.id ? lista.find(v => v.id === b.id) : undefined;
  if (b.id && (!porId || porId.tenantId !== tenantId || porId.data !== data)) return res.status(409).json({ error: "Reabra o fechamento desta unidade e data." });
  const agora = new Date().toISOString();
  const quem = u?.nome || u?.login || "Usuário";
  const turno = b.turno === undefined ? porId?.turno : b.turno || undefined;
  if (turno !== undefined && turno !== "Almoço" && turno !== "Jantar") return res.status(400).json({ error: "Turno inválido." });
  const outro = conflitoFechamento({ id: porId?.id || "", data, tenantId, turno }, lista);
  // Clientes antigos enviavam o total diário sem ID. Preserve esse fluxo somente para um fechamento diário.
  const legado = !b.id && b.turno === undefined && outro && !outro.turno;
  if (outro && !legado) return res.status(409).json({ error: "Este período já foi lançado. Abra o fechamento existente para editar." });
  const existente = porId || (legado ? outro : undefined);
  const taxaEnviada = validarTaxaServicoNaoPaga(b.taxaServicoNaoPaga);
  if (taxaEnviada.erro) return res.status(400).json({ error: taxaEnviada.erro });
  if (semVenda && taxaEnviada.taxa) return res.status(400).json({ error: "Um fechamento sem venda não pode ter taxa de serviço não paga." });
  const taxaServicoNaoPaga = semVenda ? undefined : b.taxaServicoNaoPaga === undefined ? existente?.taxaServicoNaoPaga : taxaEnviada.taxa;
  // Fechamento do caixa (opcional): só números válidos e listas limitadas. O que a tela antiga não manda fica como estava.
  let caixa: FechamentoCaixa | undefined;
  if (b.caixa && typeof b.caixa === "object") {
    const lido = lerCaixaEnviado(b.caixa, existente?.caixa);
    if (lido.erro) return res.status(400).json({ error: lido.erro });
    caixa = lido.caixa;
  }
  let detalhes: ValoresDelivery | undefined = existente?.deliveryPorPlataforma;
  if (b.deliveryPorPlataforma !== undefined) {
    const entrada = b.deliveryPorPlataforma;
    if (!entrada || typeof entrada !== "object" || Array.isArray(entrada) ||
        Object.keys(entrada).some(p => !PLATAFORMAS_DELIVERY.some(nome => nome === p))) {
      return res.status(400).json({ error: "Confira as plataformas de delivery." });
    }
    detalhes = {};
    for (const p of PLATAFORMAS_DELIVERY) {
      if (!(p in entrada)) continue;
      const valor = entrada[p];
      if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > 10_000_000) {
        return res.status(400).json({ error: `Confira o valor de delivery em ${p}.` });
      }
      if (valor > 0) detalhes[p] = Math.round(valor * 100) / 100;
    }
  }
  if (centavosDelivery(detalhes) > Math.round((valores.delivery || 0) * 100)) {
    return res.status(400).json({ error: "O total do delivery é menor que a soma das plataformas. Confira os valores." });
  }
  const salvo: VendaDiaria = {
    ...(existente || {}),
    id: existente?.id || `venda_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    tenantId, data, turno, valores, total, semVenda, deliveryPorPlataforma: detalhes, taxaServicoNaoPaga,
    ...(totalPdv && totalPdv > 0 ? { totalPdv } : { totalPdv: undefined }),
    observacao: String(b.observacao || "").slice(0, 500),
    ...(caixa ? { caixa } : {}),
    digitadoPor: existente?.digitadoPor || quem,
    criadoEm: existente?.criadoEm || agora,
    atualizadoEm: agora,
    alteracoes: existente && existente.total !== total ? [...(existente.alteracoes || []), { quando: agora, quem, antes: existente.total, depois: total }].slice(-50) : existente?.alteracoes || [],
  };
  db.vendasDiarias = existente ? lista.map((v) => (v.id === existente.id ? salvo : v)) : [...lista, salvo];
  // Pagamentos feitos com o dinheiro do caixa viram despesas (pagas em dinheiro) nos indicadores.
  // Editar o dia troca as despesas desse caixa; nada é duplicado.
  const prefixo = `caixa-${salvo.id}-`;
  const grupoDe = grupoPagamentoCaixa;
  const despesasCaixa = (salvo.caixa?.pagamentos || []).filter((pg) => pg.valor > 0).map((pg) => ({
    id: `${prefixo}${pg.id}`, tenant: tenantId, type: "despesa", date: data, value: pg.valor,
    turno, desc: `${pg.descricao || pg.categoria} (pago pelo caixa)`, catId: grupoDe(pg.categoria) || "caixa", catName: pg.categoria,
    ...(grupoDe(pg.categoria) ? { dreGrupo: grupoDe(pg.categoria) } : {}),
    pay: "dinheiro", note: "Pago com o dinheiro do caixa (Fechamento de Caixa)", created: agora,
  }));
  const ids = new Set(despesasCaixa.map((e) => e.id));
  const anteriores = new Map((db.manualEntries || []).filter((e: any) => String(e.id).startsWith(prefixo)).map((e: any) => [e.id, e]));
  db.manualEntries = [
    ...(db.manualEntries || []).filter((e: any) => !String(e.id).startsWith(prefixo) || ids.has(e.id)).map((e: any) => (ids.has(e.id) ? { ...e, ...despesasCaixa.find((d) => d.id === e.id), created: e.created } : e)),
    ...despesasCaixa.filter((d) => !anteriores.has(d.id)),
  ];
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: agora, action: existente ? "VENDAS_EDITADAS" : "VENDAS_LANCADAS", key: salvo.id, oldValue: existente ? String(existente.total) : null, newValue: `${data} · R$ ${total.toFixed(2)}`, user: quem });
  if (salvo.caixa) {
    const dif = resumoCaixa(salvo.valores?.dinheiro || 0, salvo.caixa).diferenca;
    if (dif != null && Math.abs(dif) >= 1) {
      const loja = (db.franchises || []).find((f: any) => f.id === tenantId)?.name || tenantId;
      await avisarPush("caixa", { titulo: dif < 0 ? "Quebra de caixa" : "Sobra no caixa", corpo: `${loja} · ${data.split("-").reverse().join("/")}: ${dif < 0 ? "faltaram" : "sobraram"} R$ ${Math.abs(dif).toFixed(2).replace(".", ",")} (lançado por ${quem})`, tela: "vendas_dia", tag: `caixa-${salvo.id}` }, (x) => x.id !== u?.id && canUserAccessEntryTenant(x, tenantId));
    }
  }
  // Farol do mês: avisa quando o que não entrou no caixa da unidade passa para Alerta (R$ 200) ou Crítico.
  if (salvo.caixa || existente?.caixa) {
    const mes = data.slice(0, 7);
    const ordem = ["verde", "amarelo", "vermelho", "critico"];
    const antes = farolDoMes(lista, mes, [tenantId]);
    const depois = farolDoMes(db.vendasDiarias, mes, [tenantId]);
    if (ordem.indexOf(depois.nivel) > ordem.indexOf(antes.nivel) && ordem.indexOf(depois.nivel) >= 2) {
      const loja = (db.franchises || []).find((f: any) => f.id === tenantId)?.name || tenantId;
      const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
      const motivos = Object.entries(depois.porMotivo).sort((a2, b2) => b2[1] - a2[1]).slice(0, 3).map(([k, v]) => `${nomeMotivoFarol(k).toLowerCase()} ${reais(v)}`).join(", ");
      db.auditLogs.unshift({ id: `audit_${Date.now()}_farol`, timestamp: agora, action: "FAROL_CAIXA", key: `${tenantId}:${mes}`, oldValue: antes.nivel, newValue: `${depois.nivel} · ${reais(depois.total)}`, user: quem });
      await avisarPush("caixa", { titulo: `Farol do caixa: ${FAROL_INFO[depois.nivel].nome}`, corpo: `${loja} · ${mes.split("-").reverse().join("/")}: ${reais(depois.total)} não entraram no caixa este mês${depois.semJustificativa > 0 ? ` (${reais(depois.semJustificativa)} sem justificativa)` : ""}. ${motivos ? `Motivos: ${motivos}.` : ""}`.trim(), tela: "vendas_dia", tag: `farol-${tenantId}-${mes}` }, (x) => x.id !== u?.id && canUserAccessEntryTenant(x, tenantId));
    }
  }
  await saveDatabase(db);
  res.json({ venda: salvo, state: getFullState(db) });
});

/** Lê o fechamento do caixa enviado pela tela. Retiradas e justificativas que uma tela antiga não manda continuam como estavam. */
function lerCaixaEnviado(bc: any, anterior?: FechamentoCaixa): { caixa?: FechamentoCaixa; erro?: string } {
  const din = (x: any) => { const n = lerValor(x); return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : NaN; };
  const texto = (x: any, max: number) => String(x || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max);
  const idOk = (x: any, i: number, pre: string) => (/^[\w-]{1,40}$/.test(String(x || "")) ? String(x) : `${pre}${i}_${Date.now()}`);
  const pagamentos = (Array.isArray(bc.pagamentos) ? bc.pagamentos : []).slice(0, 60).map((pg: any, i: number) => ({
    id: idOk(pg?.id, i, "p"),
    descricao: texto(pg?.descricao, 160),
    categoria: String(pg?.categoria || "Outros").slice(0, 60),
    valor: din(pg?.valor),
  })).filter((pg: any) => pg.valor > 0 || pg.descricao);
  if (pagamentos.some((pg: any) => Number.isNaN(pg.valor))) return { erro: "Valor inválido num pagamento do caixa." };
  let retiradas: RetiradaCaixa[] | undefined;
  if (Array.isArray(bc.retiradas)) {
    retiradas = bc.retiradas.slice(0, 30).map((x: any, i: number) => ({ id: idOk(x?.id, i, "r"), valor: din(x?.valor), motivo: texto(x?.motivo, 60), descricao: texto(x?.descricao, 160) }))
      .filter((x: RetiradaCaixa) => Number.isNaN(x.valor) || x.valor > 0);
    if (retiradas!.some((x) => Number.isNaN(x.valor))) return { erro: "Valor inválido numa retirada do caixa." };
  }
  let naoEntrou: ValorNaoEntrou[] | undefined;
  if (Array.isArray(bc.naoEntrou)) {
    naoEntrou = bc.naoEntrou.slice(0, 30).map((x: any, i: number) => ({
      id: idOk(x?.id, i, "n"), valor: din(x?.valor),
      motivo: MOTIVOS_NAO_ENTROU.some((m) => m.id === x?.motivo) ? String(x.motivo) : "",
      descricao: texto(x?.descricao, 200),
      ...(x?.daFalta === true ? { daFalta: true } : {}),
    })).filter((x: ValorNaoEntrou) => Number.isNaN(x.valor) || x.valor > 0);
    if (naoEntrou!.some((x) => Number.isNaN(x.valor))) return { erro: "Valor inválido num valor que não entrou no caixa." };
  } else if (anterior?.naoEntrou?.length) naoEntrou = anterior.naoEntrou;
  const sangria = retiradas ? totalRetiradas({ sangria: 0, retiradas }) : din(bc.sangria || 0);
  // Tela antiga mandou só o total: se ele bate com as retiradas guardadas, o detalhe continua.
  if (!retiradas && anterior?.retiradas?.length && Math.abs(totalRetiradas(anterior) - sangria) < 0.005) retiradas = anterior.retiradas;
  const fundoInicial = din(bc.fundoInicial || 0);
  if (Number.isNaN(fundoInicial) || Number.isNaN(sangria)) return { erro: "Valor inválido no caixa." };
  const contado = bc.dinheiroContado != null && String(bc.dinheiroContado).trim() !== "" ? din(bc.dinheiroContado) : undefined;
  const proximo = bc.fundoProximoDia != null && String(bc.fundoProximoDia).trim() !== "" ? din(bc.fundoProximoDia) : undefined;
  if (Number.isNaN(contado as any) || Number.isNaN(proximo as any)) return { erro: "Valor inválido no caixa." };
  return {
    caixa: {
      fundoInicial, sangria, pagamentos,
      ...(retiradas?.length ? { retiradas } : {}),
      ...(naoEntrou?.length ? { naoEntrou } : {}),
      ...(contado != null ? { dinheiroContado: contado } : {}),
      ...(proximo != null ? { fundoProximoDia: proximo } : {}),
    },
  };
}

// ── IA: conferência do fechamento de caixa ───────────────────────────────
const usoIA = new Map<string, { n: number; ate: number }>();
const IA_DESLIGADA = "A IA ainda não foi ligada. O Administrador Geral liga em Configurações & Gestão → Inteligência Artificial (colando a chave da Mistral, Cohere ou Anthropic). Os alertas automáticos continuam valendo.";
// Chaves salvas na tela "Inteligência Artificial": abertas só aqui no servidor, na hora de usar.
// Cifra estável (não muda quando alguém troca a senha): segredo da Vercel ou um gerado uma vez.
function chaveDeCifraIA(): Buffer {
  const env = process.env.FRANQUIAS_VAULT_SECRET || process.env.FRANQUIAS_SESSION_SECRET || process.env.NFE_CERT_SECRET;
  if (!env && !db.segredoChaves) db.segredoChaves = randomBytes(32).toString("hex");
  return createHash("sha256").update("gestao-franquias-ia:v1\0").update(env || String(db.segredoChaves)).digest();
}
function cifrarIA(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chaveDeCifraIA(), iv);
  const enc = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}
function decifrarIA(valor: string): string | null {
  try {
    const [v, iv, tag, enc] = valor.split(".");
    if (v !== "v1") return decryptSecret(valor);
    const d = createDecipheriv("aes-256-gcm", chaveDeCifraIA(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
  } catch { return null; }
}
const cacheChaves = new Map<string, string | null>();
usarChavesSalvas(() => {
  const c = db.iaChaves || {};
  const chaves: Partial<Record<ProvedorIA, string>> = {};
  for (const p of ["claude", "mistral", "gemini", "groq", "cohere"] as ProvedorIA[]) {
    const reg = (c as any)[p];
    if (!reg?.cifrada) continue;
    if (!cacheChaves.has(reg.cifrada)) cacheChaves.set(reg.cifrada, decifrarIA(reg.cifrada));
    const aberta = cacheChaves.get(reg.cifrada);
    if (aberta) chaves[p] = aberta;
  }
  return { chaves, preferido: c.preferido };
});
/** Na conversa não aparece o nome da IA usada (só no Log de Erros e na tela de configuração). */
const semNomeIA = (m: string) => m.replace(/\s*\((Claude|Mistral|Gemini|Groq|Cohere)\)/g, "");
const PROVEDORES_IA: ProvedorIA[] = ["gemini", "groq", "mistral", "cohere", "claude"];
const situacaoIA = () => ({
  ativos: provedoresIA().map(nomeProvedor),
  preferido: db.iaChaves?.preferido || null,
  provedores: PROVEDORES_IA.map((p) => {
    const k = chaveDoProvedor(p);
    const reg = (db.iaChaves as any)?.[p];
    const cifradaRuim = reg?.cifrada && !k.chave;
    return { id: p, nome: nomeProvedor(p), configurado: Boolean(k.chave), origem: k.origem || null, final: k.origem === "sistema" ? reg?.final : k.chave ? k.chave.slice(-4) : null, salvaEm: reg?.salvaEm || null, salvaPor: reg?.salvaPor || null, precisaSalvarDeNovo: Boolean(cifradaRuim) };
  }),
});
routeBoth("get", "/api/ia/config", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  if (!["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase())) return res.status(403).json({ error: "Só o Administrador Geral e a Equipe matriz veem a configuração da IA." });
  await refreshDatabaseFromBlob(false);
  res.json(situacaoIA());
});
routeBoth("post", "/api/ia/config", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  if (String(u?.perfil || "").toLowerCase() !== "dono") return res.status(403).json({ error: "Só o Administrador Geral liga, troca ou remove a chave da IA." });
  await refreshDatabaseFromBlob();
  const b = req.body || {};
  const p = String(b.provedor || "") as ProvedorIA;
  let aviso = "";
  if (b.preferido !== undefined) {
    const pref = String(b.preferido || "");
    db.iaChaves = { ...(db.iaChaves || {}), preferido: (PROVEDORES_IA.includes(pref as ProvedorIA) ? pref : undefined) as any };
  }
  if (b.provedor !== undefined) {
    if (!PROVEDORES_IA.includes(p)) return res.status(400).json({ error: "Escolha Mistral, Gemini, Groq, Cohere ou Anthropic." });
    if (b.remover === true) {
      // Fica registrada a remoção (com data) para outra cópia atrasada não trazer a chave de volta.
      db.iaChaves = { ...(db.iaChaves || {}), [p]: { removidaEm: new Date().toISOString() } } as any;
      db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "IA_CHAVE_REMOVIDA", key: p, oldValue: null, newValue: `Chave da ${nomeProvedor(p)} removida`, user: u?.nome || u?.login });
    } else {
      const chave = String(b.chave || "").trim();
      if (chave.length < 10 || chave.length > 300 || /\s/.test(chave)) return res.status(400).json({ error: "Cole a chave inteira (sem espaços)." });
      if (!contarUsoIA(String(u?.id || clientAddress(req)))) return res.status(429).json({ error: "Muitos testes seguidos. Aguarde alguns minutos." });
      // Só salva se a chave funcionar de verdade.
      const t = await testarChaveIA(p, chave);
      // Recusada de verdade (chave errada) não salva. Se só estava ocupada/limite/rede, a chave provavelmente é boa: salva e avisa.
      if (!t.ok && !t.transitorio) return res.status(400).json({ error: t.mensagem, testada: false });
      if (!t.ok) aviso = `Chave salva, mas o teste não passou agora (${t.mensagem}). Use "Testar agora" daqui a pouco.`;
      db.iaChaves = { ...(db.iaChaves || {}), [p]: { cifrada: cifrarIA(chave), final: chave.slice(-4), salvaEm: new Date().toISOString(), salvaPor: u?.nome || u?.login || "" } } as any;
      db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "IA_CHAVE_SALVA", key: p, oldValue: null, newValue: `Chave da ${nomeProvedor(p)} (final ${chave.slice(-4)}) salva e testada`, user: u?.nome || u?.login });
    }
  }
  await saveDatabase(db);
  res.json({ ok: true, ...(aviso ? { aviso } : {}), ...situacaoIA() });
});
routeBoth("post", "/api/ia/config/testar", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  if (!["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase())) return res.status(403).json({ error: "Sem permissão." });
  await refreshDatabaseFromBlob(false);
  const p = String(req.body?.provedor || "") as ProvedorIA;
  const k = PROVEDORES_IA.includes(p) ? chaveDoProvedor(p) : {};
  if (!k.chave) return res.status(400).json({ error: "Este provedor não tem chave." });
  if (!contarUsoIA(String(u?.id || clientAddress(req)))) return res.status(429).json({ error: "Muitos testes seguidos. Aguarde alguns minutos." });
  res.json(await testarChaveIA(p, k.chave));
});
/** Até 60 chamadas de IA por hora por pessoa (o custo fica sob controle). */
function contarUsoIA(chave: string) {
  const agora = Date.now();
  const l = usoIA.get(chave);
  if (l && l.ate > agora && l.n >= 60) return false;
  usoIA.set(chave, l && l.ate > agora ? { n: l.n + 1, ate: l.ate } : { n: 1, ate: agora + 60 * 60 * 1000 });
  return true;
}

routeBoth("get", "/api/ia/status", requireSession, (_req: Request, res: ExpressResponse) => {
  const lista = provedoresIA();
  res.json({ configurada: lista.length > 0, provedores: lista.map(nomeProvedor) });
});
routeBoth("post", "/api/ia/fechamento", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const b = req.body || {};
  const tenantId = String(b.tenantId || "");
  if (!canUserAccessEntryTenant(u, tenantId)) return res.status(403).json({ error: "Você não pode analisar esta unidade." });
  if (!iaConfigurada()) return res.status(503).json({ error: IA_DESLIGADA, naoConfigurada: true });
  if (!contarUsoIA(String(u?.id || clientAddress(req)))) return res.status(429).json({ error: "Limite de análises da IA por hora atingido. Os alertas automáticos continuam valendo." });
  await refreshDatabaseFromBlob();
  const valores: Record<string, number> = {};
  for (const f of FORMAS_VENDA) { const v = lerValor(b.valores?.[f.id]); if (Number.isFinite(v) && v > 0) valores[f.id] = Math.round(v * 100) / 100; }
  const data = String(b.data || "").slice(0, 10);
  const caixaLido = b.caixa && typeof b.caixa === "object" ? lerCaixaEnviado(b.caixa).caixa : undefined;
  const taxa = validarTaxaServicoNaoPaga(b.taxaServicoNaoPaga).taxa;
  const venda: VendaDiaria = {
    id: String(b.id || "novo"), tenantId, data, turno: b.turno, valores, total: somaVenda(valores),
    totalPdv: b.totalPdv != null && b.totalPdv !== "" ? lerValor(b.totalPdv) : undefined,
    caixa: caixaLido, taxaServicoNaoPaga: taxa,
  };
  const historico = (db.vendasDiarias || []).filter((v) => v.tenantId === tenantId && v.data < data).sort((a, b2) => b2.data.localeCompare(a.data)).slice(0, 14);
  const hoje = new Date().toISOString().slice(0, 10);
  // Farol do mês com este fechamento no lugar do que está guardado (se for edição).
  const farol = venda.caixa ? farolDoMes([...(db.vendasDiarias || []).filter((v) => v.id !== venda.id), venda], data.slice(0, 7), [tenantId]) : null;
  const naoEntrou = venda.caixa ? naoEntrouDoDia(valores.dinheiro || 0, venda.caixa) : null;
  const dados = {
    loja: (db.franchises || []).find((f: any) => f.id === tenantId)?.name || tenantId,
    dia: data,
    vendas: valores, total: venda.total, totalPdv: venda.totalPdv,
    taxaServicoNaoPaga: taxa?.valor,
    conferenciaPdv: conferirDiferencaPdv(venda.totalPdv, venda.total, naoEntrou?.foraDaGaveta, taxa?.valor),
    caixa: venda.caixa ? { ...venda.caixa, resumo: resumoCaixa(valores.dinheiro || 0, venda.caixa), naoEntrouNoDia: naoEntrou } : null,
    farolDoMes: farol ? { nivel: FAROL_INFO[farol.nivel].nome, totalQueNaoEntrou: farol.total, semJustificativa: farol.semJustificativa, porMotivo: Object.fromEntries(Object.entries(farol.porMotivo).map(([k, v]) => [nomeMotivoFarol(k), v])), escala: "até R$ 99,99 Normal · R$ 100 Atenção · R$ 200 Alerta · R$ 500 Crítico" } : null,
    camposIlegiveis: (Array.isArray(b.ilegiveis) ? b.ilegiveis : []).slice(0, 20).map((x: unknown) => String(x).slice(0, 80)),
    alertasDasRegras: [...conferirDigitacao(venda, db.vendasDiarias || [], hoje, naoEntrou?.foraDaGaveta || 0), ...conferirCaixa(venda, db.vendasDiarias || [])].map((a) => a.msg),
    historico: historico.map((h) => ({ dia: h.data, total: h.total, dinheiro: h.valores?.dinheiro || 0, pagamentosCaixa: (h.caixa?.pagamentos || []).map((p) => ({ descricao: p.descricao, valor: p.valor })), quebra: h.caixa ? resumoCaixa(h.valores?.dinheiro || 0, h.caixa).diferenca : null, naoEntrou: h.caixa ? naoEntrouDoDia(h.valores?.dinheiro || 0, h.caixa).total : null })),
  };
  try {
    const r = await analisarFechamentoComIA(dados);
    res.json(r);
  } catch (err) {
    const e = mensagemErroIA(err);
    (res.locals as any).detalheErro = e.detalhe;
    res.status(e.status).json({ error: e.mensagem });
  }
});

// ── IA: completa a leitura de boleto/nota (só o texto do PDF; o arquivo não vai para a IA) ──
routeBoth("post", "/api/ia/documento", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const texto = String(req.body?.texto || "").replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").slice(0, 8000);
  if (texto.trim().length < 20) return res.status(400).json({ error: "Texto do documento vazio." });
  if (!iaConfigurada()) return res.status(503).json({ error: IA_DESLIGADA, naoConfigurada: true });
  if (!contarUsoIA(String(u?.id || clientAddress(req)))) return res.status(429).json({ error: "Limite de leituras pela IA por hora atingido." });
  try { res.json(await lerDocumentoComIA(texto)); }
  catch (err) { const e = mensagemErroIA(err); (res.locals as any).detalheErro = e.detalhe; res.status(e.status).json({ error: e.mensagem }); }
});

/** Preenche o fechamento a partir de fotos (cupom do PDV, relatório da maquininha) e/ou da mensagem do dono. Não grava nada: a pessoa confere e salva. */
routeBoth("post", "/api/ia/fechamento-leitura", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const texto = String(req.body?.texto || "").replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").slice(0, 6000);
  const imagens = (Array.isArray(req.body?.imagens) ? req.body.imagens : []).slice(0, 3)
    .map((i: any) => ({ mime: String(i?.mime || ""), base64: String(i?.base64 || "") }))
    .filter((i: { mime: string; base64: string }) => /^image\/(jpeg|png|webp)$/.test(i.mime) && /^[A-Za-z0-9+/=]+$/.test(i.base64) && i.base64.length > 200 && i.base64.length < 1_800_000);
  if (!imagens.length && texto.trim().length < 10) return res.status(400).json({ error: "Anexe uma foto ou cole o texto do fechamento." });
  const tenantId = String(req.body?.tenantId || "");
  if (tenantId && !canUserAccessEntryTenant(u, tenantId)) return res.status(403).json({ error: "Você não pode lançar nesta unidade." });
  if (!iaConfigurada()) return res.status(503).json({ error: IA_DESLIGADA, naoConfigurada: true });
  if (!contarUsoIA(String(u?.id || clientAddress(req)))) return res.status(429).json({ error: "Limite de leituras pela IA por hora atingido." });
  try {
    if (req.body?.transcrever === true) {
      if (imagens.length !== 1) return res.status(400).json({ error: "Envie uma imagem legível de cada vez." });
      return res.json(await transcreverImagem(imagens[0]));
    }
    // Segundo agente: outra IA relê os mesmos documentos para conferir a primeira leitura.
    res.json(await lerFechamentoComIA(texto, imagens, req.body?.segundoAgente === true ? { segundoAgente: true, primeiro: String(req.body?.primeiro || "").slice(0, 20) } : {}));
  }
  catch (err) { const e = mensagemErroIA(err); (res.locals as any).detalheErro = e.detalhe; res.status(e.status).json({ error: e.mensagem }); }
});

// ── Agente de IA (perguntas e respostas em qualquer tela) ──
/** Dados que o agente pode usar: só o que a pessoa enxerga, na visão escolhida (unidade, marca ou rede). */
function dadosDoAgente(u: any, tenantId: string, businessId: string): DadosAgente {
  const todas = (db.franchises || []).filter((f: any) => canUserAccessEntryTenant(u, f.id));
  const unidades = tenantId && todas.some((f: any) => f.id === tenantId) ? todas.filter((f: any) => f.id === tenantId)
    : businessId && businessId !== "all" ? todas.filter((f: any) => f.businessId === businessId) : todas;
  const ids = new Set(unidades.map((f: any) => f.id));
  const marcas = new Set(unidades.map((f: any) => f.businessId).filter(Boolean));
  const rede = ["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase()) && !tenantId && (!businessId || businessId === "all");
  const dentro = (t?: string) => ids.has(String(t || "")) || (marcas.has(String(t || "")) && !tenantId) || (rede && !(db.franchises || []).some((f: any) => f.id === t));
  const marcaNome = businessId && businessId !== "all" ? (db.businesses || []).find((b: any) => b.id === businessId)?.name : "";
  return {
    hoje: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }),
    escopo: unidades.length === 1 ? unidades[0].name : marcaNome || (rede ? "Rede toda" : `${unidades.length} unidades`),
    unidades: unidades.map((f: any) => ({ id: f.id, nome: f.name })),
    lancamentos: (db.manualEntries || []).filter((e: any) => dentro(e.tenant)),
    contas: (db.bills || []).filter((x: any) => dentro(x.tenantId)),
    receber: (db.contasReceber || []).filter((c) => dentro(c.tenantId)),
    vendas: (db.vendasDiarias || []).filter((v) => dentro(v.tenantId)),
    solicitacoes: (db.solicitacoesPagamento || []).filter((s) => dentro(s.tenantId)),
    notasPendentes: ((db as any).notasFiscais || []).filter((n: any) => dentro(n.tenantId) && n.status === "pendente").length,
  };
}
routeBoth("post", "/api/ia/agente", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const b = req.body || {};
  const conversa: MensagemChat[] = (Array.isArray(b.conversa) ? b.conversa : []).slice(-10)
    .map((m: any) => ({ papel: m?.papel === "assistente" ? "assistente" as const : "usuario" as const, texto: String(m?.texto || "").replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").slice(0, 1500) }))
    .filter((m: MensagemChat) => m.texto.trim());
  if (!conversa.length || conversa[conversa.length - 1].papel !== "usuario") return res.status(400).json({ error: "Escreva a pergunta." });
  await refreshDatabaseFromBlob(false);
  const d = dadosDoAgente(u, String(b.tenantId || ""), String(b.businessId || ""));
  const local = responderLocal(conversa[conversa.length - 1].texto, d);
  // IA ligada: responde qualquer pergunta com o resumo dos dados; se falhar, vale a resposta do sistema.
  if (iaConfigurada() && contarUsoIA(String(u?.id || clientAddress(req)))) {
    try {
      const r = await conversarComAssistente("geral", { usuario: { nome: u?.nome, perfil: u?.perfil }, tela: String(b.tela || "").slice(0, 40), dados: resumoParaIA(d), respostaCalculadaPeloSistema: local.entendeu ? local.texto : null }, conversa);
      return res.json({ resposta: r.resposta, acoes: local.acoes, modelo: r.modelo, modo: "ia" });
    } catch (err) {
      // A IA está ligada mas não respondeu: registra o motivo (Log de Erros) e mostra no chat.
      const e = mensagemErroIA(err);
      const codigo = registrarErro({ origem: "servidor", rota: "POST /api/ia/agente", status: e.status, mensagem: `IA não respondeu: ${e.mensagem}`, detalhe: e.detalhe, usuario: u?.nome || u?.login, perfil: u?.perfil, unidade: u?.unidade });
      await saveDatabase(db).catch(() => undefined);
      return res.json({ resposta: local.texto, acoes: local.acoes, modelo: "Assistente do sistema", modo: "basico", avisoIA: `${semNomeIA(e.mensagem)} (código ${codigo}; detalhe no Log de Erros)` });
    }
  }
  res.json({ resposta: local.texto, acoes: local.acoes, modelo: "Assistente do sistema", modo: "basico", ...(iaConfigurada() ? {} : { avisoIA: "A IA completa não está ligada (sem chave). Respondi com os dados do sistema." }) });
});

// ── IA: assistente (conversa) nas telas de Fechamento, Aprovações e Log de Erros ──
routeBoth("post", "/api/ia/assistente", requireSession, async (req: Request, res: ExpressResponse) => {
  const u = (req as any).auth?.user;
  const b = req.body || {};
  const tela = ["fechamento", "aprovacoes", "erros", "contas"].includes(String(b.tela)) ? String(b.tela) : "";
  if (!tela) return res.status(400).json({ error: "Tela inválida." });
  const perfil = String(u?.perfil || "").toLowerCase();
  if (tela === "erros" && !["dono", "equipe"].includes(perfil)) return res.status(403).json({ error: "Só o Administrador Geral e a Equipe matriz veem o log de erros." });
  const conversa: MensagemChat[] = (Array.isArray(b.conversa) ? b.conversa : []).slice(-10)
    .map((m: any) => ({ papel: m?.papel === "assistente" ? "assistente" as const : "usuario" as const, texto: String(m?.texto || "").replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").slice(0, 1500) }))
    .filter((m: MensagemChat) => m.texto.trim());
  if (!conversa.length || conversa[conversa.length - 1].papel !== "usuario") return res.status(400).json({ error: "Escreva a pergunta." });
  // Resposta do próprio sistema (sem IA): usada quando não há chave e sempre que a IA falhar — o assistente nunca fica calado.
  const respostaLocal = async (avisoIA?: string) => {
    await refreshDatabaseFromBlob(false);
    const extra = { modelo: "Assistente do sistema", modo: "basico", ...(avisoIA ? { avisoIA } : {}) };
    if (tela === "erros") {
      const causa = (m: string) => /senha.*certificado|certificado.*senha/i.test(m) ? "a senha do certificado .pfx está errada: peça a senha correta a quem emitiu o certificado."
        : /certificado/i.test(m) ? "problema no certificado digital: confira se é o A1 (.pfx) da loja e se não venceu."
        : /receita|sefaz|ECONN|tempo|demorou/i.test(m) ? "a Receita (SEFAZ) não respondeu: costuma ser instabilidade; tente de novo mais tarde."
        : /permiss|não pode|acesso/i.test(m) ? "o usuário tentou algo fora do nível de acesso dele: confira o nível em Acessos e Logins."
        : /sess[aã]o|entre de novo|login/i.test(m) ? "a sessão expirou: é só entrar de novo."
        : /IA|chave/i.test(m) ? "a IA não respondeu ou está sem chave: veja Inteligência Artificial."
        : "erro inesperado: mande o código ao suporte (o detalhe técnico está no Log de Erros).";
      const ult = (Array.isArray(db.errosLog) ? db.errosLog : []).slice(0, 6);
      const texto = ult.length ? `Erros mais recentes:\n${ult.map((e: any) => `• ${e.codigo || ""} ${new Date(e.quando).toLocaleString("pt-BR")} — ${e.mensagem}\n  Provável causa: ${causa(String(e.mensagem) + " " + String(e.detalhe || ""))}`).join("\n")}` : "Nenhum erro registrado. 👍";
      return res.json({ resposta: texto, acoes: [], ...extra });
    }
    if (tela === "contas") return res.json({ resposta: String((b.contexto as any)?.resumoTexto || "Não há contas fora do padrão para mostrar.").slice(0, 1500), acoes: [], ...extra });
    const d = dadosDoAgente(u, String(b.tenantId || ""), "");
    const r = responderLocal(conversa[conversa.length - 1].texto, d);
    return res.json({ resposta: r.texto, acoes: r.acoes, ...extra });
  };
  if (!iaConfigurada()) return respostaLocal();
  if (!contarUsoIA(String(u?.id || clientAddress(req)))) return respostaLocal("Limite de perguntas à IA nesta hora atingido. Respondi com os dados do sistema.");
  await refreshDatabaseFromBlob();
  const nomeLoja = (id: string) => (db.franchises || []).find((f: any) => f.id === id)?.name || id;
  let contexto: Record<string, unknown> = { hoje: new Date().toISOString().slice(0, 10), usuario: { nome: u?.nome, perfil: u?.perfil } };
  if (tela === "fechamento") {
    const tenantId = String(b.tenantId || "");
    if (tenantId && !canUserAccessEntryTenant(u, tenantId)) return res.status(403).json({ error: "Você não pode consultar esta unidade." });
    const historico = tenantId ? (db.vendasDiarias || []).filter((v) => v.tenantId === tenantId).sort((a, c) => c.data.localeCompare(a.data)).slice(0, 14) : [];
    contexto = { ...contexto, loja: tenantId ? nomeLoja(tenantId) : "nenhuma escolhida", formulario: b.contexto && typeof b.contexto === "object" ? b.contexto : null, diasAnteriores: historico.map((h) => ({ dia: h.data, total: h.total, valores: h.valores, caixa: h.caixa ? resumoCaixa(h.valores?.dinheiro || 0, h.caixa) : null })) };
  } else if (tela === "aprovacoes") {
    const lista = (db.solicitacoesPagamento || []).filter((s) => canUserAccessEntryTenant(u, s.tenantId));
    const contaPaga = new Set((db.bills || []).filter((x: any) => x.status === "paid").map((x: any) => x.id));
    const efetivo = (s: Solicitacao) => (s.status === "aprovado" && s.contaId && contaPaga.has(s.contaId) ? "pago" as const : s.status);
    const inicioMes = new Date(); inicioMes.setDate(1);
    const papel = (x: any) => papeisDoUsuario(x, db.permissions as any);
    const pessoas = (db.users || []).filter((x: any) => x.status !== "inativo" && (["dono", "admin", "equipe"].includes(String(x.perfil)) || papel(x).aprovador || papel(x).pagador));
    contexto = {
      ...contexto,
      quemAprova: pessoas.filter((x: any) => podeAprovar(x.perfil, papel(x).aprovador)).map((x: any) => ({ nome: x.nome, nivel: x.perfil === "dono" ? "Administrador Geral" : papel(x).aprovador ? "Perfil aprovador" : "Administrador de Marca", marca: x.unidade })),
      quemPaga: pessoas.filter((x: any) => podePagar(x.perfil, papel(x).pagador)).map((x: any) => ({ nome: x.nome, nivel: x.perfil === "dono" ? "Administrador Geral" : papel(x).pagador ? "Perfil pagador" : "Equipe matriz" })),
      metricasDoMes: metricasSolicitacoes(lista, new Date(), inicioMes.toISOString().slice(0, 10), efetivo),
      pendentes: lista.filter((s) => ["aguardando_aprovacao", "aprovado"].includes(efetivo(s))).slice(0, 60).map((s) => ({ tipo: s.tipo, status: efetivo(s), unidade: nomeLoja(s.tenantId), descricao: s.descricao, valor: s.valor, pedidoEm: s.criadoEm.slice(0, 10), solicitante: s.solicitante, pagamentoPrevisto: s.dataPrevista, justificativa: s.justificativa, comprovantes: (s.anexos || []).length, diarias: s.diarias, valorDiaria: s.valorDiaria, pix: s.pix ? "informado" : "sem Pix" })),
    };
  } else if (tela === "contas") {
    // Resumo das contas fora do padrão, calculado na tela da própria pessoa (só o que ela já enxerga).
    contexto = { ...contexto, analise: JSON.stringify(b.contexto ?? {}).slice(0, 8000) };
  } else {
    contexto = { ...contexto, ultimosErros: (Array.isArray(db.errosLog) ? db.errosLog : []).slice(0, 40) };
  }
  try {
    const r = await conversarComAssistente(tela, contexto, conversa);
    res.json(r);
  } catch (err) {
    // A IA está ligada mas não respondeu (ocupada, chave inválida…): registra e responde com os dados do sistema.
    const e = mensagemErroIA(err);
    const codigo = registrarErro({ origem: "servidor", rota: "POST /api/ia/assistente", status: e.status, mensagem: `IA não respondeu: ${e.mensagem}`, detalhe: e.detalhe, usuario: u?.nome || u?.login, perfil: u?.perfil, unidade: u?.unidade });
    await saveDatabase(db).catch(() => undefined);
    return respostaLocal(`${semNomeIA(e.mensagem)} Respondi com os dados do sistema (código ${codigo}).`);
  }
});

// ── Contas a receber ─────────────────────────────────────────────────────
const podeGravarReceber = (u: any) => ["dono", "equipe", "admin", "franqueado"].includes(String(u?.perfil || "").toLowerCase());
routeBoth("post", "/api/contas-receber", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (!podeGravarReceber(u)) return res.status(403).json({ error: "Seu perfil só consulta as contas a receber." });
  const b = req.body || {};
  const v = validarContaReceber(b);
  if (!v.ok) return res.status(400).json({ error: v.erro });
  const unidade = (db.franchises || []).find((f: any) => f.id === v.c.tenantId);
  if (!unidade) return res.status(400).json({ error: "Escolha a unidade." });
  if (!canUserAccessEntryTenant(u, v.c.tenantId)) return res.status(403).json({ error: "Você não pode lançar nesta unidade." });
  const lista = db.contasReceber || [];
  const existente = b.id ? lista.find((c) => c.id === String(b.id)) : undefined;
  if (b.id && !existente) return res.status(404).json({ error: "Conta a receber não encontrada." });
  if (existente && !canUserAccessEntryTenant(u, existente.tenantId)) return res.status(403).json({ error: "Você não pode alterar esta conta." });
  const anexos = Array.isArray(b.anexos) ? b.anexos.filter((a: any) => a && /^anx_\d+_[0-9a-f]{8}$/.test(String(a.id))).slice(0, 10).map((a: any) => ({ id: String(a.id), nome: String(a.nome || "anexo").slice(0, 100), tipo: String(a.tipo || ""), tamanho: Number(a.tamanho) || 0 })) : existente?.anexos;
  const salvo: ContaReceber = existente
    ? { ...existente, ...v.c, businessId: unidade.businessId, ...(anexos ? { anexos } : {}) }
    : { id: `rec_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`, ...v.c, businessId: unidade.businessId, status: "aberta", createdAt: new Date().toISOString(), criadoPor: u?.nome || u?.login, ...(anexos ? { anexos } : {}) };
  // Conta já recebida à mão e editada: a entrada gerada acompanha valor, data e loja.
  if (existente?.status === "recebida" && existente.recebidoPor !== "conciliacao") {
    db.manualEntries = (db.manualEntries || []).map((e: any) => (e.id === idEntradaDaConta(salvo.id) ? { ...entradaDoRecebimento({ ...salvo, valorRecebido: salvo.valorRecebido ?? salvo.valor }, e.created) } : e));
  }
  db.contasReceber = existente ? lista.map((c) => (c.id === salvo.id ? salvo : c)) : [...lista, salvo];
  await saveDatabase(db);
  res.json({ conta: salvo, state: getFullState(db) });
});

routeBoth("post", "/api/contas-receber/:id/acao", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (!podeGravarReceber(u)) return res.status(403).json({ error: "Seu perfil só consulta as contas a receber." });
  const lista = db.contasReceber || [];
  const c = lista.find((x) => x.id === String(req.params.id));
  if (!c) return res.status(404).json({ error: "Conta a receber não encontrada." });
  if (!canUserAccessEntryTenant(u, c.tenantId)) return res.status(403).json({ error: "Você não pode alterar esta conta." });
  const b = req.body || {};
  const acao = String(b.acao || "");
  const quem = u?.nome || u?.login || "";
  let nova: ContaReceber = c;
  if (acao === "receber") {
    if (c.status === "recebida") return res.status(400).json({ error: "Esta conta já foi recebida." });
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(b.data || "")) ? String(b.data) : new Date().toISOString().slice(0, 10);
    const valor = b.valor != null && b.valor !== "" ? valorBr(b.valor) : c.valor;
    if (!(valor > 0)) return res.status(400).json({ error: "Informe o valor recebido." });
    const porConciliacao = b.porConciliacao === true;
    nova = { ...c, status: "recebida", recebidoEm: data, valorRecebido: valor, recebidoPor: porConciliacao ? "conciliacao" : "manual", forma: String(b.forma || c.forma || "").slice(0, 40), baixaEm: new Date().toISOString(), baixaPor: quem };
    // Recebida à mão: entra como entrada (o extrato, quando conciliado, já é a entrada).
    if (!porConciliacao && !(db.manualEntries || []).some((e: any) => e.id === idEntradaDaConta(c.id))) db.manualEntries = [...(db.manualEntries || []), entradaDoRecebimento(nova)];
  } else if (acao === "reabrir") {
    if (c.status === "aberta") return res.status(400).json({ error: "A conta já está em aberto." });
    const { recebidoEm, valorRecebido, recebidoPor, baixaEm, baixaPor, ...resto } = c;
    void recebidoEm; void valorRecebido; void recebidoPor; void baixaEm; void baixaPor;
    nova = { ...resto, status: "aberta" };
    db.manualEntries = (db.manualEntries || []).filter((e: any) => e.id !== idEntradaDaConta(c.id));
  } else if (acao === "cancelar") {
    if (c.status === "recebida") return res.status(400).json({ error: "Volte para em aberto antes de cancelar." });
    nova = { ...c, status: "cancelada" };
  } else if (acao === "excluir") {
    if (c.status === "recebida") return res.status(400).json({ error: "Volte para em aberto antes de excluir." });
    db.contasReceber = lista.filter((x) => x.id !== c.id);
    await saveDatabase(db);
    return res.json({ ok: true, state: getFullState(db) });
  } else return res.status(400).json({ error: "Ação inválida." });
  db.contasReceber = lista.map((x) => (x.id === c.id ? nova : x));
  await saveDatabase(db);
  res.json({ conta: nova, state: getFullState(db) });
});

// ── Clonar loja modelo: copia configurações de uma unidade para outra (nada é apagado) ──
routeBoth("post", "/api/unidades/clonar", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (!["dono", "equipe", "admin"].includes(String(u?.perfil || "").toLowerCase())) return res.status(403).json({ error: "Só o Administrador Geral, a Equipe matriz ou o Administrador de Marca clonam lojas." });
  const b = req.body || {};
  const origem = String(b.origem || ""), destino = String(b.destino || "");
  const unidades = db.franchises || [];
  if (!unidades.some((f: any) => f.id === origem) || !unidades.some((f: any) => f.id === destino)) return res.status(400).json({ error: "Escolha a loja modelo e a loja que vai receber." });
  if (origem === destino) return res.status(400).json({ error: "A loja modelo e a de destino são a mesma." });
  if (!canUserAccessEntryTenant(u, origem) || !canUserAccessEntryTenant(u, destino)) return res.status(403).json({ error: "Você não tem acesso a uma das lojas." });
  const itens = new Set((Array.isArray(b.itens) ? b.itens : []).map(String));
  const substituir = b.substituir === true;
  const feito: string[] = [];
  const pulado: string[] = [];
  for (const [sec, nome] of [["dreParams", "Parâmetros do DRE"], ["vtConfigs", "Vale transporte"], ["restauranteParams", "Parâmetros do restaurante"]] as const) {
    if (!itens.has(sec)) continue;
    const mapa = ((db as any)[sec] || {}) as Record<string, any>;
    if (mapa[origem] == null) { pulado.push(`${nome} (a loja modelo não tem)`); continue; }
    if (mapa[destino] != null && !substituir) { pulado.push(`${nome} (a loja já tem; marque "substituir")`); continue; }
    (db as any)[sec] = { ...mapa, [destino]: JSON.parse(JSON.stringify(mapa[origem])) };
    feito.push(nome);
  }
  if (itens.has("contasFixas")) {
    // Contas em aberto da loja modelo dos próximos 12 meses viram contas da nova loja (novos ids).
    const hoje = new Date().toISOString().slice(0, 10);
    const limite = new Date(); limite.setMonth(limite.getMonth() + 12);
    const destinoUnidade = unidades.find((f: any) => f.id === destino);
    const jaTem = new Set((db.bills || []).filter((x: any) => x.tenantId === destino).map((x: any) => `${String(x.desc).toLowerCase()}|${String(x.vencimento).slice(0, 10)}`));
    const novas = (db.bills || []).filter((x: any) => x.tenantId === origem && x.status !== "paid" && String(x.vencimento) >= hoje && String(x.vencimento) <= limite.toISOString().slice(0, 10))
      .filter((x: any) => !jaTem.has(`${String(x.desc).toLowerCase()}|${String(x.vencimento).slice(0, 10)}`))
      .map((x: any, i: number) => { const { paidAt, pagoPor, baixaEm, baixaPor, anexos, _srvAt, ...resto } = x; void paidAt; void pagoPor; void baixaEm; void baixaPor; void anexos; void _srvAt; return { ...resto, id: `bill_${Date.now()}_${i}_${crypto.randomUUID().slice(0, 4)}`, tenantId: destino, businessId: destinoUnidade?.businessId, status: "open", createdAt: new Date().toISOString() }; });
    db.bills = [...(db.bills || []), ...novas];
    feito.push(`${novas.length} conta(s) fixa(s) dos próximos 12 meses`);
  }
  if (!feito.length) return res.status(400).json({ error: pulado.length ? `Nada copiado: ${pulado.join("; ")}.` : "Escolha o que copiar." });
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "LOJA_CLONADA", key: destino, oldValue: origem, newValue: feito.join(", "), user: u?.nome || u?.login });
  await saveDatabase(db);
  res.json({ feito, pulado, state: getFullState(db) });
});

// ── Faixas de referência do segmento (comparação no Analítico) ──
routeBoth("post", "/api/referencia-segmento", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (!["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase())) return res.status(403).json({ error: "Só o Administrador Geral e a Equipe matriz ajustam as faixas de referência." });
  const seg = String(req.body?.segmento || "");
  if (!segmentoValido(seg)) return res.status(400).json({ error: "Segmento inválido." });
  const faixas = req.body?.faixas || {};
  const limpo: Record<string, { min: number; max: number }> = {};
  for (const k of ["cmv", "cmo", "ocupacao", "impostos", "outras", "resultado"]) {
    const min = Number(faixas?.[k]?.min), max = Number(faixas?.[k]?.max);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < -100 || max > 100 || min > max) return res.status(400).json({ error: `Faixa inválida em ${k}.` });
    limpo[k] = { min: Math.round(min * 10) / 10, max: Math.round(max * 10) / 10 };
  }
  db.referenciaSegmento = { ...(db.referenciaSegmento || {}), [seg]: limpo };
  await saveDatabase(db);
  res.json({ state: getFullState(db) });
});

// ── Notificações push ────────────────────────────────────────────────────
const hojeBrasil = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
function chavesPush() {
  const ch = chavesVapid(db.pushVapid);
  if (ch.novas) { db.pushVapid = ch.novas; db.pushInscricoes = []; } // chave nova: os aparelhos antigos precisam ativar de novo
  return ch;
}
/** Manda o aviso para os aparelhos de quem quer esse tipo e passa no filtro (acesso à unidade etc.). */
async function avisarPush(tipo: TipoAviso, aviso: Aviso, filtro: (u: any) => boolean): Promise<number> {
  await Promise.all([avisarTelegram(tipo, aviso, filtro), avisarWhatsApp(tipo, aviso, filtro)]);
  try {
    const lista = db.pushInscricoes || [];
    if (!lista.length) return 0;
    const ch = chavesPush();
    const usuarios = new Map((db.users || []).map((u: any) => [u.id, u]));
    const alvos = lista.filter((i) => i.tipos.includes(tipo)).filter((i) => { const u: any = usuarios.get(i.userId); return u && u.status !== "inativo" && filtro(u); });
    const sairam: string[] = [];
    let ok = 0;
    await Promise.all(alvos.map(async (i) => { const r = await enviarPush(i, ch, aviso); if (r === "gone") sairam.push(i.id); if (r === "ok") { ok++; i.ultimoEnvio = new Date().toISOString(); } }));
    if (sairam.length) db.pushInscricoes = (db.pushInscricoes || []).filter((i) => !sairam.includes(i.id));
    return ok;
  } catch { return 0; }
}
// ── Telegram: o mesmo aviso do push chega também no Telegram de quem vinculou o chat ──
const tokenTelegram = (): string | null => process.env.TELEGRAM_BOT_TOKEN || (db.telegramBot?.cifrada ? decifrarIA(db.telegramBot.cifrada) : null) || TELEGRAM_TOKEN_PADRAO || null;
let ultimoErroEnvioTg: { quando: string; erro: string } | null = null;
async function telegramApi(token: string, metodo: string, corpo?: Record<string, unknown>): Promise<{ ok: boolean; data: any; status: number }> {
  const r = await telegramApiBruto(token, metodo, corpo);
  // Resposta recusada (ex.: botão inválido): reenvia só o texto, sem botões — a pessoa nunca fica sem resposta.
  if (!r.ok && metodo === "sendMessage" && corpo?.reply_markup) {
    ultimoErroEnvioTg = { quando: new Date().toISOString(), erro: String(r.data?.description || r.status).slice(0, 200) };
    const { reply_markup: _rm, ...semBotoes } = corpo; void _rm;
    return telegramApiBruto(token, metodo, semBotoes);
  }
  if (!r.ok && metodo === "sendMessage") ultimoErroEnvioTg = { quando: new Date().toISOString(), erro: String(r.data?.description || r.status).slice(0, 200) };
  return r;
}
async function telegramApiBruto(token: string, metodo: string, corpo?: Record<string, unknown>): Promise<{ ok: boolean; data: any; status: number }> {
  try {
    const r = await fetch(`${(process.env.TELEGRAM_BASE_URL || "https://api.telegram.org").replace(/\/$/, "")}/bot${token}/${metodo}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo || {}), signal: AbortSignal.timeout(10_000) });
    const data: any = await r.json().catch(() => ({}));
    return { ok: Boolean(data?.ok), data, status: r.status };
  } catch (e: any) { return { ok: false, data: { description: e?.name === "TimeoutError" ? "O Telegram demorou para responder." : "Não consegui falar com o Telegram." }, status: 0 }; }
}
async function avisarTelegram(tipo: TipoAviso, aviso: Aviso, filtro: (u: any) => boolean): Promise<void> {
  try {
    const chats = db.telegramChats || {};
    if (!Object.keys(chats).length) return;
    const token = tokenTelegram(); if (!token) return;
    const alvos = (db.users || []).filter((x: any) => chats[x.id] && x.status !== "inativo" && tiposPadrao(x.perfil).includes(tipo) && filtro(x));
    await Promise.all(alvos.map((x: any) => telegramApi(token, "sendMessage", { chat_id: chats[x.id].chatId, text: `🔔 ${aviso.titulo}\n${aviso.corpo}` })));
  } catch { /* o aviso por Telegram nunca atrapalha a operação */ }
}
routeBoth("get", "/api/telegram/status", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  // Bot já ligado antes desta função existir: liga a conversa sozinho, sem precisar de botão.
  if (tokenTelegram() && (db as any).telegramWebhookSegredo !== "ligado" && ["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase())) {
    try { if ((await ligarWebhookTelegram(tokenTelegram()!)).ok) await saveDatabase(db); } catch {}
  }
  res.json({ configurado: Boolean(tokenTelegram()), bot: db.telegramBot?.usuario || (tokenTelegram() === TELEGRAM_TOKEN_PADRAO ? "bot de teste (fixo no sistema)" : null), conversa: Boolean((db as any).telegramWebhookSegredo), origem: process.env.TELEGRAM_BOT_TOKEN ? "vercel" : db.telegramBot ? "sistema" : null, vinculado: Boolean(db.telegramChats?.[u?.id]), desde: db.telegramChats?.[u?.id]?.desde || null, podeConfigurar: String(u?.perfil || "").toLowerCase() === "dono" });
});
routeBoth("post", "/api/telegram/config", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (String(u?.perfil || "").toLowerCase() !== "dono") return res.status(403).json({ error: "Só o Administrador Geral liga o Telegram." });
  if (req.body?.remover) { delete db.telegramBot; db.telegramChats = {}; await saveDatabase(db); return res.json({ ok: true }); }
  const token = String(req.body?.token || "").trim();
  if (!/^\d{5,12}:[A-Za-z0-9_-]{30,50}$/.test(token)) return res.status(400).json({ error: "Esse token não parece certo. Ele tem o formato 123456789:AAxxxxxxxx (vem do @BotFather)." });
  const r = await telegramApi(token, "getMe");
  if (!r.ok) return res.status(400).json({ error: `O Telegram recusou o token${r.data?.description ? ` (${String(r.data.description).slice(0, 80)})` : ""}.` });
  db.telegramBot = { cifrada: cifrarIA(token), usuario: String(r.data?.result?.username || ""), salvaEm: new Date().toISOString() };
  const wh = await ligarWebhookTelegram(token);
  await saveDatabase(db);
  res.json({ ok: true, bot: db.telegramBot.usuario, conversa: wh.ok, ...(wh.ok ? {} : { avisoConversa: wh.erro }) });
});
/** Liga o Telegram de quem está logado: pelo número do chat ou pela última mensagem que a pessoa mandou ao bot. */
routeBoth("post", "/api/telegram/vincular", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const token = tokenTelegram();
  if (!token) return res.status(400).json({ error: "O Telegram ainda não foi ligado pelo Administrador Geral." });
  let chatId = String(req.body?.chatId || "").trim();
  let nome = "";
  // Conversa ligada (webhook): o Telegram não deixa ler mensagens. Usa um link com código: a pessoa toca em Iniciar e o bot liga sozinho.
  if (!chatId && (db as any).telegramWebhookSegredo) {
    const codigo = randomBytes(9).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
    const agora = Date.now();
    const codigos = Object.fromEntries(Object.entries((db as any).telegramCodigos || {}).filter(([, v]: any) => v.ate > agora));
    (db as any).telegramCodigos = { ...codigos, [codigo]: { userId: u.id, ate: agora + 30 * 60 * 1000 } };
    await saveDatabase(db);
    return res.json({ ok: true, link: `https://t.me/${db.telegramBot?.usuario || ""}?start=${codigo}`, aguardando: true });
  }
  if (!chatId) {
    // Com a conversa ligada (webhook), o Telegram não deixa ler mensagens por getUpdates: usa a última mensagem que o webhook recebeu.
    let r = await telegramApi(token, "getUpdates", { limit: 50, timeout: 0 });
    if (!r.ok && /webhook/i.test(String(r.data?.description || ""))) {
      const ult = ultimasMensagensTelegram.slice(-1)[0];
      if (ult) r = { ok: true, status: 200, data: { result: [{ message: ult }] } } as any;
    }
    if (!r.ok) return res.status(502).json({ error: String(r.data?.description || "Não consegui ler as mensagens do bot.").slice(0, 120) });
    const msgs = (r.data?.result || []).map((x: any) => x?.message).filter((m: any) => m?.chat?.type === "private");
    const ultima = msgs[msgs.length - 1];
    if (!ultima) return res.status(404).json({ error: "Não achei nenhuma mensagem sua. Abra o bot no Telegram, toque em Iniciar (ou mande um “oi”) e tente de novo." });
    chatId = String(ultima.chat.id); nome = [ultima.from?.first_name, ultima.from?.last_name].filter(Boolean).join(" ");
  }
  if (!/^-?\d{5,15}$/.test(chatId)) return res.status(400).json({ error: "O número do chat deve ter só dígitos." });
  const t = await telegramApi(token, "sendMessage", { chat_id: chatId, text: `✅ Telegram ligado ao sistema para ${u?.nome || u?.login || "você"}. Você vai receber aqui os avisos que escolheu (ex.: pedido para aprovar).` });
  if (!t.ok) return res.status(400).json({ error: `O Telegram não entregou a mensagem${t.data?.description ? ` (${String(t.data.description).slice(0, 80)})` : ""}. Mande um “oi” para o bot e tente de novo.` });
  db.telegramChats = { ...(db.telegramChats || {}), [u.id]: { chatId, nome: nome || u?.nome || "", desde: new Date().toISOString() } };
  await saveDatabase(db);
  res.json({ ok: true, nome });
});
/** Responde uma pergunta feita no Telegram com os mesmos dados e regras do agente do site (só o que a pessoa pode ver). */
type FiltrosTg = { lojaId?: string; marcaId?: string; categoria?: string; periodo?: string };
/** Aplica franquia, loja e categoria escolhidas no Telegram aos dados (só o que a pessoa pode ver). */
function dadosComFiltros(u: any, f: FiltrosTg, lojaDita?: any, marcaDita?: any) {
  const lojaId = lojaDita?.id || (f.lojaId && canUserAccessEntryTenant(u, f.lojaId) ? f.lojaId : "");
  const marcaId = lojaId ? "" : (marcaDita?.id || f.marcaId || "");
  const d = dadosDoAgente(u, lojaId, marcaId);
  if (f.categoria) {
    const cat = String(f.categoria).toLowerCase();
    d.contas = d.contas.filter((c: any) => String(c.cat || "").toLowerCase() === cat);
    d.lancamentos = d.lancamentos.filter((e: any) => e.type !== "despesa" || String(e.catName || "").toLowerCase() === cat);
    d.escopo = `${d.escopo} · categoria ${f.categoria}`;
  }
  return d;
}
async function responderNoTelegram(u: any, texto: string, filtros: FiltrosTg = {}): Promise<string> {
  const t = texto.trim();
  if (/^\/(start|ajuda|help)\b/i.test(t)) return AJUDA_BOT;
  if (/^\/status\b/i.test(t)) texto = "resumo de hoje: vendas, contas que vencem hoje e pedidos para aprovar";
  const pedido = pedidoDeRelatorio(t);
  if (pedido) {
    const d = dadosComFiltros(u, filtros);
    const ids = new Set(d.unidades.map((x) => x.id));
    const rede = ["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase());
    const r = montarRelatorio(pedido.id, {
      escopo: d.escopo, noEscopo: (tid) => ids.has(String(tid || "")) || (rede && !(db.franchises || []).some((f: any) => f.id === tid)),
      nomeUnidade: (tid) => (db.franchises || []).find((f: any) => f.id === tid)?.name || "Sem unidade",
      inicio: pedido.inicio, fim: pedido.fim, bills: d.contas as any, lancamentos: d.lancamentos as any, vendas: d.vendas as any, solicitacoes: d.solicitacoes as any,
      notas: ((db as any).notasFiscais || []).filter((n: any) => ids.has(String(n.tenantId))), contasReceber: d.receber as any,
    });
    return relatorioEmTexto(r);
  }
  // Lembra as últimas mensagens da pessoa (até 30 min) para "e ontem?", "e no Brooklin?".
  const mem = memoriaTelegram.get(String(u?.id)) || { em: 0, msgs: [] as MensagemChat[] };
  if (Date.now() - mem.em > 30 * 60 * 1000) mem.msgs = [];
  const conversa: MensagemChat[] = [...mem.msgs.slice(-6), { papel: "usuario", texto: texto.slice(0, 1500) }];
  // Loja ou marca citada na pergunta (nesta ou nas anteriores): responde só sobre ela.
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const dito = norm(conversa.filter((m) => m.papel === "usuario").map((m) => m.texto).reverse().join(" | "));
  const achar = (lista: any[]) => lista.filter((x) => norm(String(x.name || "")).length >= 4 && dito.includes(norm(String(x.name)).slice(0, 8))).sort((a, b) => dito.indexOf(norm(String(a.name)).slice(0, 8)) - dito.indexOf(norm(String(b.name)).slice(0, 8)))[0];
  const loja = achar((db.franchises || []).filter((f: any) => canUserAccessEntryTenant(u, f.id)));
  const marca = loja ? null : achar(db.businesses || []);
  const d = dadosComFiltros(u, filtros, loja, marca);
  const local = responderLocal(texto, d, true);
  const guardar = (resposta: string) => { memoriaTelegram.set(String(u?.id), { em: Date.now(), msgs: [...conversa, { papel: "assistente" as const, texto: resposta.slice(0, 1200) }].slice(-8) }); return resposta; };
  if (local.texto.startsWith("Contas a pagar") && local.entendeu) return guardar(local.texto);
  if (iaConfigurada() && contarUsoIA(`tg:${u?.id}`)) {
    try {
      const r = await conversarComAssistente("geral", { usuario: { nome: u?.nome, perfil: u?.perfil }, tela: "telegram", dados: resumoParaIA(d), respostaCalculadaPeloSistema: local.entendeu ? local.texto : null }, conversa);
      return guardar(r.resposta);
    } catch (err) {
      const e = mensagemErroIA(err);
      registrarErro({ origem: "servidor", rota: "telegram", status: e.status, mensagem: `IA não respondeu: ${e.mensagem}`, detalhe: e.detalhe, usuario: u?.nome || u?.login, perfil: u?.perfil, unidade: u?.unidade });
    }
  }
  return guardar(local.texto);
}
/** Chats fixos do Administrador Geral (código ou Vercel). */
const donoChatsFixos = (): string[] => [...TELEGRAM_DONO_CHAT_IDS, ...String(process.env.TELEGRAM_DONO_CHAT_ID || "").split(",")].map((x) => x.trim()).filter((x) => /^-?\d{5,15}$/.test(x));
/** Quem é a pessoa deste chat. Com administrador fixo, ninguém mais é aceito como administrador. */
function usuarioDoChat(chatId: string): any | null {
  const chats = db.telegramChats || {};
  const fixos = donoChatsFixos();
  const dono = (db.users || []).find((x: any) => String(x.perfil).toLowerCase() === "dono" && x.status !== "inativo");
  if (fixos.includes(chatId) && dono) return dono;
  const userId = Object.keys(chats).find((id) => String(chats[id].chatId) === chatId);
  const u = userId ? (db.users || []).find((x: any) => x.id === userId && x.status !== "inativo") : null;
  if (u && fixos.length && String(u.perfil).toLowerCase() === "dono" && !fixos.includes(chatId)) return null;
  return u;
}
/** Limite por chat: até 20 mensagens por minuto (ninguém trava o bot mandando em excesso). */
const ritmoTelegram = new Map<string, number[]>();
function dentroDoLimiteTg(chatId: string): boolean {
  const agora = Date.now();
  const lista = (ritmoTelegram.get(chatId) || []).filter((t) => agora - t < 60000);
  lista.push(agora); ritmoTelegram.set(chatId, lista);
  if (ritmoTelegram.size > 5000) ritmoTelegram.clear();
  return lista.length <= 20;
}
const PERIODOS_TG: Array<{ id: string; nome: string }> = [
  { id: "hoje", nome: "hoje" }, { id: "ontem", nome: "ontem" }, { id: "semana", nome: "esta semana" },
  { id: "mes", nome: "este mês" }, { id: "mes_passado", nome: "mês passado" },
];
const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** Período escolhido: fixo (hoje, semana…) ou um mês ("m:2026-10" → "outubro de 2026"). */
const nomePeriodo = (id?: string) => {
  const m = String(id || "").match(/^m:(\d{4})-(\d{2})$/);
  if (m) return `${NOMES_MES[Number(m[2]) - 1]} de ${m[1]}`;
  return PERIODOS_TG.find((p) => p.id === id)?.nome || "este mês";
};
const ultimosMeses = (n = 12) => { const d = new Date(); return Array.from({ length: n }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; }); };
/** Perguntas dos botões, já com o período escolhido. */
const PERGUNTAS_MENU: Record<string, (p: string) => string> = {
  vendas: (p) => `quanto vendemos ${p}?`,
  gastos: (p) => `quanto gastamos ${p}?`,
  resultado: (p) => `como está o resultado e o cmv ${p}?`,
  vencem: () => "quais contas vencem esta semana?",
  vencidas: () => "quais contas estão vencidas?",
  aprovar: () => "tem pedido para aprovar?",
  dre: (p) => `relatório dre ${p}`,
  pagar_mes: (p) => `relatório de contas a pagar ${p}`,
  despesas_cat: (p) => `relatório despesas por categoria ${p}`,
};
const linkBotTelegram = () => {
  const usuario = String((db as any).telegramBot?.usuario || "Kdkdbenskowoshsbdbenejkei_bot").replace(/^@/, "").trim();
  return `https://t.me/${usuario}`;
};
/** Menu compacto e personalizado: o Administrador Geral recebe os controles de aprovação; os demais só enxergam os dados permitidos pelo login associado. */
const tecladoMenu = (u: any) => {
  const admin = String(u?.perfil || "").toLowerCase() === "dono";
  const linhas: any[] = [
    [{ text: "💰 Vendas", callback_data: "vendas" }, { text: "💸 Gastos", callback_data: "gastos" }],
    [{ text: "📈 Resultado/CMV", callback_data: "resultado" }, { text: "📊 DRE", callback_data: "dre" }],
    [{ text: "📅 Vencem na semana", callback_data: "vencem" }, { text: "⚠️ Vencidas", callback_data: "vencidas" }],
    [{ text: "🧾 Contas a pagar", callback_data: "pagar_mes" }, { text: "🏷️ Gastos por categoria", callback_data: "despesas_cat" }],
  ];
  if (admin) linhas.push([{ text: "✅ Pedidos p/ aprovar", callback_data: "aprovar" }, { text: "🔐 Aprovar acessos", callback_data: "acessos" }]);
  linhas.push(
    [{ text: "🏢 Franquia", callback_data: "marcas" }, { text: "🏪 Franqueado", callback_data: "lojas" }],
    [{ text: "🏷️ Categoria", callback_data: "cats" }, { text: "📆 Período", callback_data: "per" }],
    [{ text: "🔗 Compartilhar bot", url: `https://t.me/share/url?url=${encodeURIComponent(linkBotTelegram())}&text=${encodeURIComponent("Acesse o bot do Teste de Gestão de Franquias:")}` }],
  );
  return { inline_keyboard: linhas };
};
const tecladoLojas = (u: any, marcaId?: string) => {
  const lojas = (db.franchises || []).filter((f: any) => canUserAccessEntryTenant(u, f.id) && (!marcaId || f.businessId === marcaId)).slice(0, 30);
  const linhas: any[] = [[{ text: "Todos os franqueados", callback_data: "loja:todas" }]];
  for (let i = 0; i < lojas.length; i += 2) linhas.push(lojas.slice(i, i + 2).map((f: any) => ({ text: (String(f.name || "").trim() || "Loja sem nome").slice(0, 30), callback_data: `loja:${f.id}`.slice(0, 64) })));
  return { inline_keyboard: linhas };
};
const tecladoMarcas = (u: any) => {
  const ids = new Set((db.franchises || []).filter((f: any) => canUserAccessEntryTenant(u, f.id)).map((f: any) => f.businessId));
  const marcas = (db.businesses || []).filter((b: any) => ids.has(b.id)).slice(0, 20);
  return { inline_keyboard: [[{ text: "Todas as franquias", callback_data: "marca:todas" }], ...marcas.map((b: any) => [{ text: (String(b.name || "").trim() || "Franquia sem nome").slice(0, 40), callback_data: `marca:${b.id}`.slice(0, 64) }])] };
};
/** Categorias das contas e despesas que a pessoa vê (mesma ordem no menu e na escolha). */
const categoriasTg = (u: any) => {
  const d = dadosDoAgente(u, "", "");
  const conta = new Map<string, number>();
  for (const c of d.contas as any[]) if (c.cat) conta.set(c.cat, (conta.get(c.cat) || 0) + 1);
  for (const e of d.lancamentos as any[]) if (e.type === "despesa" && e.catName) conta.set(e.catName, (conta.get(e.catName) || 0) + 1);
  return [...conta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([n]) => n);
};
const tecladoCategorias = (u: any) => {
  const cats = categoriasTg(u);
  const linhas: any[] = [[{ text: "Todas as categorias", callback_data: "cat:todas" }]];
  for (let i = 0; i < cats.length; i += 2) linhas.push(cats.slice(i, i + 2).map((c, k) => ({ text: (String(c).trim() || "Sem nome").slice(0, 30), callback_data: `cat:${i + k}` })));
  return { inline_keyboard: linhas };
};
const tecladoPeriodos = () => ({ inline_keyboard: [
  PERIODOS_TG.slice(0, 3).map((p) => ({ text: p.nome, callback_data: `per:${p.id}` })),
  PERIODOS_TG.slice(3).map((p) => ({ text: p.nome, callback_data: `per:${p.id}` })),
  [{ text: "🗓️ Escolher o mês", callback_data: "meses" }],
] });
const tecladoMeses = () => {
  const ms = ultimosMeses(12);
  const linhas: any[] = [];
  for (let i = 0; i < ms.length; i += 3) linhas.push(ms.slice(i, i + 3).map((ym) => ({ text: `${NOMES_MES[Number(ym.slice(5)) - 1].slice(0, 3)}/${ym.slice(0, 4)}`, callback_data: `per:m:${ym}` })));
  return { inline_keyboard: linhas };
};
/** Texto dos filtros que estão valendo para a pessoa. */
const textoFiltros = (f: FiltrosTg) => {
  const marca = f.marcaId ? (db.businesses || []).find((b: any) => b.id === f.marcaId)?.name : "";
  const loja = f.lojaId ? (db.franchises || []).find((x: any) => x.id === f.lojaId)?.name : "";
  const ativos = [marca && `Franquia ${marca}`, loja && `Unidade ${loja}`, f.categoria, !marca && !loja && "Todas as unidades disponíveis", nomePeriodo(f.periodo)];
  return `Filtros: ${ativos.filter(Boolean).join(" · ")}`;
};
const memoriaTelegram = new Map<string, { em: number; msgs: MensagemChat[] }>();
const ultimasMensagensTelegram: any[] = [];
/** Webhook do Telegram: cada mensagem recebida vira uma pergunta ao assistente. Só quem ligou o Telegram no sistema é atendido. */
routeBoth("post", "/api/telegram/webhook", async (req: Request, res: ExpressResponse) => {
  // Na Vercel o servidor para assim que responde: por isso a resposta ao Telegram só sai DEPOIS de enviar a mensagem.
  try {
    await refreshDatabaseFromBlob(false);
    const token = tokenTelegram(); if (!token) return;
    const recebido = req.header("x-telegram-bot-api-secret-token");
    const antigo = (db as any).telegramWebhookSegredo;
    if (recebido !== segredoWebhookTelegram(token) && !(antigo && antigo !== "ligado" && recebido === antigo)) return;
    // Botão do menu apertado.
    const cb = req.body?.callback_query;
    if (cb?.message?.chat?.id) {
      const cChat = String(cb.message.chat.id);
      await telegramApi(token, "answerCallbackQuery", { callback_query_id: cb.id });
      const chatsCb = db.telegramChats || {};
      if (!dentroDoLimiteTg(cChat)) return;
      const uCb = usuarioDoChat(cChat);
      if (!uCb) return;
      const uidCb = uCb.id as string;
      if (!chatsCb[uidCb]) db.telegramChats = { ...chatsCb, [uidCb]: { chatId: cChat, nome: uCb.nome || "", desde: new Date().toISOString() } };
      const dado = String(cb.data || "");
      if (dado.startsWith("rm:")) {
        if (String(uCb.perfil).toLowerCase() !== "dono") return;
        const alvo = dado.slice(3);
        const pessoa = (db.users || []).find((x: any) => x.id === alvo);
        if (!pessoa || String(pessoa.perfil).toLowerCase() === "dono") return;
        const atuais = { ...(db.telegramChats || {}) }; const chatAlvo = atuais[alvo]?.chatId; delete atuais[alvo]; db.telegramChats = atuais;
        await saveDatabase(db);
        await telegramApi(token, "sendMessage", { chat_id: cChat, text: `🚫 ${pessoa.nome || pessoa.login} foi desligado do bot.` });
        if (chatAlvo) await telegramApi(token, "sendMessage", { chat_id: chatAlvo, text: "Seu acesso ao bot foi encerrado pelo administrador." });
        return;
      }
      if (/^(lib|rec):/.test(dado)) {
        if (String(uCb.perfil).toLowerCase() !== "dono") return;
        const [acao, alvoChat, alvoUser] = dado.split(":");
        const pedidos = { ...((db as any).telegramPedidos || {}) }; const nomeP = pedidos[alvoChat]?.nome || "A pessoa"; delete pedidos[alvoChat]; (db as any).telegramPedidos = pedidos;
        if (acao === "lib") {
          const pessoa = (db.users || []).find((x: any) => x.id === alvoUser && x.status !== "inativo");
          if (!pessoa) return;
          db.telegramChats = { ...(db.telegramChats || {}), [pessoa.id]: { chatId: alvoChat, nome: nomeP, desde: new Date().toISOString() } };
          await saveDatabase(db);
          await telegramApi(token, "sendMessage", { chat_id: alvoChat, text: `✅ Acesso liberado como ${pessoa.nome || pessoa.login}. O que você quer ver?`, reply_markup: tecladoMenu(pessoa) });
          await telegramApi(token, "sendMessage", { chat_id: cChat, text: `✅ ${nomeP} liberado como ${pessoa.nome || pessoa.login}.` });
        } else {
          await saveDatabase(db);
          await telegramApi(token, "sendMessage", { chat_id: cChat, text: `Pedido de ${nomeP} recusado.` });
        }
        return;
      }
      const filtros: FiltrosTg = { ...((chatsCb[uidCb!] as any) || {}) };
      const salvarFiltro = async (mud: Partial<FiltrosTg>) => {
        const atual = { ...((db.telegramChats || {})[uidCb!] as any) };
        for (const [kk, v] of Object.entries(mud)) { if (v === undefined) delete atual[kk]; else atual[kk] = v; }
        db.telegramChats = { ...(db.telegramChats || {}), [uidCb!]: atual };
        await saveDatabase(db);
        await telegramApi(token, "sendMessage", { chat_id: cChat, text: `✅ ${textoFiltros(atual)}\nO que você quer ver?`, reply_markup: tecladoMenu(uCb) });
      };
      if (dado === "acessos") {
        if (String(uCb.perfil).toLowerCase() !== "dono") return;
        const pendentes = Object.entries((db as any).telegramPedidos || {}) as Array<[string, any]>;
        if (!pendentes.length) {
          await telegramApi(token, "sendMessage", { chat_id: cChat, text: "✅ Não há solicitações de acesso pendentes. Quando alguém abrir o bot pela primeira vez, o pedido aparecerá aqui automaticamente." });
        } else {
          const disponiveis = (db.users || []).filter((x: any) => x.status !== "inativo" && !(db.telegramChats || {})[x.id] && String(x.perfil).toLowerCase() !== "dono").slice(0, 20);
          for (const [chatPendente, pedido] of pendentes.slice(0, 10)) {
            const botoes = disponiveis.map((x: any) => [{ text: `Liberar como ${String(x.nome || x.login).slice(0, 30)}`, callback_data: `lib:${chatPendente}:${x.id}`.slice(0, 64) }]);
            botoes.push([{ text: "❌ Recusar", callback_data: `rec:${chatPendente}`.slice(0, 64) }]);
            await telegramApi(token, "sendMessage", { chat_id: cChat, text: `🔐 ${pedido?.nome || "Uma pessoa"} quer usar o bot. Selecione quem ela é no sistema; depois disso, ela verá somente as lojas autorizadas para esse login.`, reply_markup: { inline_keyboard: botoes } });
          }
        }
        return;
      }
      if (dado === "marcas") { await telegramApi(token, "sendMessage", { chat_id: cChat, text: "Escolha a franquia:", reply_markup: tecladoMarcas(uCb) }); return; }
      if (dado === "lojas") { await telegramApi(token, "sendMessage", { chat_id: cChat, text: "Escolha o franqueado:", reply_markup: tecladoLojas(uCb, filtros.marcaId) }); return; }
      if (dado === "cats") { await telegramApi(token, "sendMessage", { chat_id: cChat, text: "Escolha a categoria das contas/despesas:", reply_markup: tecladoCategorias(uCb) }); return; }
      if (dado === "meses") { await telegramApi(token, "sendMessage", { chat_id: cChat, text: "Escolha o mês:", reply_markup: tecladoMeses() }); return; }
      if (dado === "per") { await telegramApi(token, "sendMessage", { chat_id: cChat, text: "Escolha o período:", reply_markup: tecladoPeriodos() }); return; }
      if (dado.startsWith("marca:")) {
        const id = dado.slice(6);
        if (id !== "todas" && !(db.franchises || []).some((f: any) => f.businessId === id && canUserAccessEntryTenant(uCb, f.id))) return;
        await salvarFiltro({ marcaId: id === "todas" ? undefined : id, lojaId: undefined });
        return;
      }
      if (dado.startsWith("loja:")) {
        const id = dado.slice(5);
        if (id !== "todas" && !canUserAccessEntryTenant(uCb, id)) return;
        await salvarFiltro({ lojaId: id === "todas" ? undefined : id });
        return;
      }
      if (dado.startsWith("cat:")) {
        const v = dado.slice(4);
        const nome = v === "todas" ? undefined : categoriasTg(uCb)[Number(v)];
        if (v !== "todas" && !nome) return;
        await salvarFiltro({ categoria: nome });
        return;
      }
      if (dado.startsWith("per:")) {
        const id = dado.slice(4);
        if (!PERIODOS_TG.some((p) => p.id === id) && !(/^m:\d{4}-\d{2}$/.test(id) && ultimosMeses(12).includes(id.slice(2)))) return;
        await salvarFiltro({ periodo: id });
        return;
      }
      const montar = PERGUNTAS_MENU[dado];
      if (!montar) return;
      await telegramApi(token, "sendChatAction", { chat_id: cChat, action: "typing" });
      const resp = await responderNoTelegram(uCb, montar(nomePeriodo(filtros.periodo)), filtros);
      await telegramApi(token, "sendMessage", { chat_id: cChat, text: `${resp}\n\n${textoFiltros(filtros)}`.slice(0, 4000), reply_markup: tecladoMenu(uCb) });
      return;
    }
    const msg = req.body?.message || req.body?.edited_message;
    const chatId = String(msg?.chat?.id || ""); const texto = String(msg?.text || "").trim();
    if (!chatId || !texto) return;
    if (msg?.chat?.type === "private") { ultimasMensagensTelegram.push(msg); if (ultimasMensagensTelegram.length > 50) ultimasMensagensTelegram.shift(); }
    const inicio = texto.match(/^\/start\s+([A-Za-z0-9]{6,20})$/);
    const pedidoLig = inicio ? (db as any).telegramCodigos?.[inicio[1]] : null;
    if (pedidoLig && pedidoLig.ate > Date.now()) {
      const dono = (db.users || []).find((x: any) => x.id === pedidoLig.userId && x.status !== "inativo");
      if (dono) {
        const nomeTg = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ");
        db.telegramChats = { ...(db.telegramChats || {}), [dono.id]: { chatId, nome: nomeTg || dono.nome || "", desde: new Date().toISOString() } };
        const { [inicio![1]]: _usado, ...resto } = (db as any).telegramCodigos; void _usado; (db as any).telegramCodigos = resto;
        await saveDatabase(db);
        await telegramApi(token, "sendMessage", { chat_id: chatId, text: `✅ Telegram ligado ao sistema para ${dono.nome || dono.login}. Agora você recebe os avisos aqui e pode me perguntar sobre o negócio. Mande /ajuda para ver exemplos.` });
        return;
      }
    }
    if (!dentroDoLimiteTg(chatId)) { if ((ritmoTelegram.get(chatId) || []).length === 21) await telegramApi(token, "sendMessage", { chat_id: chatId, text: "Muitas mensagens seguidas. Aguarde 1 minuto." }); return; }
    if (/^\/meucodigo\b/i.test(texto)) { await telegramApi(token, "sendMessage", { chat_id: chatId, text: `Código deste Telegram: ${chatId}` }); return; }
    let chats = db.telegramChats || {};
    const u = usuarioDoChat(chatId);
    // Administrador fixo falando de um servidor que ainda não tinha a ligação: liga de novo, sem ninguém apertar nada.
    if (u && !chats[u.id]) { db.telegramChats = { ...chats, [u.id]: { chatId, nome: u.nome || "", desde: new Date().toISOString() } }; chats = db.telegramChats; await saveDatabase(db).catch(() => undefined); }
    const userId = u?.id as string | undefined;
    if (!u) {
      const nomeTg = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || "Alguém";
      const dono = (db.users || []).find((x: any) => String(x.perfil).toLowerCase() === "dono" && x.status !== "inativo");
      const donoLigado = donoChatsFixos().length > 0 || (dono && Object.keys(chats).some((id) => (db.users || []).some((x: any) => x.id === id && String(x.perfil).toLowerCase() === "dono")));
      // Ninguém ligado como dono ainda: quem falar primeiro vira o Administrador Geral, sem apertar nada.
      if (dono && !donoLigado) {
        db.telegramChats = { ...chats, [dono.id]: { chatId, nome: nomeTg, desde: new Date().toISOString() } };
        await saveDatabase(db);
        await telegramApi(token, "sendMessage", { chat_id: chatId, text: `✅ Olá, ${nomeTg}! Você foi ligado como ${dono.nome || "Administrador Geral"}. Já pode perguntar ou usar os botões. Se outras pessoas falarem com o bot, eu te peço para liberar aqui mesmo.\n\n🔒 Código deste Telegram: ${chatId} — mande ao suporte para fixar você como administrador.`, reply_markup: tecladoMenu(dono) });
        return;
      }
      // Outra pessoa: pede acesso ao dono, que libera com 1 toque escolhendo quem ela é no sistema.
      const pedidos = (db as any).telegramPedidos || {};
      const jaPediu = pedidos[chatId] && Date.now() - Date.parse(pedidos[chatId].em) < 6 * 60 * 60 * 1000;
      if (!jaPediu) {
        (db as any).telegramPedidos = { ...pedidos, [chatId]: { nome: nomeTg, em: new Date().toISOString() } };
        await saveDatabase(db);
        const chatDono = donoChatsFixos()[0] || (dono ? chats[dono.id]?.chatId : null);
        if (chatDono) {
          const pessoas = (db.users || []).filter((x: any) => x.status !== "inativo" && !chats[x.id] && String(x.perfil).toLowerCase() !== "dono").slice(0, 20);
          const botoes = pessoas.map((x: any) => [{ text: `Liberar como ${String(x.nome || x.login).slice(0, 30)}`, callback_data: `lib:${chatId}:${x.id}`.slice(0, 64) }]);
          botoes.push([{ text: "❌ Recusar", callback_data: `rec:${chatId}`.slice(0, 64) }]);
          await telegramApi(token, "sendMessage", { chat_id: chatDono, text: `🔐 ${nomeTg} quer usar o bot. Quem é essa pessoa no sistema? (ela só vai ver o que esse login vê)`, reply_markup: { inline_keyboard: botoes } });
        }
      }
      await telegramApi(token, "sendMessage", { chat_id: chatId, text: "Olá! Pedi ao administrador para liberar o seu acesso. Assim que ele liberar, eu te aviso aqui." });
      return;
    }
    if (/^\/sair\b/i.test(texto)) {
      if (String(u.perfil).toLowerCase() === "dono" && donoChatsFixos().includes(chatId)) { await telegramApi(token, "sendMessage", { chat_id: chatId, text: "Este é o Telegram fixo do Administrador Geral; não dá para sair por aqui." }); return; }
      const atuais = { ...(db.telegramChats || {}) }; delete atuais[u.id]; db.telegramChats = atuais; await saveDatabase(db);
      await telegramApi(token, "sendMessage", { chat_id: chatId, text: "Você saiu do bot. Para voltar, mande uma mensagem e o administrador libera de novo." });
      return;
    }
    if (/^\/acessos\b/i.test(texto)) {
      if (String(u.perfil).toLowerCase() !== "dono") { await telegramApi(token, "sendMessage", { chat_id: chatId, text: "Só o Administrador Geral vê os acessos." }); return; }
      const ligados = Object.entries(db.telegramChats || {}).map(([id, c]: any) => ({ p: (db.users || []).find((x: any) => x.id === id), c })).filter((x) => x.p);
      const linhas = ligados.map((x) => `• ${x.p.nome || x.p.login} (${x.p.perfil}) — desde ${new Date(x.c.desde).toLocaleDateString("pt-BR")}`).join("\n") || "Ninguém ligado.";
      const botoes = ligados.filter((x) => String(x.p.perfil).toLowerCase() !== "dono").map((x) => [{ text: `🚫 Remover ${String(x.p.nome || x.p.login).slice(0, 30)}`, callback_data: `rm:${x.p.id}`.slice(0, 64) }]);
      await telegramApi(token, "sendMessage", { chat_id: chatId, text: `Quem usa o bot:\n${linhas}`, ...(botoes.length ? { reply_markup: { inline_keyboard: botoes } } : {}) });
      return;
    }
    // Oi / menu / start: mostra as opções prontas em botões.
    if (/^(\/start|\/menu|menu|oi+|ol[aá]|bom dia|boa tarde|boa noite)\b/i.test(texto) && texto.length <= 20) {
      await telegramApi(token, "sendMessage", { chat_id: chatId, text: `Olá, ${u.nome || u.login}! O que você quer ver?\n${textoFiltros((chats[userId!] as any) || {})}\nToque num botão ou escreva sua pergunta.`, reply_markup: tecladoMenu(u) });
      return;
    }
    await telegramApi(token, "sendChatAction", { chat_id: chatId, action: "typing" });
    const resposta = await responderNoTelegram(u, texto, ((chats[userId!] as any) || {}) as FiltrosTg);
    await telegramApi(token, "sendMessage", { chat_id: chatId, text: resposta.slice(0, 4000), reply_markup: tecladoMenu(u) });
  } catch (e: any) {
    console.error("Telegram webhook", e);
    ultimoErroEnvioTg = { quando: new Date().toISOString(), erro: `erro interno: ${String(e?.message || e).slice(0, 180)}` };
    // Nunca deixa a pessoa sem resposta.
    try {
      const tk = tokenTelegram(); const cid = req.body?.message?.chat?.id || req.body?.callback_query?.message?.chat?.id;
      if (tk && cid) await telegramApiBruto(tk, "sendMessage", { chat_id: cid, text: "Não consegui buscar agora. Tente de novo em instantes ou mande Oi para ver o menu." });
    } catch {}
  }
  finally { if (!res.headersSent) res.json({ ok: true }); }
});
/** Liga a recepção de mensagens (webhook) no Telegram apontando para este site. Chamado ao salvar o token e pelo botão. */
/** Segredo do webhook calculado a partir do token do bot: não precisa ser guardado, então não tem como se perder. */
const segredoWebhookTelegram = (token: string) => createHash("sha256").update("gestao-franquias-telegram-webhook:v1\0").update(token).digest("hex");
async function ligarWebhookTelegram(token: string): Promise<{ ok: boolean; erro?: string }> {
  const base = (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "");
  if (!base) return { ok: false, erro: "Sem endereço público do site (APP_URL)." };
  const r = await telegramApi(token, "setWebhook", { url: `${base}/api/telegram/webhook`, secret_token: segredoWebhookTelegram(token), allowed_updates: ["message", "callback_query"], drop_pending_updates: false });
  if (r.ok) (db as any).telegramWebhookSegredo = "ligado";
  return r.ok ? { ok: true } : { ok: false, erro: String(r.data?.description || "O Telegram recusou.").slice(0, 120) };
}
routeBoth("post", "/api/telegram/ligar-conversa", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (String(u?.perfil || "").toLowerCase() !== "dono") return res.status(403).json({ error: "Só o Administrador Geral." });
  const token = tokenTelegram(); if (!token) return res.status(400).json({ error: "Ligue o Telegram primeiro (token do bot)." });
  const r = await ligarWebhookTelegram(token);
  if (!r.ok) return res.status(400).json({ error: r.erro });
  await saveDatabase(db);
  res.json({ ok: true });
});
/** Diagnóstico do Telegram: o que está funcionando e o que não está, com o motivo dado pelo próprio Telegram. */
routeBoth("get", "/api/telegram/diagnostico", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  const token = tokenTelegram();
  const itens: Array<{ ok: boolean; titulo: string; detalhe: string }> = [];
  itens.push({ ok: HAS_DURABLE_BLOB && durableReady, titulo: "Armazenamento permanente", detalhe: HAS_DURABLE_BLOB && durableReady ? `Ligado (${STORAGE_PROVIDER}).` : "Desligado ou bloqueado (limite do plano?). Sem ele, cada servidor da Vercel enxerga dados diferentes: a sessão expira e o token some. Veja Backup → Armazenamento." });
  itens.push({ ok: Boolean(process.env.FRANQUIAS_SESSION_SECRET), titulo: "Chave fixa de login na Vercel", detalhe: process.env.FRANQUIAS_SESSION_SECRET ? "Configurada." : "Falta FRANQUIAS_SESSION_SECRET na Vercel: sem ela, o login depende do armazenamento e pode expirar." });
  itens.push({ ok: Boolean(token), titulo: "Token do bot", detalhe: token ? (process.env.TELEGRAM_BOT_TOKEN ? "Na Vercel (TELEGRAM_BOT_TOKEN)." : "Salvo no sistema.") : "Não encontrado neste servidor. Cole o token de novo ou coloque TELEGRAM_BOT_TOKEN na Vercel." });
  if (token) {
    const me = await telegramApi(token, "getMe");
    itens.push({ ok: me.ok, titulo: "Telegram aceita o token", detalhe: me.ok ? `Bot @${me.data?.result?.username}.` : String(me.data?.description || "Recusado.").slice(0, 160) });
    const wh = await telegramApi(token, "getWebhookInfo");
    const info = wh.data?.result || {};
    const esperado = `${(process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, "")}/api/telegram/webhook`;
    itens.push({ ok: Boolean(info.url), titulo: "Conversa pelo chat (webhook)", detalhe: info.url ? `Ligada em ${info.url}${info.url !== esperado && esperado.startsWith("http") ? ` (esperado ${esperado})` : ""}. Mensagens esperando: ${info.pending_update_count || 0}.` : "Desligada. Clique em \"Ligar a conversa pelo chat\"." });
    if (info.last_error_message) itens.push({ ok: false, titulo: "Último erro do Telegram ao entregar mensagem", detalhe: `${info.last_error_message}${info.last_error_date ? ` (${new Date(info.last_error_date * 1000).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })})` : ""}` });
  }
  itens.push({ ok: Boolean(db.telegramChats?.[u?.id]), titulo: "Seu Telegram ligado", detalhe: db.telegramChats?.[u?.id] ? `Chat ${db.telegramChats[u.id].chatId}.` : "Ainda não. Clique em \"Ligar o meu Telegram\" e toque em Iniciar." });
  if (ultimoErroEnvioTg) itens.push({ ok: false, titulo: "Último erro ao responder no Telegram", detalhe: `${ultimoErroEnvioTg.erro} (${new Date(ultimoErroEnvioTg.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })})` });
  itens.push({ ok: iaConfigurada(), titulo: "IA ligada", detalhe: iaConfigurada() ? "Sim." : "Sem chave de IA neste servidor: o bot responde só o básico." });
  res.json({ itens });
});
routeBoth("post", "/api/telegram/testar", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  const token = tokenTelegram(); const chat = db.telegramChats?.[u?.id];
  if (!token || !chat) return res.status(400).json({ error: "Ligue o seu Telegram primeiro." });
  const r = await telegramApi(token, "sendMessage", { chat_id: chat.chatId, text: "🔔 Pedido para aprovar (teste)\nÉ assim que o aviso vai chegar aqui no Telegram." });
  if (!r.ok) return res.status(400).json({ error: String(r.data?.description || "Não entregou.").slice(0, 120) });
  res.json({ ok: true });
});
routeBoth("post", "/api/telegram/desvincular", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (db.telegramChats?.[u?.id]) { const { [u.id]: _x, ...resto } = db.telegramChats; void _x; db.telegramChats = resto; await saveDatabase(db); }
  res.json({ ok: true });
});
// ── WhatsApp (API oficial da Meta): o mesmo aviso do push vai para o WhatsApp de quem cadastrou o telefone ──
const tokenWhatsApp = (): string | null => process.env.WHATSAPP_TOKEN || (db.whatsappCfg?.cifrada ? decifrarIA(db.whatsappCfg.cifrada) : null);
const cfgWhatsApp = () => {
  const phoneId = process.env.WHATSAPP_PHONE_ID || db.whatsappCfg?.phoneId || "";
  const token = tokenWhatsApp();
  return token && phoneId ? { token, phoneId, modelo: process.env.WHATSAPP_TEMPLATE || db.whatsappCfg?.modelo || "aviso_sistema", idioma: process.env.WHATSAPP_LANG || db.whatsappCfg?.idioma || "pt_BR" } : null;
};
/** Telefone com DDI só com dígitos (Brasil: 55 + DDD + número). */
export function normalizarFone(t: string): string | null {
  let d = String(t || "").replace(/\D/g, "").replace(/^00/, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return /^\d{12,15}$/.test(d) ? d : null;
}
const limpaParam = (t: string) => String(t || "").replace(/[\n\r\t]+/g, " · ").replace(/ {2,}/g, " ").trim().slice(0, 300);
async function whatsappApi(cfg: { token: string; phoneId: string }, caminho: string, corpo?: Record<string, unknown>): Promise<{ ok: boolean; data: any }> {
  try {
    const base = (process.env.WHATSAPP_BASE_URL || "https://graph.facebook.com/v21.0").replace(/\/$/, "");
    const r = await fetch(`${base}/${caminho}`, { method: corpo ? "POST" : "GET", headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(10_000) });
    const data: any = await r.json().catch(() => ({}));
    return { ok: r.ok && !data?.error, data };
  } catch (e: any) { return { ok: false, data: { error: { message: e?.name === "TimeoutError" ? "O WhatsApp demorou para responder." : "Não consegui falar com o WhatsApp." } } }; }
}
/** Mensagem por modelo aprovado: {{1}} = título, {{2}} = texto. */
async function enviarWhatsApp(cfg: NonNullable<ReturnType<typeof cfgWhatsApp>>, fone: string, titulo: string, corpo: string, teste = false) {
  void teste;
  const payload = { name: cfg.modelo, language: { code: cfg.idioma }, components: [{ type: "body", parameters: [{ type: "text", text: limpaParam(titulo) || "Aviso" }, { type: "text", text: limpaParam(corpo) || "-" }] }] };
  return whatsappApi(cfg, `${cfg.phoneId}/messages`, { messaging_product: "whatsapp", to: fone, type: "template", template: payload });
}
async function avisarWhatsApp(tipo: TipoAviso, aviso: Aviso, filtro: (u: any) => boolean): Promise<void> {
  try {
    const fones = db.whatsappFones || {};
    if (!Object.keys(fones).length) return;
    const cfg = cfgWhatsApp(); if (!cfg) return;
    const alvos = (db.users || []).filter((x: any) => fones[x.id] && x.status !== "inativo" && tiposPadrao(x.perfil).includes(tipo) && filtro(x));
    await Promise.all(alvos.map((x: any) => enviarWhatsApp(cfg, fones[x.id].fone, aviso.titulo, aviso.corpo)));
  } catch { /* o aviso por WhatsApp nunca atrapalha a operação */ }
}
routeBoth("get", "/api/whatsapp/status", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  const fone = db.whatsappFones?.[u?.id]?.fone;
  res.json({ configurado: Boolean(cfgWhatsApp()), numero: db.whatsappCfg?.numero || null, modelo: cfgWhatsApp()?.modelo || null, origem: process.env.WHATSAPP_TOKEN ? "vercel" : db.whatsappCfg ? "sistema" : null, vinculado: Boolean(fone), foneFinal: fone ? fone.slice(-4) : null, podeConfigurar: String(u?.perfil || "").toLowerCase() === "dono" });
});
routeBoth("post", "/api/whatsapp/config", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (String(u?.perfil || "").toLowerCase() !== "dono") return res.status(403).json({ error: "Só o Administrador Geral liga o WhatsApp." });
  if (req.body?.remover) { delete db.whatsappCfg; db.whatsappFones = {}; await saveDatabase(db); return res.json({ ok: true }); }
  const token = String(req.body?.token || "").trim();
  const phoneId = String(req.body?.phoneId || "").trim();
  const modelo = String(req.body?.modelo || "aviso_sistema").trim();
  const idioma = String(req.body?.idioma || "pt_BR").trim();
  if (token.length < 30 || /\s/.test(token)) return res.status(400).json({ error: "O token parece incompleto. Copie o token permanente inteiro do painel da Meta." });
  if (!/^\d{8,20}$/.test(phoneId)) return res.status(400).json({ error: "O ID do número deve ter só dígitos (não é o telefone: é o “Phone number ID” do painel da Meta)." });
  if (!/^[a-z0-9_]{1,512}$/.test(modelo) || !/^[a-z]{2}(_[A-Z]{2})?$/.test(idioma)) return res.status(400).json({ error: "Nome do modelo (minúsculas, números e _) ou idioma inválido." });
  const r = await whatsappApi({ token, phoneId }, `${phoneId}?fields=display_phone_number,verified_name`);
  if (!r.ok) return res.status(400).json({ error: `A Meta recusou: ${String(r.data?.error?.message || "token ou ID inválido").slice(0, 120)}` });
  db.whatsappCfg = { cifrada: cifrarIA(token), phoneId, numero: String(r.data?.display_phone_number || ""), modelo, idioma, salvaEm: new Date().toISOString() };
  await saveDatabase(db);
  res.json({ ok: true, numero: db.whatsappCfg.numero });
});
/** Cadastra o WhatsApp de quem está logado: manda uma mensagem de teste e só guarda se a Meta aceitar. */
routeBoth("post", "/api/whatsapp/vincular", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const cfg = cfgWhatsApp();
  if (!cfg) return res.status(400).json({ error: "O WhatsApp ainda não foi ligado pelo Administrador Geral." });
  const fone = normalizarFone(String(req.body?.telefone || ""));
  if (!fone) return res.status(400).json({ error: "Telefone inválido. Digite com DDD, por exemplo (11) 91234-5678." });
  if (!limiteRedefinicao(`wa:${u?.id}`, 5)) return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
  const r = await enviarWhatsApp(cfg, fone, "Teste", `WhatsApp ligado ao sistema para ${u?.nome || u?.login || "você"}.`, true);
  if (!r.ok) return res.status(400).json({ error: `A Meta não entregou: ${String(r.data?.error?.message || "erro").slice(0, 140)}` });
  db.whatsappFones = { ...(db.whatsappFones || {}), [u.id]: { fone, desde: new Date().toISOString() } };
  await saveDatabase(db);
  res.json({ ok: true, foneFinal: fone.slice(-4) });
});
routeBoth("post", "/api/whatsapp/testar", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  const cfg = cfgWhatsApp(); const f = db.whatsappFones?.[u?.id];
  if (!cfg || !f) return res.status(400).json({ error: "Cadastre o seu WhatsApp primeiro." });
  if (!limiteRedefinicao(`wa:${u?.id}`, 5)) return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
  const r = await enviarWhatsApp(cfg, f.fone, "Pedido para aprovar (teste)", "É assim que o aviso chega aqui no WhatsApp.");
  if (!r.ok) return res.status(400).json({ error: String(r.data?.error?.message || "Não entregou.").slice(0, 140) });
  res.json({ ok: true });
});
routeBoth("post", "/api/whatsapp/desvincular", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  if (db.whatsappFones?.[u?.id]) { const { [u.id]: _x, ...resto } = db.whatsappFones; void _x; db.whatsappFones = resto; await saveDatabase(db); }
  res.json({ ok: true });
});
const endpointValido = (e: unknown) => { try { const u = new URL(String(e)); return u.protocol === "https:" && String(e).length < 1000; } catch { return false; } };

routeBoth("get", "/api/push/chave", requireSession, async (_req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const antes = db.pushVapid?.publica;
  const ch = chavesPush();
  if (db.pushVapid?.publica !== antes) await saveDatabase(db);
  res.json({ publica: ch.publica, tipos: TIPOS_AVISO });
});
routeBoth("get", "/api/push/minhas", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  res.json({ inscricoes: (db.pushInscricoes || []).filter((i) => i.userId === u?.id).map(({ keys, ...resto }) => { void keys; return resto; }), padrao: tiposPadrao(u?.perfil) });
});
routeBoth("post", "/api/push/inscrever", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const sub = req.body?.subscription || {};
  if (!endpointValido(sub.endpoint) || typeof sub.keys?.p256dh !== "string" || typeof sub.keys?.auth !== "string") return res.status(400).json({ error: "Inscrição inválida." });
  const permitidos = tiposPadrao(u?.perfil);
  const tipos = (Array.isArray(req.body?.tipos) ? req.body.tipos : permitidos).map(String).filter((t: string) => permitidos.includes(t as TipoAviso));
  const lista = (db.pushInscricoes || []).filter((i) => i.endpoint !== sub.endpoint);
  if (lista.filter((i) => i.userId === u.id).length >= 10) return res.status(400).json({ error: "Limite de 10 aparelhos por pessoa. Desative algum antes." });
  const nova: InscricaoPush = { id: `push_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`, userId: u.id, perfil: String(u.perfil || ""), endpoint: String(sub.endpoint), keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) }, tipos, aparelho: String(req.body?.aparelho || "").slice(0, 80), criadoEm: new Date().toISOString() };
  db.pushInscricoes = [...lista, nova];
  await saveDatabase(db);
  res.json({ ok: true, tipos });
});
routeBoth("post", "/api/push/preferencias", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const permitidos = tiposPadrao(u?.perfil);
  const tipos = (Array.isArray(req.body?.tipos) ? req.body.tipos : []).map(String).filter((t: string) => permitidos.includes(t as TipoAviso));
  let achou = false;
  db.pushInscricoes = (db.pushInscricoes || []).map((i) => (i.userId === u.id && i.endpoint === String(req.body?.endpoint || "") ? ((achou = true), { ...i, tipos }) : i));
  if (!achou) return res.status(404).json({ error: "Este aparelho não está ativado." });
  await saveDatabase(db);
  res.json({ ok: true, tipos });
});
routeBoth("post", "/api/push/sair", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  db.pushInscricoes = (db.pushInscricoes || []).filter((i) => !(i.userId === u.id && i.endpoint === String(req.body?.endpoint || "")));
  await saveDatabase(db);
  res.json({ ok: true });
});
routeBoth("post", "/api/push/teste", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const minhas = (db.pushInscricoes || []).filter((i) => i.userId === u.id);
  if (!minhas.length) return res.status(400).json({ error: "Ative as notificações neste aparelho primeiro." });
  const ch = chavesPush();
  const r = await Promise.all(minhas.map((i) => enviarPush(i, ch, { titulo: "Teste de Gestão de Franquias", corpo: `Teste de notificação para ${u?.nome || u?.login}. Está funcionando!`, tela: "notificacoes", tag: "teste" })));
  const sairam = minhas.filter((_, k) => r[k] === "gone").map((i) => i.id);
  if (sairam.length) { db.pushInscricoes = (db.pushInscricoes || []).filter((i) => !sairam.includes(i.id)); await saveDatabase(db); }
  res.json({ enviados: r.filter((x) => x === "ok").length, falharam: r.filter((x) => x !== "ok").length });
});
/** Rotina diária (Vercel Cron às 8h): resumo de contas do dia para cada aparelho. Roda uma vez por dia. */
// Backup diário garantido (tarefa agendada da Vercel), mesmo nos dias em que ninguém lança nada.
routeBoth("get", "/api/cron/backup-diario", async (req: Request, res: ExpressResponse) => {
  const segredo = process.env.CRON_SECRET;
  const ok = segredo ? req.headers.authorization === `Bearer ${segredo}` : /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
  if (!ok) return res.status(401).json({ error: "Não autorizado." });
  await refreshDatabaseFromBlob();
  // Nuvem fora: os dados em memória podem ser a cópia de fábrica; um backup deles não serve e é pulado.
  if (HAS_DURABLE_BLOB && !durableReady) {
    await alertarAdministrador("backup-nuvem", "Backup diário não foi feito", "A nuvem de dados não respondeu na hora do backup. Os dados continuam lá; o backup tenta de novo amanhã (ou faça um em Configurações → Backup).", 6 * 60 * 60 * 1000);
    return res.status(503).json({ ok: false, erro: "Nuvem de dados fora do ar: backup pulado." });
  }
  const hoje = new Date().toISOString().slice(0, 10);
  try {
    const gravou = await gravarCopiaSeguranca(`dia_${hoje}`, JSON.stringify(db));
    res.json({ ok: true, copia: `dia_${hoje}`, gravou, armazenamento: STORAGE_PROVIDER });
  } catch (error: any) {
    await alertarAdministrador("backup-erro", "Backup diário falhou", String(error?.message || error).slice(0, 200), 6 * 60 * 60 * 1000);
    res.status(503).json({ ok: false, erro: String(error?.message || error).slice(0, 200) });
  }
});

// ── Monitoramento: avisos de segurança e de saúde no Telegram do Administrador Geral ──
const ultimoAlerta = new Map<string, number>();
let backupConferidoEm = "";
const eventosMonitor: Array<{ quando: string; chave: string; titulo: string; corpo: string }> = [];
/** Avisa o Administrador Geral (chats vinculados + chat fixo). O mesmo aviso não se repete dentro do intervalo. */
async function alertarAdministrador(chave: string, titulo: string, corpo: string, intervaloMs = 15 * 60 * 1000): Promise<boolean> {
  eventosMonitor.unshift({ quando: new Date().toISOString(), chave, titulo, corpo: corpo.slice(0, 300) });
  if (eventosMonitor.length > 200) eventosMonitor.length = 200;
  const agora = Date.now();
  if ((ultimoAlerta.get(chave) || 0) > agora - intervaloMs) return false;
  ultimoAlerta.set(chave, agora);
  if (ultimoAlerta.size > 2000) ultimoAlerta.clear();
  try {
    const token = tokenTelegram();
    if (!token) return false;
    const chats = new Set(donoChatsFixos());
    for (const u of db.users || []) {
      const c = db.telegramChats?.[(u as any).id]?.chatId;
      if (c && String((u as any).perfil).toLowerCase() === "dono" && (u as any).status !== "inativo") chats.add(String(c));
    }
    if (!chats.size) return false;
    await Promise.all([...chats].map((c) => telegramApi(token, "sendMessage", { chat_id: c, text: `🛡️ ${titulo}\n${corpo}` })));
    return true;
  } catch { return false; /* o aviso nunca atrapalha a operação */ }
}
export function alertarAdministradorParaTeste(chave: string, titulo: string, corpo: string, intervaloMs?: number) { return alertarAdministrador(chave, titulo, corpo, intervaloMs); }

/** Verificação periódica (cron de hora em hora): nuvem de dados, backup do dia e certificados vencendo. Só lê. */
routeBoth("get", "/api/cron/monitor", async (req: Request, res: ExpressResponse) => {
  const segredo = process.env.CRON_SECRET;
  const ok = segredo ? req.headers.authorization === `Bearer ${segredo}` : /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
  if (!ok) return res.status(401).json({ error: "Não autorizado." });
  try { await refreshDatabaseFromBlob(); } catch {}
  const problemas: string[] = [];
  if (HAS_DURABLE_BLOB && !durableReady) {
    problemas.push("nuvem");
    await alertarAdministrador("monitor-nuvem", "Nuvem de dados sem resposta", `O sistema não conseguiu ler os dados na nuvem (${String(blobDiag.lastReadError || "sem detalhe").slice(0, 120)}). Evite grandes alterações até voltar e confira em Configurações → Backup.`, 60 * 60 * 1000);
  }
  const hoje = new Date().toISOString().slice(0, 10);
  const ontem = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  // Depois das 07h (UTC) o backup do dia já devia existir (a rotina roda às 06h17).
  if (new Date().getUTCHours() >= 7 && durableReady && backupConferidoEm !== hoje) {
    const temHoje = await infoCopiaSeguranca(`dia_${hoje}`).catch(() => null);
    if (temHoje) backupConferidoEm = hoje; // achou: não consulta de novo hoje (cada consulta conta na cota do Blob)
    const temOntem = temHoje ? true : await infoCopiaSeguranca(`dia_${ontem}`).catch(() => null);
    if (!temHoje) {
      problemas.push("backup");
      await alertarAdministrador("monitor-backup", "Backup do dia não encontrado", `Não achei a cópia de hoje (${hoje})${temOntem ? "; a de ontem existe" : " nem a de ontem"}. Faça um backup manual em Configurações → Backup.`, 12 * 60 * 60 * 1000);
    }
  }
  for (const [unitId, c] of Object.entries(db.nfeCertificados || {})) {
    const dias = Math.floor((Date.parse(String(c.validade)) - Date.now()) / 86_400_000);
    if (Number.isFinite(dias) && dias <= 15) {
      problemas.push(`certificado:${unitId}`);
      const loja = (db.franchises || []).find((f: any) => f.id === unitId)?.name || unitId;
      await alertarAdministrador(`monitor-cert-${unitId}`, dias < 0 ? "Certificado digital vencido" : "Certificado digital vencendo", `${loja}: ${c.titular} — ${dias < 0 ? "venceu" : `vence em ${dias} dia(s)`} (${new Date(c.validade).toLocaleDateString("pt-BR")}). Sem ele a busca de notas na Receita para.`, 24 * 60 * 60 * 1000);
    }
  }
  res.json({ ok: problemas.length === 0, problemas, verificadoEm: new Date().toISOString() });
});

routeBoth("get", "/api/cron/avisos", async (req: Request, res: ExpressResponse) => {
  const segredo = process.env.CRON_SECRET;
  const ok = segredo ? req.headers.authorization === `Bearer ${segredo}` : /vercel-cron/i.test(String(req.headers["user-agent"] || ""));
  if (!ok) return res.status(401).json({ error: "Não autorizado." });
  await refreshDatabaseFromBlob();
  const hoje = hojeBrasil();
  // "forcar" repete o envio do dia: só com o segredo (sem ele, qualquer um que imitasse o agente da Vercel poderia disparar avisos à vontade).
  if (db.pushUltimaRotina === hoje && !(req.query?.forcar === "1" && segredo)) return res.json({ ok: true, jaRodou: hoje });
  const lista = (db.pushInscricoes || []).filter((i) => i.tipos.includes("vencimentos"));
  const usuarios = new Map((db.users || []).map((u: any) => [u.id, u]));
  const ch = lista.length ? chavesPush() : null;
  let enviados = 0;
  const sairam: string[] = [];
  for (const i of lista) {
    const u: any = usuarios.get(i.userId);
    if (!u || u.status === "inativo" || !ch) continue;
    const aviso = resumoDoDia(db.bills || [], db.contasReceber || [], (t) => Boolean(t) && canUserAccessEntryTenant(u, String(t)), hoje);
    if (!aviso) continue;
    const r = await enviarPush(i, ch, aviso);
    if (r === "ok") enviados++; else if (r === "gone") sairam.push(i.id);
  }
  if (sairam.length) db.pushInscricoes = (db.pushInscricoes || []).filter((i) => !sairam.includes(i.id));
  db.pushUltimaRotina = hoje;
  await saveDatabase(db);
  res.json({ ok: true, enviados, dia: hoje });
});

// ── Histórico de alterações ──────────────────────────────────────────────
routeBoth("get", "/api/historico", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  const u = (req as any).auth?.user;
  const q: any = req.query || {};
  const registro = String(q.registro || "");
  const secao = String(q.secao || "");
  const limite = Math.min(1000, Math.max(1, Number(q.limite) || 300));
  const rede = ["dono", "equipe"].includes(String(u?.perfil || "").toLowerCase());
  const lista = (db.historicoAlteracoes || []).filter((h) =>
    (!registro || h.registroId === registro) && (!secao || h.secao === secao) && (h.tenant ? canUserAccessEntryTenant(u, h.tenant) : rede));
  res.json({ historico: lista.slice(0, limite) });
});

// ── Solicitações de pagamento (freelancer e reembolso) ───────────────────
routeBoth("post", "/api/solicitacoes", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const b = req.body || {};
  const tenantId = String(b.tenantId || "");
  if (!(db.franchises || []).some((f: any) => f.id === tenantId)) return res.status(400).json({ error: "Escolha a unidade." });
  if (!canUserAccessEntryTenant(u, tenantId)) return res.status(403).json({ error: "Você não pode pedir pagamentos desta unidade." });
  const freelancer = b.tipo === "freelancer" ? (db.freelancers || []).find((f) => f.id === String(b.freelancerId || "")) || null : null;
  // Só anexos que existem e são desta unidade.
  const anexos: AnexoInfo[] = [];
  for (const a of (Array.isArray(b.anexos) ? b.anexos : []).slice(0, 10)) {
    const id = String(a?.id || a || "");
    if (!/^anx_\d+_[0-9a-f]{8}$/.test(id)) continue;
    const dado = await lerAnexo(id).catch(() => null);
    if (dado && String(dado.tenantId) === tenantId) anexos.push({ id, nome: dado.nome, tipo: dado.tipo, tamanho: dado.tamanho });
  }
  if (b.tipo === "reembolso" && !anexos.length) return res.status(400).json({ error: "Anexe o comprovante (foto, print ou PDF) do reembolso." });
  const m = montarSolicitacao(b, { id: `sol_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`, agora: new Date().toISOString(), solicitante: u?.nome || u?.login || "Usuário", solicitanteId: u?.id, freelancer, anexos });
  if (!m.ok) return res.status(400).json({ error: m.erro });
  db.solicitacoesPagamento = [...(db.solicitacoesPagamento || []), m.s];
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "PAGAMENTO_SOLICITADO", key: m.s.id, oldValue: null, newValue: `${m.s.descricao} · R$ ${m.s.valor.toFixed(2)}`, user: m.s.solicitante });
  await avisarPush("aprovacoes", { titulo: "Pedido para aprovar", corpo: `${m.s.solicitante}: ${m.s.descricao} — R$ ${m.s.valor.toFixed(2).replace(".", ",")}`, tela: "aprovacoes", tag: `solic-${m.s.id}` }, (x) => podeAprovar(x.perfil, papeisDoUsuario(x as any, db.permissions as any).aprovador) && x.id !== u?.id && canUserAccessEntryTenant(x, m.s.tenantId));
  await saveDatabase(db);
  res.json({ solicitacao: m.s, state: getFullState(db) });
});

routeBoth("post", "/api/solicitacoes/:id/acao", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const u = (req as any).auth?.user;
  const perfil = String(u?.perfil || "").toLowerCase();
  const acao = String(req.body?.acao || "") as AcaoSolicitacao;
  const lista = db.solicitacoesPagamento || [];
  const s = lista.find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: "Solicitação não encontrada." });
  if (!canUserAccessEntryTenant(u, s.tenantId)) return res.status(403).json({ error: "Esta solicitação é de outra unidade." });
  const eu = Boolean(u?.id && s.solicitanteId === u.id);
  // Ninguém aprova o próprio pedido (exceto o Administrador Geral, que responde por tudo).
  if (acao === "aprovar" && eu && perfil !== "dono") return res.status(403).json({ error: "Você não pode aprovar o seu próprio pedido." });
  const meusPapeis = papeisDoUsuario((db.users || []).find((x: any) => x.id === u?.id) || u, db.permissions as any);
  const prox = proximoStatus(s, acao, perfil, eu, meusPapeis.aprovador, meusPapeis.pagador);
  if (!prox.ok) return res.status(403).json({ error: prox.erro });
  const agora = new Date().toISOString();
  const quem = u?.nome || u?.login || "Usuário";
  const motivo = String(req.body?.motivo || "").slice(0, 500);
  const atualizada: Solicitacao = { ...s, status: prox.status, historico: [...(s.historico || []), { quando: agora, quem, acao: { aprovar: "Aprovou", recusar: "Recusou", pagar: "Registrou o pagamento", cancelar: "Cancelou" }[acao], ...(motivo ? { obs: motivo } : {}) }] };
  if (acao === "aprovar") {
    atualizada.aprovadoPor = quem; atualizada.aprovadoEm = agora;
    const unidade = (db.franchises || []).find((f: any) => f.id === s.tenantId);
    const conta = contaDaSolicitacao(atualizada, unidade?.businessId);
    if (!(db.bills || []).some((x: any) => x.id === conta.id)) db.bills = [...(db.bills || []), conta];
    atualizada.contaId = conta.id;
  }
  if (acao === "recusar") { atualizada.recusadoPor = quem; atualizada.motivoRecusa = motivo; }
  if (acao === "pagar") {
    const dataPagamento = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.dataPagamento || "")) ? String(req.body.dataPagamento) : agora.slice(0, 10);
    atualizada.pagoPor = quem; atualizada.pagoEm = dataPagamento; atualizada.formaPagamento = String(req.body?.forma || "pix").slice(0, 30);
    const comp = String(req.body?.comprovanteId || "");
    if (/^anx_\d+_[0-9a-f]{8}$/.test(comp)) {
      const dado = await lerAnexo(comp).catch(() => null);
      if (dado && String(dado.tenantId) === s.tenantId) atualizada.comprovantePagamento = { id: comp, nome: dado.nome, tipo: dado.tipo, tamanho: dado.tamanho };
    }
    // Baixa a conta a pagar e lança a saída nos indicadores (mesma regra das outras contas).
    const antes = db.bills || [];
    const depois = antes.map((x: any) => (x.id === s.contaId ? { ...x, status: "paid", paidAt: dataPagamento, pagoPor: "manual", payMethod: atualizada.formaPagamento } : x));
    const { criar, remover } = saidasPelasBaixas(antes, depois, db.manualEntries || [], dataPagamento);
    db.bills = depois;
    db.manualEntries = [...criar.filter((c) => !(db.manualEntries || []).some((e: any) => e.id === c.id)), ...(db.manualEntries || []).filter((e: any) => !remover.includes(e.id))];
  }
  db.solicitacoesPagamento = lista.map((x) => (x.id === s.id ? atualizada : x));
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: agora, action: `PAGAMENTO_${acao.toUpperCase()}`, key: s.id, oldValue: s.status, newValue: atualizada.status, user: quem });
  const valorTxt = `R$ ${s.valor.toFixed(2).replace(".", ",")}`;
  if (acao === "aprovar") await avisarPush("aprovacoes", { titulo: "Aprovado — falta pagar", corpo: `${s.descricao} — ${valorTxt} (aprovado por ${quem})`, tela: "aprovacoes", tag: `solic-${s.id}` }, (x) => podePagar(x.perfil, papeisDoUsuario(x as any, db.permissions as any).pagador) && canUserAccessEntryTenant(x, s.tenantId));
  if (acao === "recusar" || acao === "pagar") await avisarPush("aprovacoes", { titulo: acao === "pagar" ? "Pagamento feito" : "Pedido recusado", corpo: `${s.descricao} — ${valorTxt}${acao === "recusar" && atualizada.motivoRecusa ? ` · motivo: ${atualizada.motivoRecusa}` : ""}`, tela: s.tipo === "freelancer" ? "freelancers" : "reembolsos", tag: `solic-${s.id}` }, (x) => x.id === s.solicitanteId);
  await saveDatabase(db);
  res.json({ solicitacao: atualizada, state: getFullState(db) });
});

routeBoth("post", "/api/auth/logout", (req: Request, res: ExpressResponse) => {
  res.setHeader("Set-Cookie", "gestao_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ success: true });
});

// 4. Configs
routeBoth("get", "/api/config", requireSession, (req: Request, res: ExpressResponse) => {
  res.json({
    configs: db.configs,
    lastUpdated: db.lastUpdated,
    total: db.configs.length,
  });
});

function requireOwnerRole(req: Request, res: ExpressResponse, next: any) {
  const profile = String((req as any).auth?.user?.perfil || "").toLowerCase();
  if (profile !== "dono") {
    return res.status(403).json({ error: "Somente o Administrador Geral pode apagar dados operacionais." });
  }
  return next();
}

routeBoth("put", "/api/config/:key", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const { key } = req.params;
  const { value, modifiedBy } = req.body;

  const itemIndex = db.configs.findIndex((c) => c.key === key);
  if (itemIndex === -1) {
    return res.status(404).json({ error: "Configuração não encontrada." });
  }

  const oldItem = db.configs[itemIndex];
  const oldValue = oldItem.value;

  db.configs[itemIndex] = {
    ...oldItem,
    value: String(value),
    lastModified: new Date().toISOString(),
    modifiedBy: modifiedBy || "Administrador",
  };

  const auditEntry = {
    id: `audit_${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: "UPDATE_CONFIG",
    key,
    oldValue,
    newValue: value,
    user: modifiedBy || "Administrador",
  };
  db.auditLogs.unshift(auditEntry);
  if (db.auditLogs.length > 2000) db.auditLogs = db.auditLogs.slice(0, 2000);

  await saveDatabase(db);

  broadcastUpdate("config_updated", {
    key,
    value,
    config: db.configs[itemIndex],
    audit: auditEntry,
    lastUpdated: db.lastUpdated,
  });

  res.json({
    success: true,
    config: db.configs[itemIndex],
    lastUpdated: db.lastUpdated,
    state: getFullState(db),
  });
});

routeBoth("post", "/api/config/bulk", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const { updates, modifiedBy } = req.body || {};
  if (!Array.isArray(updates)) {
    return res.status(400).json({ error: "Lista de atualizações inválida." });
  }

  const timestamp = new Date().toISOString();
  const userName = modifiedBy || "Administrador";

  updates.forEach(({ key, value }) => {
    const idx = db.configs.findIndex((c) => c.key === key);
    if (idx !== -1) {
      const oldVal = db.configs[idx].value;
      db.configs[idx].value = String(value);
      db.configs[idx].lastModified = timestamp;
      db.configs[idx].modifiedBy = userName;

      db.auditLogs.unshift({
        id: `audit_${Date.now()}_${key}`,
        timestamp,
        action: "BULK_UPDATE_CONFIG",
        key,
        oldValue: oldVal,
        newValue: value,
        user: userName,
      });
    }
  });

  await saveDatabase(db);

  broadcastUpdate("bulk_config_updated", {
    configs: db.configs,
    lastUpdated: db.lastUpdated,
    modifiedBy: userName,
  });

  res.json({ success: true, configs: db.configs, lastUpdated: db.lastUpdated, state: getFullState(db) });
});

routeBoth("get", "/api/config/audit", requireSession, (req: Request, res: ExpressResponse) => {
  // Administradores veem toda a atividade; os demais, só a própria.
  const quem = (req as any).auth?.user;
  const admin = ["dono", "equipe", "admin"].includes(String(quem?.perfil || "").toLowerCase());
  const limite = Math.min(2000, Math.max(1, Number((req.query as any)?.limite) || 50));
  const proprios = (log: any) => log.user === quem?.nome || log.user === quem?.login || log.key === quem?.id;
  res.json({ auditLogs: (admin ? db.auditLogs : db.auditLogs.filter(proprios)).slice(0, limite) });
});

// 5. Central State
routeBoth("get", "/api/state", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob(false);
  // Marca que sumiu com as unidades ainda cadastradas volta sozinha e fica gravada.
  if (garantirMarcasDasUnidades(db as any).length) { try { await saveDatabase(db); } catch (e) { console.error("Falha ao regravar marca recriada", e); } }
  res.json(getFullState(db));
});

/** Aplica a gravação de uma seção sem apagar o que outra pessoa lançou (ver utils/mesclagem.ts). */
let restaurandoCopia = false;
const SECOES_SO_EXCLUSAO_EXPLICITA = new Set(["businesses", "franchises"]);
export function mesclarSecaoParaTeste(secao: string, valor: any, base?: string, user?: any) { return mesclarSecao(secao, valor, base, user); }
/**
 * Perfil com nível "Editar" (sem "Total") nas páginas desta seção: cria e altera, mas nada some.
 * O que a tela dele deixou de mandar continua gravado (nunca vira exclusão).
 */
function mesclarSecao(secao: string, valor: any, base?: string, user?: any): any {
  const resultado = mesclarSecaoBase(secao, valor, base, user);
  if (!user || permissaoNaSecao(user, db.permissions as any, secao).excluir) return resultado;
  const atual = (db as any)[secao];
  if (!Array.isArray(atual) || !Array.isArray(resultado)) return resultado;
  const ficou = new Set(resultado.map((i: any) => String(i?.id)));
  const mantidos = atual.filter((i: any) => i && i.id !== undefined && !ficou.has(String(i.id)));
  return mantidos.length ? [...resultado, ...mantidos] : resultado;
}
function mesclarSecaoBase(secao: string, valor: any, base?: string, user?: any): any {
  const atualTodo = (db as any)[secao];
  // Pessoa com escopo restrito: só os itens das unidades dela entram na mesclagem; os outros ficam como estão.
  if (user && usuarioRestrito(user) && CAMPO_UNIDADE[secao] && Array.isArray(valor) && (atualTodo === undefined || Array.isArray(atualTodo))) {
    const lista = Array.isArray(atualTodo) ? atualTodo : [];
    const fora = lista.filter((i: any) => !itemNoEscopo(user, secao, i));
    const dentro = lista.filter((i: any) => itemNoEscopo(user, secao, i));
    const recebidos = valor.filter((i: any) => itemNoEscopo(user, secao, i));
    const salvo = (db as any)[secao];
    (db as any)[secao] = dentro;
    try { return [...fora, ...mesclarSecaoBase(secao, recebidos, base)]; } finally { (db as any)[secao] = salvo; }
  }
  if (user && usuarioRestrito(user) && (SECOES_MAPA as readonly string[]).includes(secao) && valor && typeof valor === "object" && !Array.isArray(valor)) {
    valor = Object.fromEntries(Object.entries(valor).filter(([k]) => canUserAccessEntryTenant(user, k)));
  }
  const atual = (db as any)[secao];
  if ((SECOES_LISTA as readonly string[]).includes(secao) && ehListaComId(valor) && (atual === undefined || ehListaComId(atual))) {
    const removidos: Record<string, string> = {};
    for (const [k, v] of Object.entries((db as any).removidos || {})) if (k.startsWith(`${secao}:`)) removidos[k.slice(secao.length + 1)] = String(v);
    const resultado = aplicarGravacao(atual || [], valor, base, new Date().toISOString(), removidos, { restaurando: restaurandoCopia });
    // Marcas e unidades só saem pela exclusão explícita (/api/unidades/excluir, com cópia antes).
    // Uma tela desatualizada ou com lista parcial nunca apaga marca/unidade por sincronização.
    if (SECOES_SO_EXCLUSAO_EXPLICITA.has(secao) && Array.isArray(atual)) {
      const ficou = new Set(resultado.map((i: any) => String(i?.id)));
      return [...atual.filter((i: any) => i && i.id !== undefined && !ficou.has(String(i.id))), ...resultado];
    }
    return resultado;
  }
  if ((SECOES_MAPA as readonly string[]).includes(secao) && valor && typeof valor === "object" && !Array.isArray(valor)) {
    return aplicarGravacaoMapa(atual, valor);
  }
  return valor;
}

const SYNCABLE_SECTIONS = new Set([
  "businesses", "franchises", "employees", "users", "manualEntries", "bills",
  "dreParams", "paymentMethods", "businessRules", "royalties", "matrizFunds", "royaltyHistory",
  "permissions", "vtConfigs", "systemSettings", "products", "suppliers", "intercompanyRules",
  "notasFiscais", "restauranteParams", "nfeCertVault",
  // Telas novas: sem isto o servidor recusava a gravação e o que se digitava nelas se perdia.
  "planoContas", "atasReunioes", "chamados", "baseConhecimento", "relatoriosAgendados",
  // RH, PDV e Segmentação PDV.
  "rhColaboradores", "rhEscalas", "rhPontos", "rhOcorrencias", "pdvProdutos", "pdvComandas", "pdvConfig", "segConfig",
]);

// Quem pode gravar cada seção. Seções fora desta lista: qualquer perfil logado
// (lançamentos, usuários e regras entre empresas têm validações próprias abaixo).
const SECTION_WRITERS: Record<string, string[]> = {
  royalties: ["dono"],
  matrizFunds: ["dono"],
  royaltyHistory: ["dono"],
  systemSettings: ["dono"],
  permissions: ["dono"],
  businesses: ["dono", "equipe", "admin"],
  franchises: ["dono", "equipe", "admin"],
  planoContas: ["dono", "equipe", "admin"],
  // Configuração da rede: franqueado e operador só consultam (a tela deles já é de leitura).
  paymentMethods: ["dono", "equipe", "admin"],
  businessRules: ["dono", "equipe", "admin"],
  products: ["dono", "equipe", "admin"],
  suppliers: ["dono", "equipe", "admin"],
  intercompanyRules: ["dono", "equipe", "admin"],
};

function canWriteSection(profile: string | undefined, section: string): boolean {
  const allowed = SECTION_WRITERS[section];
  return !allowed || allowed.includes(String(profile || "").toLowerCase());
}

routeBoth("post", "/api/state/sync", requireSession, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const { section, data: incomingData, batch, user, userProfile, userTenant, credential } = req.body || {};
  // Versão dos dados que a tela de quem salva tinha carregado (para não apagar o que outros lançaram).
  const base = typeof req.body?.base === "string" ? req.body.base : undefined;
  const authenticatedUser = (req as any).auth?.user;
  const effectiveProfile = authenticatedUser?.perfil || userProfile;
  const effectiveTenant = authenticatedUser?.unidade || userTenant;
  const userName = String(user || "Sistema").slice(0, 120);
  const canManageIntercompany = ["dono", "equipe", "admin"].includes(String(effectiveProfile || "").toLowerCase());

  // Restauração de arquivo de cópia (só Administrador Geral/equipe): pode trazer de volta o que foi excluído.
  restaurandoCopia = req.body?.restaurar === true && ["dono", "equipe", "admin"].includes(String(effectiveProfile || "").toLowerCase());
  if (batch && typeof batch === "object") {
    for (const [sec, secData] of Object.entries(batch)) {
      if (secData !== undefined) {
        if (!SYNCABLE_SECTIONS.has(sec)) return res.status(400).json({ error: "Seção de sincronização inválida." });
        // O lote de realinhamento leva todas as seções; as que o perfil não pode gravar ficam como estão.
        if (!canWriteSection(effectiveProfile, sec)) continue;
        // Perfil personalizado com nível "Ver" nas páginas desta seção: não grava (fica como está).
        if (!permissaoNaSecao(authenticatedUser, db.permissions as any, sec).editar) continue;
        if (sec === "intercompanyRules" && !canManageIntercompany) {
          return res.status(403).json({ error: "Seu perfil não pode alterar as regras entre empresas." });
        }
        if (sec === "manualEntries" && Array.isArray(secData)) {
          const validation = validateManualEntriesSync(secData, authenticatedUser, base);
          if (!validation.ok) return res.status(403).json({ error: validation.error });
          (db as any)[sec] = validation.entries;
          continue;
        }
        if (sec === "nfeCertVault") { restaurarCofreCertificados(secData); continue; }
        if (sec === "systemSettings" && secData && typeof secData === "object" && (secData as any).nfeApiToken === NFE_TOKEN_MASK) {
          (db as any)[sec] = { ...stripSensitiveFields(secData), nfeApiToken: db.systemSettings?.nfeApiToken || "" };
          continue;
        }
        (db as any)[sec] = mesclarSecao(sec, stripSensitiveFields(secData), base, authenticatedUser);
      }
    }
    db.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      timestamp: new Date().toISOString(),
      action: "SYNC_BATCH",
      key: Object.keys(batch).join(","),
      oldValue: null,
      newValue: `Updated ${Object.keys(batch).join(", ")}`,
      user: userName,
    });
    await saveDatabase(db);
    return res.json({ success: true, batch: Object.keys(batch), lastUpdated: db.lastUpdated, state: getFullState(db) });
  }

  let data = incomingData;
  if (section && data !== undefined) {
    if (!SYNCABLE_SECTIONS.has(String(section))) return res.status(400).json({ error: "Seção de sincronização inválida." });
    if (section === "nfeCertVault") {
      restaurarCofreCertificados(data);
      await saveDatabase(db);
      return res.json({ success: true, state: getFullState(db) });
    }
    if (!canWriteSection(effectiveProfile, String(section))) {
      return res.status(403).json({ error: "Seu nível de acesso não permite alterar esta configuração." });
    }
    if (!permissaoNaSecao(authenticatedUser, db.permissions as any, String(section)).editar) {
      return res.status(403).json({ error: "Seu perfil só pode ver esta página (nível Ver). Peça ao Administrador Geral o nível Editar." });
    }
    if (section === "intercompanyRules" && !canManageIntercompany) {
      return res.status(403).json({ error: "Seu perfil não pode alterar as regras entre empresas." });
    }
    if (section === "manualEntries" && Array.isArray(data)) {
      const validation = validateManualEntriesSync(data, authenticatedUser, base);
      if (!validation.ok) return res.status(403).json({ error: validation.error });
      data = validation.entries;
    }
    if (section === "users" && Array.isArray(data)) {
      const emailsInformados = data
        .map((usuario: any) => String(usuario?.email || "").trim().toLowerCase())
        .filter(Boolean);
      const emailInvalido = emailsInformados.find((email: string) => !emailValido(email));
      if (emailInvalido) {
        return res.status(400).json({ error: "Existe um acesso com e-mail inválido. Corrija o cadastro antes de salvar." });
      }
      const emailDuplicado = emailsInformados.find((email: string, indice: number) => emailsInformados.indexOf(email) !== indice);
      if (emailDuplicado) {
        return res.status(400).json({ error: "Cada acesso deve possuir um e-mail único para recuperação de senha." });
      }
      data = data.map((usuario: any) => ({
        ...usuario,
        email: String(usuario?.email || "").trim().toLowerCase(),
      }));
      // Acesso total (Administrador Geral) só é concedido por outro Administrador Geral.
      if (String(effectiveProfile || "").toLowerCase() !== "dono") {
        const antes = new Map((db.users || []).map((u: any) => [String(u.id), u]));
        const promovido = data.find((u: any) => u?.perfil === "dono" && (antes.get(String(u?.id)) as any)?.perfil !== "dono");
        if (promovido) return res.status(403).json({ error: "Só o Administrador Geral pode dar acesso total a outra pessoa." });
      }
      // Ninguém muda o próprio nível ou perfil de páginas (evita se trancar fora ou perder a visão da rede por engano).
      const euId = String(authenticatedUser?.id || "");
      if (euId) {
        const antesEu: any = (db.users || []).find((x: any) => String(x.id) === euId);
        const depoisEu: any = data.find((x: any) => String(x?.id) === euId);
        if (antesEu && depoisEu && (String(depoisEu.perfil) !== String(antesEu.perfil) || String(depoisEu.perfilCustomId || "") !== String(antesEu.perfilCustomId || ""))) {
          return res.status(403).json({ error: "Você não pode mudar o seu próprio nível de acesso nem o seu perfil de páginas. Peça a outro Administrador Geral." });
        }
      }
      if (effectiveProfile === "operador") {
        return res.status(403).json({ error: "Operadores não podem criar ou alterar acessos." });
      }
      if (effectiveProfile === "franqueado") {
        const ownUsers = data.filter((incoming: any) => incoming.unidade === effectiveTenant);
        const invalidUser = ownUsers.find((incoming: any) => !["operador", "franqueado"].includes(incoming.perfil));
        if (invalidUser || !effectiveTenant) {
          return res.status(403).json({ error: "O franqueado só pode criar acessos de operador ou responsável dentro da própria loja." });
        }
        const protectedUsers = db.users.filter((existing: any) => existing.unidade !== effectiveTenant);
        data = [...protectedUsers, ...ownUsers];
      }
      data = data.map((incoming: any) => stripSensitiveFields(incoming));
    }
    if (section === "systemSettings" && data && typeof data === "object") {
      data = { ...data, autoSync: true, syncInterval: Number(data.syncInterval) > 0 ? Number(data.syncInterval) : 30 };
      if (data.nfeApiToken === NFE_TOKEN_MASK) data.nfeApiToken = db.systemSettings?.nfeApiToken || "";
    }
    if (section === "royalties" && data && typeof data === "object") {
      const cleanData = stripSensitiveFields(data);
      db.royalties = { ...(db.royalties || {}), ...cleanData };
      if (Array.isArray(db.businesses)) {
        db.businesses = db.businesses.map((b: any) => ({
          ...b,
          royalty: cleanData[b.id] !== undefined ? Number(cleanData[b.id]) : (b.royalty ?? 0.06),
        }));
      }
    } else if (section === "businesses" && Array.isArray(data)) {
      const cleanBusinesses = data.map((b: any) => stripSensitiveFields(b));
      db.businesses = mesclarSecao("businesses", cleanBusinesses, base);
      const royUpdates: Record<string, number> = { ...(db.royalties || {}) };
      for (const b of cleanBusinesses) {
        if (b.id && b.royalty !== undefined) {
          royUpdates[b.id] = Number(b.royalty);
        }
      }
      db.royalties = royUpdates;
    } else if (section === "manualEntries") {
      (db as any)[section] = data;
    } else {
      (db as any)[section] = mesclarSecao(String(section), stripSensitiveFields(data), base, authenticatedUser);
    }
    if (credential?.userId && credential?.password) {
      if (!authenticatedUser || !["dono", "equipe", "admin"].includes(authenticatedUser.perfil)) return res.status(403).json({ error: "Você não pode alterar esta credencial." });
      Object.assign(db, setCredential(db, String(credential.userId), String(credential.password)));
      refreshSessionSecretFallback();
    }
    db.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      timestamp: new Date().toISOString(),
      action: `SYNC_${section.toUpperCase()}`,
      key: section,
      oldValue: null,
      newValue: `Updated ${section}`,
      user: userName,
    });
    await saveDatabase(db);

    broadcastUpdate("state_synced", {
      section,
      data,
      lastUpdated: db.lastUpdated,
      user: userName,
    });

    return res.json({ success: true, section, lastUpdated: db.lastUpdated, state: getFullState(db) });
  }

  res.status(400).json({ error: "Parâmetros inválidos para sincronização." });
});

routeBoth("post", "/api/state/clear-operational", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  if (String(req.body?.confirm || "") !== "APAGAR DADOS OPERACIONAIS") {
    return res.status(400).json({ error: "Confirmação inválida. Nada foi apagado." });
  }

  const actor = (req as any).auth?.user;
  try {
    await copiaAntesDeApagar("Antes de apagar os dados da rede inteira", actor?.nome || "Administrador Geral");
  } catch (error: any) {
    return res.status(503).json({ error: `Não foi possível guardar a cópia de segurança antes de apagar; nada foi apagado. ${String(error?.message || "").slice(0, 150)}` });
  }
  const timestamp = new Date().toISOString();
  const preservedAudit = Array.isArray(db.auditLogs) ? db.auditLogs : [];
  wipeOperationalData(db, timestamp, signOperationalClear(timestamp));
  db.auditLogs = [{
    id: `audit_clear_${Date.now()}`,
    timestamp,
    action: "CLEAR_OPERATIONAL_DATA",
    key: "operational_data",
    oldValue: "Dados operacionais da rede",
    newValue: "Dados operacionais apagados pelo Administrador Geral",
    user: actor?.nome || actor?.login || "Administrador Geral",
  }, ...preservedAudit].slice(0, 200);
  await saveDatabase(db);
  broadcastUpdate("operational_data_cleared", { lastUpdated: db.lastUpdated, user: actor?.nome || actor?.login });
  return res.json({ success: true, message: "Dados operacionais apagados. Usuários, regras, configurações e auditoria foram preservados.", state: getFullState(db) });
});

/* ---------- Cópias de segurança no armazenamento (antes de apagar e uma por dia) ---------- */
const copiasLocais = new Map<string, string>(); // sem nuvem (desenvolvimento/testes)
const caminhoCopia = (id: string) => `database/copias/${id}.json`;
async function gravarCopiaSeguranca(id: string, json: string): Promise<boolean> {
  if (USE_SUPABASE_STORE) return gravarCopiaSupabase(id, json);
  if (USE_FIRESTORE_STORE) return gravarCopiaFirestore(id, json);
  if (BLOB_TOKEN || BLOB_STORE_ID) {
    await blobPut(caminhoCopia(id), json, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 0, ...blobAuth() } as any);
    return true;
  }
  if (copiasLocais.has(id)) return false;
  copiasLocais.set(id, json);
  return true;
}
async function lerCopiaSeguranca(id: string): Promise<string | null> {
  if (USE_SUPABASE_STORE) return (await lerDoSupabase(fetch, id)) ?? null;
  if (USE_FIRESTORE_STORE) return (await lerDoFirestore(fetch, id)) ?? null;
  if (BLOB_TOKEN || BLOB_STORE_ID) {
    const r: any = await blobGet(caminhoCopia(id), { access: "private", useCache: false, ...blobAuth() } as any).catch(() => null);
    return r?.statusCode === 200 && r.stream ? await new Response(r.stream).text() : null;
  }
  return copiasLocais.get(id) ?? null;
}
async function infoCopiaSeguranca(id: string): Promise<{ lastUpdated: string; gravadoEm: string } | null> {
  if (USE_SUPABASE_STORE) return infoCopiaSupabase(id);
  if (USE_FIRESTORE_STORE) return infoCopiaFirestore(id);
  if (BLOB_TOKEN || BLOB_STORE_ID) {
    const h: any = await blobHead(caminhoCopia(id), blobAuth() as any).catch(() => null);
    return h ? { lastUpdated: "", gravadoEm: new Date(h.uploadedAt).toISOString() } : null;
  }
  const t = copiasLocais.get(id);
  if (!t) return null;
  try { const d = JSON.parse(t); return { lastUpdated: d.lastUpdated || "", gravadoEm: d.lastUpdated || "" }; } catch { return null; }
}
/** Antes de apagar qualquer coisa: guarda o banco inteiro. Se não conseguir, a exclusão não acontece. */
async function copiaAntesDeApagar(motivo: string, quem: string): Promise<string> {
  const agora = new Date().toISOString();
  const id = `antes_apagar_${agora.replace(/[:.]/g, "-")}`;
  await gravarCopiaSeguranca(id, JSON.stringify(db));
  const indice = Array.isArray((db as any).copiasDeSeguranca) ? (db as any).copiasDeSeguranca : [];
  (db as any).copiasDeSeguranca = [{ id, criadaEm: agora, motivo, quem }, ...indice].slice(0, 100);
  return id;
}

/**
 * Chamado 1x por dia pela tarefa agendada da Vercel (vercel.json → crons): uma leitura leve no banco
 * para o Supabase gratuito não pausar por falta de uso (ele pausa após 7 dias parado). Não devolve dados.
 */
routeBoth("get", "/api/manter-ativo", async (req: Request, res: ExpressResponse) => {
  const segredo = process.env.CRON_SECRET;
  if (segredo && req.header("authorization") !== `Bearer ${segredo}`) return res.status(401).json({ ok: false });
  try {
    if (USE_SUPABASE_STORE) await infoCopiaSupabase("atual");
    else if (USE_FIRESTORE_STORE) await infoCopiaFirestore("atual");
    res.json({ ok: true, armazenamento: STORAGE_PROVIDER, em: new Date().toISOString() });
  } catch (error: any) {
    res.status(503).json({ ok: false, armazenamento: STORAGE_PROVIDER, erro: String(error?.message || error).slice(0, 200) });
  }
});

routeBoth("get", "/api/copias", requireSession, requireOwnerRole, async (_req: Request, res: ExpressResponse) => {
  const nuvem = USE_SUPABASE_STORE || USE_FIRESTORE_STORE || Boolean(BLOB_TOKEN || BLOB_STORE_ID);
  // Sem nuvem (desenvolvimento), as cópias vivem só na memória: lista apenas as que ainda existem.
  const lista: any[] = (Array.isArray((db as any).copiasDeSeguranca) ? (db as any).copiasDeSeguranca : [])
    .filter((c: any) => nuvem || copiasLocais.has(c.id))
    .map((c: any) => ({ ...c, tipo: "antes_apagar" }));
  const hoje = Date.now();
  const dias = Array.from({ length: 30 }, (_, i) => new Date(hoje - i * 86400000).toISOString().slice(0, 10));
  if (!cacheInfosDias || Date.now() - cacheInfosDias.em > 10 * 60 * 1000) cacheInfosDias = { em: Date.now(), infos: await Promise.all(dias.map((d) => infoCopiaSeguranca(`dia_${d}`).catch(() => null))) };
  const infos = cacheInfosDias.infos;
  dias.forEach((d, i) => { const info = infos[i]; if (info) lista.push({ id: `dia_${d}`, tipo: "dia", criadaEm: info.gravadoEm || `${d}T00:00:00.000Z`, motivo: `Cópia automática do dia ${d.split("-").reverse().join("/")}` }); });
  lista.sort((a, b) => String(b.criadaEm).localeCompare(String(a.criadaEm)));
  res.json({ copias: lista, armazenamento: STORAGE_PROVIDER, permanente: HAS_DURABLE_BLOB });
});

// Backup na hora: guarda agora uma cópia completa (fica na lista de cópias, 100 mais recentes).
routeBoth("post", "/api/copias/agora", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  await refreshDatabaseFromBlob();
  const quem = (req as any).auth?.user?.nome || (req as any).auth?.user?.login || "Administrador Geral";
  try {
    const id = await copiaAntesDeApagar("Backup feito na hora", quem);
    await saveDatabase(db);
    res.json({ ok: true, id, criadaEm: new Date().toISOString() });
  } catch (error: any) {
    res.status(503).json({ error: `Não foi possível guardar o backup agora: ${String(error?.message || "").slice(0, 150)}` });
  }
});

// Restaurar de um ARQUIVO de backup: só devolve o que está faltando. Nunca apaga nem troca o que existe,
// e não traz de volta o que foi excluído de propósito depois do backup.
routeBoth("post", "/api/copias/restaurar-arquivo", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const arq = req.body?.arquivo;
  if (!arq || arq.tipo !== "gestao-franquias-backup" || !arq.dados || typeof arq.dados !== "object") return res.status(400).json({ error: "Arquivo inválido: não é um backup do sistema." });
  await refreshDatabaseFromBlob();
  const copia = { ...stripSensitiveFields(arq.dados), lastUpdated: String(arq.lastUpdated || arq.geradoEm || "") };
  const r = itensParaRestaurar(copia, db as any, null);
  if (String(req.body?.confirm || "") !== "RESTAURAR") return res.json({ previa: true, total: r.total, ignorados: r.ignorados });
  for (const [secao, lista] of Object.entries(r.listas)) (db as any)[secao] = [...lista, ...(((db as any)[secao]) || [])];
  for (const [mapa, valores] of Object.entries(r.mapas)) (db as any)[mapa] = { ...((db as any)[mapa] || {}), ...valores };
  const actor = (req as any).auth?.user;
  db.auditLogs.unshift({ id: `audit_restore_file_${Date.now()}`, timestamp: new Date().toISOString(), action: "RESTORE_FROM_FILE", key: "arquivo", oldValue: null, newValue: `${r.total} registro(s) devolvido(s) do arquivo de backup`, user: actor?.nome || actor?.login || "Administrador Geral" });
  await saveDatabase(db);
  res.json({ success: true, restaurados: r.total, ignorados: r.ignorados, state: getFullState(db) });
});

let cacheInfosDias: { em: number; infos: Array<{ lastUpdated: string; gravadoEm: string } | null> } | null = null;
async function abrirCopiaPedida(req: Request, res: ExpressResponse): Promise<{ copia: any; unitIds: string[] | null } | null> {
  const id = String(req.body?.id || "");
  if (!/^(dia_\d{4}-\d{2}-\d{2}|antes_apagar_[\w-]+)$/.test(id)) { res.status(400).json({ error: "Cópia inválida." }); return null; }
  const texto = await lerCopiaSeguranca(id);
  if (!texto) { res.status(404).json({ error: "Cópia não encontrada." }); return null; }
  const unitIds = Array.isArray(req.body?.unitIds) && req.body.unitIds.length ? req.body.unitIds.map(String) : null;
  return { copia: JSON.parse(texto), unitIds };
}

// Baixar uma cópia do servidor como arquivo de backup (só dados de negócio: sem senhas, chaves ou certificados).
const SECOES_ARQUIVO = ["businesses", "franchises", "employees", "manualEntries", "bills", "products", "suppliers", "intercompanyRules", "notasFiscais", "planoContas", "paymentMethods", "matrizFunds", "royaltyHistory", "freelancers", "solicitacoesPagamento", "vendasDiarias", "fechamentosExcluidos", "contasReceber", "dreParams", "vtConfigs", "restauranteParams", "royalties", "permissions", "businessRules", "rhColaboradores", "rhEscalas", "rhPontos", "rhOcorrencias", "pdvProdutos", "pdvComandas", "pdvConfig", "segConfig"];
routeBoth("post", "/api/copias/baixar", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const aberta = await abrirCopiaPedida(req, res);
  if (!aberta) return;
  const dados: Record<string, any> = {};
  for (const k of SECOES_ARQUIVO) if (aberta.copia[k] !== undefined) dados[k] = stripSensitiveFields(aberta.copia[k]);
  res.json({ tipo: "gestao-franquias-backup", versao: 1, geradoEm: new Date().toISOString(), lastUpdated: aberta.copia.lastUpdated, origem: String(req.body?.id), dados });
});

routeBoth("post", "/api/copias/previa", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const aberta = await abrirCopiaPedida(req, res);
  if (!aberta) return;
  const r = itensParaRestaurar(aberta.copia, db as any, aberta.unitIds);
  const v = itensParaVoltar(aberta.copia, db as any, aberta.unitIds);
  const contagem = Object.fromEntries(Object.entries(r.listas).map(([s, l]) => [s, l.length]));
  const parametros = Object.values(r.mapas).reduce((s, m) => s + Object.keys(m).length, 0);
  const unidadesNaCopia = (aberta.copia.franchises || []).map((f: any) => ({ id: f.id, name: f.name }));
  res.json({ total: r.total, contagem, parametros, unidadesNaCopia, lastUpdated: aberta.copia.lastUpdated, excluidosDeProposito: r.ignorados, voltar: { total: v.total, novos: v.novos, alterados: v.alterados } });
});

routeBoth("post", "/api/copias/restaurar", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  if (String(req.body?.confirm || "") !== "RESTAURAR") return res.status(400).json({ error: "Confirmação inválida. Nada foi alterado." });
  const aberta = await abrirCopiaPedida(req, res);
  if (!aberta) return;
  if (req.body?.modo === "voltar") {
    // Voltar exatamente como estava na cópia (baixas, exclusões, alterações). Antes, guarda o estado atual: dá para desfazer.
    await refreshDatabaseFromBlob();
    const v = itensParaVoltar(aberta.copia, db as any, aberta.unitIds);
    const quem = (req as any).auth?.user?.nome || (req as any).auth?.user?.login || "Administrador Geral";
    try { await copiaAntesDeApagar("Antes de voltar a uma cópia (para desfazer, restaure esta)", quem); }
    catch (error: any) { return res.status(503).json({ error: `Não foi possível guardar a cópia de segurança antes de voltar; nada foi alterado. ${String(error?.message || "").slice(0, 150)}` }); }
    aplicarVolta(db as any, v);
    // O que voltou não pode ser barrado pelo registro de exclusões.
    const rem = { ...((db as any).removidos || {}) };
    for (const [secao, lista] of Object.entries(v.listas)) for (const i of lista) delete rem[`${secao}:${i.id}`];
    (db as any).removidos = rem;
    db.auditLogs.unshift({ id: `audit_restore_back_${Date.now()}`, timestamp: new Date().toISOString(), action: "RESTORE_BACK_TO_COPY", key: String(req.body?.id), oldValue: null, newValue: `Voltou como estava na cópia: ${v.novos} devolvido(s), ${v.alterados} voltaram ao que eram`, user: quem });
    await saveDatabase(db);
    return res.json({ success: true, restaurados: v.total, state: getFullState(db) });
  }
  const r = itensParaRestaurar(aberta.copia, db as any, aberta.unitIds);
  for (const [secao, lista] of Object.entries(r.listas)) (db as any)[secao] = [...lista, ...(((db as any)[secao]) || [])];
  for (const [mapa, valores] of Object.entries(r.mapas)) (db as any)[mapa] = { ...((db as any)[mapa] || {}), ...valores };
  const actor = (req as any).auth?.user;
  const nomes = aberta.unitIds ? aberta.unitIds.map((id) => (aberta.copia.franchises || []).find((f: any) => f.id === id)?.name || id).join(", ") : "todas as unidades";
  db.auditLogs.unshift({ id: `audit_restore_${Date.now()}`, timestamp: new Date().toISOString(), action: "RESTORE_FROM_BACKUP", key: String(req.body?.id), oldValue: null, newValue: `${r.total} registro(s) de ${nomes} restaurados da cópia ${req.body?.id}`, user: actor?.nome || actor?.login || "Administrador Geral" });
  await saveDatabase(db);
  res.json({ success: true, restaurados: r.total, state: getFullState(db) });
});

/**
 * Excluir unidades (e, se pedido, a marca delas) junto com todos os dados dessas unidades,
 * para não sobrar lançamento/conta "solto" de uma loja que não existe mais. Guarda cópia antes.
 */
routeBoth("post", "/api/unidades/excluir", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const body = req.body || {};
  if (String(body.confirm || "") !== "EXCLUIR") return res.status(400).json({ error: "Confirmação inválida. Nada foi excluído." });
  const marcaId = typeof body.marcaId === "string" && body.marcaId ? body.marcaId : "";
  if (marcaId && !(db.businesses || []).some((b: any) => b.id === marcaId)) return res.status(404).json({ error: "Marca não encontrada." });
  const pedidas: string[] = Array.isArray(body.unitIds) ? body.unitIds.map(String) : [];
  const unitIds = Array.from(new Set([...pedidas, ...(marcaId ? (db.franchises || []).filter((f: any) => f.businessId === marcaId).map((f: any) => String(f.id)) : [])]))
    .filter((id) => (db.franchises || []).some((f: any) => String(f.id) === id));
  if (!unitIds.length && !marcaId) return res.status(400).json({ error: "Escolha a unidade ou a marca." });
  const nomes = unitIds.map((id) => db.franchises.find((f: any) => f.id === id)?.name || id);
  const marcaNome = marcaId ? db.businesses.find((b: any) => b.id === marcaId)?.name || marcaId : "";
  try {
    await copiaAntesDeApagar(`Antes de excluir ${marcaNome ? `a marca ${marcaNome}` : ""}${marcaNome && nomes.length ? " e " : ""}${nomes.length ? `a(s) unidade(s) ${nomes.join(", ")}` : ""}`, (req as any).auth?.user?.nome || "Administrador Geral");
  } catch (error: any) {
    return res.status(503).json({ error: `Não foi possível guardar a cópia de segurança antes de excluir; nada foi excluído. ${String(error?.message || "").slice(0, 150)}` });
  }
  let apagados = 0;
  if (unitIds.length) {
    const sel = selecionarParaApagar(db as any, { unitIds, itens: ITENS_LIMPEZA.map((d) => d.id) });
    apagados = contarSelecao(sel);
    for (const [secao, lista] of Object.entries(sel.listas)) {
      const sai = new Set(lista.map((i: any) => String(i.id)));
      (db as any)[secao] = ((db as any)[secao] || []).filter((i: any) => !sai.has(String(i?.id)));
    }
    for (const [mapa, chaves] of Object.entries(sel.mapas)) {
      const novo = { ...((db as any)[mapa] || {}) };
      for (const k of chaves) delete novo[k];
      (db as any)[mapa] = novo;
    }
    const sai = new Set(unitIds);
    db.franchises = (db.franchises || []).filter((f: any) => !sai.has(String(f.id)));
  }
  if (marcaId) {
    db.businesses = (db.businesses || []).filter((b: any) => b.id !== marcaId);
    if (db.royalties) { const r = { ...db.royalties }; delete (r as any)[marcaId]; db.royalties = r; }
  }
  const actor = (req as any).auth?.user;
  db.auditLogs.unshift({ id: `audit_delete_units_${Date.now()}`, timestamp: new Date().toISOString(), action: marcaId ? "DELETE_BUSINESS" : "DELETE_UNITS", key: marcaId || unitIds.join(","), oldValue: `${nomes.length} unidade(s), ${apagados} registro(s)`, newValue: `Excluído: ${[marcaNome && `marca ${marcaNome}`, nomes.length && `unidades ${nomes.join(", ")}`].filter(Boolean).join(" e ")}`, user: actor?.nome || actor?.login || "Administrador Geral" });
  await saveDatabase(db);
  res.json({ success: true, unidades: nomes, apagados, state: getFullState(db) });
});

// Limpeza de unidades específicas: apaga só o que foi escolhido das unidades escolhidas.
routeBoth("post", "/api/state/clear-units", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const body = req.body || {};
  if (String(body.confirm || "") !== "APAGAR DADOS DA UNIDADE") {
    return res.status(400).json({ error: "Confirmação inválida. Nada foi apagado." });
  }
  const validas = new Set((db.franchises || []).map((f: any) => String(f.id)));
  const unitIds: string[] = Array.isArray(body.unitIds) ? body.unitIds.map(String).filter((id: string) => validas.has(id)) : [];
  const itens = (Array.isArray(body.itens) ? body.itens : []).filter((i: any) => ITENS_LIMPEZA.some((d) => d.id === i));
  const data = (v: any) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  if (!unitIds.length || !itens.length) return res.status(400).json({ error: "Escolha pelo menos uma unidade e o que apagar." });
  const pedido = { unitIds, itens, inicio: data(body.inicio), fim: data(body.fim) };
  const sel = selecionarParaApagar(db as any, pedido);
  const total = contarSelecao(sel);
  if (!total) return res.status(400).json({ error: "Nada a apagar com essa escolha." });
  try {
    await copiaAntesDeApagar(`Antes de apagar dados de ${unitIds.map((id) => db.franchises.find((f: any) => f.id === id)?.name || id).join(", ")}`, (req as any).auth?.user?.nome || "Administrador Geral");
  } catch (error: any) {
    return res.status(503).json({ error: `Não foi possível guardar a cópia de segurança antes de apagar; nada foi apagado. ${String(error?.message || "").slice(0, 150)}` });
  }
  // Cópia do que sai, devolvida para a tela baixar (dá para conferir ou restaurar depois).
  const copia: Record<string, any> = { tipo: "gestao-franquias-limpeza-unidade", geradoEm: new Date().toISOString(), pedido, listas: sel.listas, mapas: {} };
  for (const [secao, lista] of Object.entries(sel.listas)) {
    const sai = new Set(lista.map((i: any) => String(i.id)));
    (db as any)[secao] = ((db as any)[secao] || []).filter((i: any) => !sai.has(String(i?.id)));
  }
  for (const [mapa, chaves] of Object.entries(sel.mapas)) {
    copia.mapas[mapa] = {};
    const novo = { ...((db as any)[mapa] || {}) };
    for (const k of chaves) { copia.mapas[mapa][k] = novo[k]; delete novo[k]; }
    (db as any)[mapa] = novo;
  }
  const actor = (req as any).auth?.user;
  const nomes = unitIds.map((id) => db.franchises.find((f: any) => f.id === id)?.name || id).join(", ");
  db.auditLogs.unshift({
    id: `audit_clear_units_${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: "CLEAR_UNIT_DATA",
    key: unitIds.join(","),
    oldValue: `${total} registro(s)`,
    newValue: `Apagado de ${nomes}: ${itens.join(", ")}${pedido.inicio || pedido.fim ? ` (${pedido.inicio || "início"} a ${pedido.fim || "hoje"})` : ""}`,
    user: actor?.nome || actor?.login || "Administrador Geral",
  });
  await saveDatabase(db);
  return res.json({ success: true, apagados: total, copia, state: getFullState(db) });
});

// 6. Manual Entries
function normalizeEntryText(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function manualEntryIdentity(entry: any): string {
  const numericValue = Number(entry?.value);
  const valueKey = Number.isFinite(numericValue) ? numericValue.toFixed(2) : normalizeEntryText(entry?.value);
  return [
    normalizeEntryText(entry?.tenant || "dono"),
    String(entry?.date || "").slice(0, 10),
    // Entrada e saída com a mesma descrição e valor no mesmo dia não são a mesma coisa.
    normalizeEntryText(entry?.type),
    valueKey,
    normalizeEntryText(entry?.desc),
    normalizeEntryText(entry?.turno),
  ].join("|");
}

function applyIntercompanyRule(entry: any): any {
  if (entry?.isIntercompany || entry?.excludedFromDre || entry?.catId === "intercompany") return entry;
  const tenantId = String(entry?.tenant || "dono");
  const businessId = entry?.businessId
    || db.franchises.find((franchise: any) => franchise.id === tenantId)?.businessId
    || (tenantId.startsWith("biz") ? tenantId : undefined);
  const rule = findIntercompanyRule(entry, db.intercompanyRules || [], { tenantId, businessId });
  if (!rule) return entry;
  return {
    ...entry,
    catId: "intercompany",
    catName: "Transferência entre empresas",
    isIntercompany: true,
    excludedFromDre: true,
    intercompanyRuleId: rule.id,
    intercompanyReason: `Regra "${rule.name}"`,
  };
}

function canUserAccessEntryTenant(user: any, tenantId: string): boolean {
  const profile = String(user?.perfil || "").toLowerCase();
  const tenant = String(tenantId || "").trim();
  if (["dono", "equipe"].includes(profile)) return true;
  if (!tenant) return false;
  const userTenant = String(user?.unidade || "").trim();
  if (profile === "admin") {
    if (!userTenant || userTenant === "dono" || userTenant === "equipe") return true;
    // Marca gravada como "biz…" ou pelo código da marca (ex.: "mexicano"): vale para as unidades dela.
    if (userTenant.toLowerCase().startsWith("biz") || (db.businesses || []).some((b: any) => b.id === userTenant)) {
      const unit = db.franchises.find((franchise: any) => franchise.id === tenant);
      return tenant === userTenant || unit?.businessId === userTenant;
    }
    return tenant === userTenant;
  }
  const allowedTenants = userTenant.split(",").map((value) => value.trim()).filter(Boolean);
  return ["franqueado", "operador"].includes(profile) && allowedTenants.includes(tenant);
}

function canUserDeleteEntry(user: any, entry: any): boolean {
  const profile = String(user?.perfil || "").toLowerCase();
  if (profile === "operador") return false;
  return ["dono", "equipe", "admin", "franqueado"].includes(profile)
    && canUserAccessEntryTenant(user, String(entry?.tenant || ""));
}

function validateManualEntriesSync(incomingEntries: any[], user: any, base?: string): { ok: true; entries: any[] } | { ok: false; error: string } {
  if (incomingEntries.length > 5000) return { ok: false, error: "A sincronização excede o limite de lançamentos por operação." };
  const entries = incomingEntries.map((entry) => applyIntercompanyRule(stripSensitiveFields(entry)));
  const unauthorizedEntry = entries.find((entry: any) => !canUserAccessEntryTenant(user, String(entry?.tenant || "dono")));
  if (unauthorizedEntry) return { ok: false, error: "Você não pode alterar lançamentos de uma unidade não autorizada." };

  // Lançamento que já está gravado (mesmo id) nunca é descartado, mesmo parecido com outro
  // (duas despesas iguais no mesmo dia são legítimas). Só o NOVO idêntico a um existente é ignorado.
  const gravados = new Set((db.manualEntries || []).map((entry: any) => String(entry?.id || "")));
  const idsVistos = new Set<string>();
  const seen = new Set<string>(entries.filter((entry: any) => gravados.has(String(entry?.id || ""))).map((entry: any) => manualEntryIdentity(entry)));
  const uniqueEntries = entries.filter((entry: any) => {
    const id = String(entry?.id || "");
    if (id && idsVistos.has(id)) return false;
    if (id) idsVistos.add(id);
    if (id && gravados.has(id)) return true;
    const identity = manualEntryIdentity(entry);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
  // Várias pessoas ao mesmo tempo: o que outra pessoa lançou depois desta tela carregar continua.
  const merged = mesclarSecao("manualEntries", uniqueEntries, base, user);
  const finalIds = new Set(merged.map((entry: any) => String(entry?.id || "")));
  const deletedEntry = db.manualEntries.find((entry: any) => entry?.id && !finalIds.has(String(entry.id)));
  if (deletedEntry && !canUserDeleteEntry(user, deletedEntry)) {
    return { ok: false, error: "Seu nível de acesso não permite excluir este lançamento." };
  }
  return { ok: true, entries: merged };
}

routeBoth("post", "/api/entries", requireSession, async (req: Request, res: ExpressResponse) => {
  const newEntry = req.body;
  if (!newEntry.desc || !newEntry.value || !newEntry.date) {
    return res.status(400).json({ error: "Dados incompletos do lançamento." });
  }

  const authenticatedUser = (req as any).auth?.user;
  const entryTenant = String(newEntry.tenant || "dono");
  if (!canUserAccessEntryTenant(authenticatedUser, entryTenant)) {
    return res.status(403).json({ error: "Você não pode lançar dados nesta unidade." });
  }

  const duplicate = db.manualEntries.find((entry: any) => manualEntryIdentity(entry) === manualEntryIdentity({ ...newEntry, tenant: entryTenant }));
  if (duplicate) {
    return res.json({ success: true, duplicate: true, entry: duplicate, state: getFullState(db) });
  }

  const entry = applyIntercompanyRule({
    id: `m_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ...newEntry,
    tenant: entryTenant,
    created: new Date().toISOString(),
  });

  db.manualEntries.unshift(entry);
  await saveDatabase(db);

  broadcastUpdate("entry_created", { entry, lastUpdated: db.lastUpdated });
  res.json({ success: true, entry, state: getFullState(db) });
});

routeBoth("post", "/api/entries/bulk", requireSession, async (req: Request, res: ExpressResponse) => {
  const { entries } = req.body || {};
  if (!Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: "Lista de lançamentos vazia ou inválida." });
  }

  const authenticatedUser = (req as any).auth?.user;
  const unauthorizedEntry = entries.find((item: any) => !canUserAccessEntryTenant(authenticatedUser, String(item?.tenant || "dono")));
  if (unauthorizedEntry) {
    return res.status(403).json({ error: "Você não pode importar dados para uma unidade não autorizada." });
  }

  const createdEntries: any[] = [];
  const duplicateEntries: any[] = [];
  const knownKeys = new Set(db.manualEntries.map((entry: any) => manualEntryIdentity(entry)));
  const now = Date.now();

  entries.forEach((item, index) => {
    if (item.desc && item.value !== undefined && item.value !== null && item.value !== "" && item.date) {
      const candidate = applyIntercompanyRule({ ...item, tenant: item.tenant || "dono" });
      const identity = manualEntryIdentity(candidate);
      if (knownKeys.has(identity)) {
        duplicateEntries.push(item);
        return;
      }
      const entry = {
        id: `m_${now}_${index}_${Math.random().toString(36).substring(2, 6)}`,
        ...candidate,
        created: new Date().toISOString(),
      };
      createdEntries.push(entry);
      knownKeys.add(identity);
      db.manualEntries.unshift(entry);
    }
  });

  if (createdEntries.length) await saveDatabase(db);

  broadcastUpdate("entries_bulk_created", { entries: createdEntries, lastUpdated: db.lastUpdated });
  res.json({
    success: true,
    count: createdEntries.length,
    duplicateCount: duplicateEntries.length,
    entries: createdEntries,
    state: getFullState(db),
  });
});

routeBoth("delete", "/api/entries/:id", requireSession, async (req: Request, res: ExpressResponse) => {
  const { id } = req.params;
  const entry = db.manualEntries.find((candidate: any) => candidate.id === id);
  if (!entry) return res.status(404).json({ error: "Lançamento não encontrado." });
  if (!canUserDeleteEntry((req as any).auth?.user, entry)) {
    return res.status(403).json({ error: "Seu nível de acesso não permite excluir este lançamento." });
  }
  db.manualEntries = db.manualEntries.filter((e) => e.id !== id);
  await saveDatabase(db);

  broadcastUpdate("entry_deleted", { id, lastUpdated: db.lastUpdated });
  res.json({ success: true, id, state: getFullState(db) });
});

// ── Consulta pública de CNPJ (BrasilAPI / Receita Federal) ───────────────
routeBoth("get", "/api/cnpj/:cnpj", requireSession, async (req: Request, res: ExpressResponse) => {
  const cnpj = String(req.params.cnpj || "").replace(/\D/g, "");
  if (cnpj.length !== 14) return res.status(400).json({ error: "CNPJ inválido." });
  try {
    const resp = await fetch(`${process.env.CNPJ_API_BASE_URL || "https://brasilapi.com.br/api/cnpj/v1"}/${cnpj}`);
    if (resp.status === 404) return res.status(404).json({ error: "CNPJ não encontrado na Receita Federal." });
    if (!resp.ok) return res.status(502).json({ error: "Consulta de CNPJ indisponível. Tente de novo em instantes." });
    const d: any = await resp.json();
    const endereco = [d.descricao_tipo_de_logradouro, d.logradouro, d.numero, d.complemento, d.bairro].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    return res.json({
      razaoSocial: d.razao_social || "",
      nomeFantasia: d.nome_fantasia || "",
      cep: d.cep ? String(d.cep).replace(/^(\d{5})(\d{3})$/, "$1-$2") : "",
      endereco,
      cidade: d.municipio || "",
      uf: d.uf || "",
      email: d.email || "",
      telefone: d.ddd_telefone_1 || "",
    });
  } catch (err: any) {
    console.error("Erro ao consultar CNPJ:", err?.message);
    return res.status(502).json({ error: "Falha ao consultar o CNPJ." });
  }
});

function focusBase() {
  if (process.env.FOCUS_NFE_BASE_URL) return process.env.FOCUS_NFE_BASE_URL;
  return (process.env.FOCUS_NFE_AMBIENTE || db.systemSettings?.nfeApiAmbiente || "homologacao") === "producao"
    ? "https://api.focusnfe.com.br"
    : "https://homologacao.focusnfe.com.br";
}

function focusAuth(token: string) {
  return { Authorization: `Basic ${Buffer.from(`${token}:`).toString("base64")}` };
}

// ── NF-e recebidas (emitidas contra o CNPJ) via Focus NFe ─────────────────
// A Focus baixa as notas da SEFAZ (Distribuição DF-e) com o certificado A1
// da empresa cadastrada lá; aqui só listamos o que já foi capturado.
routeBoth("get", "/api/nfe/buscar", requireSession, async (req: Request, res: ExpressResponse) => {
  const { cnpj, versao } = req.query as Record<string, string>;
  const token = nfeToken();
  if (!token) {
    return res.status(400).json({ error: "Token da API NF-e não configurado. Acesse Configurações → Integração NF-e." });
  }
  const cnpjLimpo = String(cnpj || "").replace(/\D/g, "");
  if (cnpjLimpo.length !== 14) return res.status(400).json({ error: "CNPJ inválido." });

  const v = versao ? `&versao=${encodeURIComponent(versao)}` : "";
  try {
    const resp = await fetch(`${focusBase()}/v2/nfes_recebidas?cnpj=${cnpjLimpo}${v}`, { headers: focusAuth(token) });
    const text = await resp.text();
    let data: any;
    try { data = JSON.parse(text); } catch { data = { error: text.slice(0, 200) }; }
    if (!resp.ok) {
      const msg = data?.mensagem || data?.error || "A API de NF-e recusou a consulta.";
      return res.status(resp.status).json({ error: `${msg} (verifique se o CNPJ ${cnpjLimpo} está cadastrado na Focus NFe com o certificado digital).` });
    }
    return res.json({ notas: Array.isArray(data) ? data : [], ultimaVersao: resp.headers.get("x-max-version") || null });
  } catch (err: any) {
    console.error("Erro ao buscar NF-e na API externa:", err?.message);
    return res.status(502).json({ error: "Falha ao conectar com a API de NF-e." });
  }
});

// ── XML completo de uma NF-e recebida ─────────────────────────────────────
routeBoth("get", "/api/nfe/xml", requireSession, async (req: Request, res: ExpressResponse) => {
  const chave = String((req.query as any).chave || "").replace(/\D/g, "");
  const token = nfeToken();
  if (!token) return res.status(400).json({ error: "Token da API NF-e não configurado." });
  if (chave.length !== 44) return res.status(400).json({ error: "Chave de acesso inválida." });
  try {
    const resp = await fetch(`${focusBase()}/v2/nfes_recebidas/${chave}.xml`, { headers: focusAuth(token) });
    if (!resp.ok) return res.status(resp.status).json({ error: "XML ainda não disponível para esta nota." });
    return res.json({ xml: await resp.text() });
  } catch (err: any) {
    console.error("Erro ao baixar XML:", err?.message);
    return res.status(502).json({ error: "Falha ao baixar o XML." });
  }
});

// ── Testar a integração: token, ambiente e cada CNPJ das unidades ─────────
routeBoth("get", "/api/nfe/testar", requireSession, async (req: Request, res: ExpressResponse) => {
  const token = nfeToken();
  const ambiente = process.env.FOCUS_NFE_AMBIENTE || db.systemSettings?.nfeApiAmbiente || "homologacao";
  const cnpjs = String((req.query as any).cnpjs || "").split(",").map((c) => c.replace(/\D/g, "")).filter((c) => c.length === 14).slice(0, 50);
  if (!token) return res.json({ tokenConfigurado: false, ambiente, resultados: [] });
  const resultados = [];
  for (const cnpj of cnpjs) {
    try {
      const resp = await fetch(`${focusBase()}/v2/nfes_recebidas?cnpj=${cnpj}`, { headers: focusAuth(token) });
      const text = await resp.text();
      let data: any; try { data = JSON.parse(text); } catch { data = {}; }
      resultados.push({
        cnpj,
        ok: resp.ok,
        status: resp.status,
        notas: Array.isArray(data) ? data.length : 0,
        mensagem: resp.ok
          ? "Conectado: a Focus está capturando as notas deste CNPJ."
          : resp.status === 401 || resp.status === 403
            ? "Token recusado pela Focus NFe. Confira o token e o ambiente (Produção x Homologação)."
            : `${data?.mensagem || "A Focus não encontrou este CNPJ"}. Cadastre a empresa na Focus com o certificado digital A1.`,
      });
    } catch (err: any) {
      resultados.push({ cnpj, ok: false, status: 0, notas: 0, mensagem: "Não foi possível conectar à Focus NFe." });
    }
  }
  return res.json({ tokenConfigurado: true, ambiente, resultados });
});

// ── Receita Federal direta (gratuita): certificado A1 por unidade ─────────
/** Só acrescenta certificados que o servidor não tem; nunca apaga nem troca. */
function restaurarCofreCertificados(vault: unknown) {
  const key = sefaz.chaveCertificados();
  if (!key) return;
  const certs = sefaz.decifrar<Record<string, NfeCertRecord>>(vault, key);
  if (!certs) return;
  db.nfeCertificados = db.nfeCertificados || {};
  for (const [unitId, cert] of Object.entries(certs)) {
    if (!db.nfeCertificados[unitId] && cert?.enc) db.nfeCertificados[unitId] = cert;
  }
}

const podeConfigurarNfe = (req: Request) => ["dono", "equipe", "admin"].includes(String((req as any).auth?.user?.perfil || "").toLowerCase());

/** Administradores gerem todas as lojas; o franqueado só as lojas vinculadas ao próprio login. */
function podeGerirUnidade(req: Request, unitId: string): boolean {
  if (podeConfigurarNfe(req)) return true;
  const user = (req as any).auth?.user;
  if (String(user?.perfil || "").toLowerCase() !== "franqueado") return false;
  return String(user?.unidade || "").split(",").map((v) => v.trim()).filter(Boolean).includes(unitId);
}
const sefazUrl = () => process.env.SEFAZ_DIST_URL
  || ((process.env.FOCUS_NFE_AMBIENTE || db.systemSettings?.nfeApiAmbiente || "producao") === "homologacao" ? sefaz.SEFAZ_DIST_URLS.homologacao : sefaz.SEFAZ_DIST_URLS.producao);
const sefazTpAmb = (): "1" | "2" => ((db.systemSettings?.nfeApiAmbiente || "producao") === "homologacao" ? "2" : "1");
const ESPERA_RECEITA_MS = 60 * 60 * 1000;

/** Filiais (mesma raiz de 8 dígitos) podem usar o certificado da matriz: consulta o CNPJ da unidade. */
function cnpjConsulta(cert: NfeCertRecord, unit: any): string {
  const daUnidade = String(unit?.fiscal?.cnpj || "").replace(/\D/g, "");
  return daUnidade.length === 14 && daUnidade.slice(0, 8) === cert.cnpj.slice(0, 8) ? daUnidade : cert.cnpj;
}

/**
 * Certificado trocado ou removido não some: fica guardado (ainda cifrado, nunca enviado ao navegador)
 * para poder voltar. Guarda os 5 mais recentes de cada unidade.
 */
function guardarCertificadoAnterior(unitId: string, cert: NfeCertRecord, motivo: "removido" | "substituido") {
  const todos: Record<string, any[]> = (db as any).nfeCertificadosAnteriores || {};
  todos[unitId] = [{ ...cert, motivo, guardadoEm: new Date().toISOString() }, ...(todos[unitId] || [])].slice(0, 5);
  (db as any).nfeCertificadosAnteriores = todos;
}

function resumoCertificados() {
  return Object.fromEntries(Object.entries(db.nfeCertificados || {}).map(([unitId, c]) => [unitId, {
    cnpj: c.cnpj, titular: c.titular, validade: c.validade, enviadoEm: c.enviadoEm,    ultNSU: c.ultNSU || "0", proximaConsulta: c.proximaConsulta || 0, ultimaMensagem: c.ultimaMensagem || "", ultimaConsulta: c.ultimaConsulta || "",
  }]));
}

routeBoth("post", "/api/nfe/sefaz/status", requireSession, (req: Request, res: ExpressResponse) => {
  if (req.body?.vault) restaurarCofreCertificados(req.body.vault);
  const todos = resumoCertificados();
  res.json({
    certificadoGuardadoComSeguranca: Boolean(sefaz.chaveCertificados()),
    armazenamentoPermanente: HAS_DURABLE_BLOB,
    certificados: podeConfigurarNfe(req) ? todos : Object.fromEntries(Object.entries(todos).filter(([unitId]) => podeGerirUnidade(req, unitId))),
  });
});

routeBoth("post", "/api/nfe/certificado", requireSession, async (req: Request, res: ExpressResponse) => {
  const { unitId, pfxBase64, senha } = req.body || {};
  if (!podeGerirUnidade(req, String(unitId || ""))) return res.status(403).json({ error: "Você só pode enviar o certificado da sua própria loja." });
  const unit = (db.franchises || []).find((f: any) => f.id === unitId);
  if (!unit) return res.status(400).json({ error: "Unidade não encontrada." });
  const pfx = Buffer.from(String(pfxBase64 || ""), "base64");
  if (!pfx.length) return res.status(400).json({ error: "Envie o arquivo .pfx do certificado A1." });
  if (pfx.length > 400_000) return res.status(400).json({ error: "O arquivo é grande demais para ser um certificado A1 (.pfx)." });
  let info: sefaz.CertificadoInfo;
  let senhaUsada = String(senha || "");
  try {
    try { info = sefaz.lerCertificado(pfx, senhaUsada); }
    catch (primeiro) {
      // Senha copiada com espaço sobrando no começo ou no fim: tenta sem o espaço.
      if (senhaUsada !== senhaUsada.trim() && senhaUsada.trim()) { senhaUsada = senhaUsada.trim(); info = sefaz.lerCertificado(pfx, senhaUsada); } else throw primeiro;
    }
  } catch (err: any) {
    (res.locals as any).detalheErro = `arquivo de ${pfx.length} bytes · ${err?.detalhe || err?.message || ""}`;
    return res.status(400).json({ error: err.message });
  }
  if (info.validade && Date.parse(info.validade) < Date.now()) return res.status(400).json({ error: `Certificado vencido em ${new Date(info.validade).toLocaleDateString("pt-BR")}.` });
  const cnpjUnidade = String(unit.fiscal?.cnpj || "").replace(/\D/g, "");
  const cnpj = info.cnpj || cnpjUnidade;
  // Unidade sem CNPJ cadastrado: usa o CNPJ do certificado (só preenche o que estava vazio).
  if (!cnpjUnidade && info.cnpj) unit.fiscal = { ...(unit.fiscal || {}), cnpj: info.cnpj };
  if (!cnpj) return res.status(400).json({ error: "Cadastre o CNPJ da unidade antes de enviar o certificado." });
  const aviso = info.cnpj && cnpjUnidade && info.cnpj.slice(0, 8) !== cnpjUnidade.slice(0, 8)
    ? `Atenção: o certificado é de outra empresa (CNPJ ${info.cnpj}), diferente da unidade (${cnpjUnidade}). A Receita só libera notas da mesma empresa: envie o certificado do CNPJ desta unidade.`
    : info.cnpj && cnpjUnidade && info.cnpj !== cnpjUnidade
      ? `Certificado da matriz (${info.cnpj}) usado para a filial ${cnpjUnidade}: as notas da filial serão buscadas com ele.`
      : "";
  db.nfeCertificados = db.nfeCertificados || {};
  if (db.nfeCertificados[unitId]) guardarCertificadoAnterior(unitId, db.nfeCertificados[unitId], "substituido");
  db.nfeCertificados[unitId] = {
    cnpj,
    titular: info.titular,
    validade: info.validade,
    enviadoEm: new Date().toISOString(),
    enviadoPor: (req as any).auth?.user?.nome || "Administrador",
    enc: guardarSegredoCert({ pfx: pfx.toString("base64"), senha: senhaUsada }),
    ultNSU: "0",
  };
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "NFE_CERTIFICADO", key: unitId, oldValue: null, newValue: `Certificado de ${info.titular} (validade ${info.validade})`, user: (req as any).auth?.user?.nome || "Administrador" });
  await saveDatabase(db);
  res.json({ success: true, aviso, certificados: resumoCertificados(), state: getFullState(db) });
});

routeBoth("delete", "/api/nfe/certificado/:unitId", requireSession, async (req: Request, res: ExpressResponse) => {
  if (!podeGerirUnidade(req, req.params.unitId)) return res.status(403).json({ error: "Você só pode remover o certificado da sua própria loja." });
  const anterior = db.nfeCertificados?.[req.params.unitId];
  if (anterior) {
    guardarCertificadoAnterior(req.params.unitId, anterior, "removido");
    delete db.nfeCertificados![req.params.unitId];
    db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "NFE_CERTIFICADO_REMOVIDO", key: req.params.unitId, oldValue: `Certificado de ${anterior.titular} (validade ${anterior.validade})`, newValue: null, user: (req as any).auth?.user?.nome || "Administrador" });
  }
  await saveDatabase(db);
  res.json({ success: true, certificados: resumoCertificados(), state: getFullState(db) });
});

/** Dados fiscais de uma loja (CNPJ etc.): o franqueado preenche os da própria loja. */
routeBoth("post", "/api/nfe/unidade-fiscal", requireSession, async (req: Request, res: ExpressResponse) => {
  const { unitId, fiscal } = req.body || {};
  if (!podeGerirUnidade(req, String(unitId || ""))) return res.status(403).json({ error: "Você só pode alterar os dados da sua própria loja." });
  const idx = (db.franchises || []).findIndex((f: any) => f.id === unitId);
  if (idx < 0) return res.status(400).json({ error: "Unidade não encontrada." });
  const permitidos = ["cnpj", "razaoSocial", "inscricaoEstadual", "inscricaoMunicipal", "regimeTributario", "cep", "emailXml"];
  const limpo = Object.fromEntries(permitidos.filter((k) => fiscal?.[k] !== undefined).map((k) => [k, String(fiscal[k]).slice(0, 200)]));
  if (limpo.cnpj !== undefined) {
    const d = limpo.cnpj.replace(/\D/g, "");
    if (d && !cnpjValido(d)) return res.status(400).json({ error: "CNPJ inválido. Confira os números." });
    limpo.cnpj = d ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "";
  }
  const unit = db.franchises[idx];
  db.franchises[idx] = { ...unit, fiscal: { ...(unit.fiscal || {}), ...limpo } };
  db.auditLogs.unshift({ id: `audit_${Date.now()}`, timestamp: new Date().toISOString(), action: "UNIDADE_FISCAL", key: unitId, oldValue: unit.fiscal?.cnpj || null, newValue: limpo.cnpj ?? "dados fiscais", user: (req as any).auth?.user?.nome || "Usuário" });
  db.lastUpdated = new Date().toISOString();
  await saveDatabase(db);
  res.json({ success: true, state: getFullState(db) });
});

/** Busca na Receita as notas novas de cada unidade com certificado, respeitando a pausa exigida. */
routeBoth("post", "/api/nfe/sefaz/sincronizar", requireSession, async (req: Request, res: ExpressResponse) => {
  if (req.body?.vault) restaurarCofreCertificados(req.body.vault);
  const usuario = (req as any).auth?.user;
  const pedidas: string[] = (Array.isArray(req.body?.unitIds) ? req.body.unitIds : Object.keys(db.nfeCertificados || {}))
    .filter((unitId: string) => canUserAccessEntryTenant(usuario, unitId));
  const notas: any[] = [];
  const cancelamentos: string[] = [];
  const unidades: any[] = [];
  for (const unitId of pedidas) {
    const cert = db.nfeCertificados?.[unitId];
    const unit = (db.franchises || []).find((f: any) => f.id === unitId);
    if (!cert || !unit) continue;
    // A Receita bloqueia o CNPJ (656) se consultado antes da pausa: nunca pular.
    if (cert.proximaConsulta && Date.now() < cert.proximaConsulta) {
      unidades.push({ unitId, ok: true, novas: 0, mensagem: `Aguardando a pausa da Receita: próxima consulta às ${new Date(cert.proximaConsulta).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.` });
      continue;
    }
    const segredo = abrirSegredoCert(cert.enc);
    if (!segredo) {
      unidades.push({ unitId, ok: false, novas: 0, mensagem: "Não foi possível abrir o certificado guardado. Envie o certificado de novo." });
      continue;
    }
    const pfx = Buffer.from(segredo.pfx, "base64");
    let novas = 0;
    let mensagem = "";
    let ok = true;
    try {
      for (let rodada = 0; rodada < 10; rodada++) {
        const corpo = sefaz.montarPedido({ tpAmb: sefazTpAmb(), cUF: sefaz.ufCode(unit.state), cnpj: cnpjConsulta(cert, unit), ultNSU: cert.ultNSU || "0" });
        const resp = sefaz.lerResposta(await sefaz.enviarPedido(sefazUrl(), corpo, pfx, segredo.senha), cnpjConsulta(cert, unit));
        mensagem = sefaz.explicarStatus(resp.cStat, resp.xMotivo);
        if (resp.cStat === "138") {
          notas.push(...resp.notas.map((n) => ({ ...n, unitId })));
          cancelamentos.push(...resp.cancelamentos);
          novas += resp.notas.length;
          if (resp.ultNSU) cert.ultNSU = resp.ultNSU;
          if (!resp.maxNSU || Number(cert.ultNSU) >= Number(resp.maxNSU)) { cert.proximaConsulta = Date.now() + ESPERA_RECEITA_MS; break; }
          continue;
        }
        if (resp.ultNSU) cert.ultNSU = resp.ultNSU;
        cert.proximaConsulta = Date.now() + ESPERA_RECEITA_MS;
        ok = resp.cStat === "137";
        break;
      }
    } catch (err: any) {
      ok = false;
      mensagem = `Falha ao falar com a Receita: ${err?.message || "erro"}`;
      const u = (req as any).auth?.user;
      registrarErro({ origem: "servidor", rota: "POST /api/nfe/sefaz/sincronizar", status: 502, mensagem, detalhe: `unidade ${unitId} · ${err?.code || ""} ${err?.stack ? String(err.stack).split("\n").slice(0, 3).join(" | ") : ""}`, usuario: u?.nome || u?.login, perfil: u?.perfil, unidade: unitId });
    }
    cert.ultimaMensagem = mensagem;
    cert.ultimaConsulta = new Date().toISOString();
    unidades.push({ unitId, ok, novas, mensagem });
  }
  const resultado = incorporarNotasDaReceita(notas, cancelamentos, (req as any).auth?.user?.nome || "Receita Federal");
  await saveDatabase(db);
  res.json({ ...resultado, unidades, certificados: resumoCertificados(), state: getFullState(db) });
});

/**
 * Grava no servidor as notas trazidas da Receita (a Receita entrega cada
 * documento uma vez só) ignorando duplicadas, e marca as canceladas.
 */
function incorporarNotasDaReceita(itens: any[], cancelamentos: string[], autor: string) {
  const lista: any[] = Array.isArray(db.notasFiscais) ? [...db.notasFiscais] : [];
  let novas = 0;
  let duplicadas = 0;
  for (const item of itens) {
    const nota: any = mapRecebida(item, item.unitId, autor);
    if (!nota) continue;
    if (item.xml) {
      nota.xmlRaw = item.xml;
      const venc = Array.from(String(item.xml).matchAll(/<dVenc>([^<]+)<\/dVenc>/g)).map((m) => m[1]).sort()[0];
      if (venc) nota.vencimento = venc;
    }
    const existente = lista.findIndex((n) => isMesmaNota(n, nota));
    if (existente >= 0) {
      // Resumo que já existia e agora chegou completo: só acrescenta o XML.
      if (nota.xmlRaw && !lista[existente].xmlRaw) lista[existente] = { ...lista[existente], xmlRaw: nota.xmlRaw, vencimento: lista[existente].vencimento || nota.vencimento };
      else duplicadas++;
      continue;
    }
    lista.unshift(nota);
    novas++;
  }
  let canceladas = 0;
  for (const chave of cancelamentos) {
    const i = lista.findIndex((n) => String(n.chaveAcesso || "") === chave);
    if (i < 0) continue;
    const n = lista[i];
    canceladas++;
    lista[i] = n.status === "importada"
      ? { ...n, validaNaReceita: false, motivosInvalida: ["Cancelada na Receita depois de enviada a Contas a Pagar: confira a conta"] }
      : { ...n, status: "rejeitada", validaNaReceita: false, motivosInvalida: ["Cancelada na Receita Federal"] };
  }
  db.notasFiscais = lista;
  db.lastUpdated = new Date().toISOString();
  return { novas, duplicadas, canceladas };
}

/** Consulta uma chave de acesso com o certificado de cada unidade até achar o destinatário. */
routeBoth("get", "/api/nfe/sefaz/chave", requireSession, async (req: Request, res: ExpressResponse) => {
  const chave = String((req.query as any).chave || "").replace(/\D/g, "");
  if (chave.length !== 44) return res.status(400).json({ error: "A chave tem 44 números." });
  const certs = Object.entries(db.nfeCertificados || {});
  if (!certs.length) return res.status(400).json({ error: "Envie o certificado digital de pelo menos uma unidade (aba Configurar)." });
  let ultimaMensagem = "";
  for (const [unitId, cert] of certs) {
    const segredo = abrirSegredoCert(cert.enc);
    const unit = (db.franchises || []).find((f: any) => f.id === unitId);
    if (!segredo || !unit) continue;
    try {
      const corpo = sefaz.montarPedido({ tpAmb: sefazTpAmb(), cUF: sefaz.ufCode(unit.state), cnpj: cnpjConsulta(cert, unit), chave });
      const resp = sefaz.lerResposta(await sefaz.enviarPedido(sefazUrl(), corpo, Buffer.from(segredo.pfx, "base64"), segredo.senha), cnpjConsulta(cert, unit));
      ultimaMensagem = sefaz.explicarStatus(resp.cStat, resp.xMotivo);
      if (resp.cStat === "138" && resp.notas.length) {
        return res.json({ encontrada: true, nota: { ...resp.notas[0], unitId }, cancelada: resp.cancelamentos.includes(chave) });
      }
    } catch (err: any) {
      ultimaMensagem = `Falha ao falar com a Receita: ${err?.message || "erro"}`;
    }
  }
  res.json({ encontrada: false, mensagem: ultimaMensagem || "Nota não encontrada para os CNPJs com certificado." });
});

// ── Validar chave de acesso de NF-e via Focus NFe ─────────────────────────
routeBoth("get", "/api/nfe/validar", requireSession, async (req: Request, res: ExpressResponse) => {
  const { chave } = req.query as Record<string, string>;
  const token = nfeToken();

  if (!token) {
    return res.status(400).json({ error: "Token da API NF-e não configurado." });
  }
  if (!chave || chave.replace(/\D/g, "").length !== 44) {
    return res.status(400).json({ error: "Chave de acesso inválida (deve ter 44 dígitos)." });
  }

  const url = `${focusBase()}/v2/nfes_recebidas/${chave.replace(/\D/g, "")}.json`;

  try {
    const resp = await fetch(url, { headers: focusAuth(token) });
    const data: any = await resp.json().catch(() => ({}));
    // 200 = nota existe na SEFAZ; situação "cancelada" a torna inválida.
    const situacao = String(data?.situacao || data?.status || "").toLowerCase();
    const valida = resp.status === 200 && !situacao.includes("cancel") && !situacao.includes("deneg");
    return res.json({ valida, status: resp.status, data });
  } catch (err: any) {
    console.error("Erro ao validar NF-e:", err?.message);
    return res.status(502).json({ error: "Falha ao conectar com a API de NF-e." });
  }
});

// ── Telegram Bot ─────────────────────────────────────────────────────────
routeBoth("post", "/api/telegram/send", requireSession, async (req: Request, res: ExpressResponse) => {
  const { botToken, chatId, message } = req.body as { botToken?: string; chatId?: string; message?: string };
  const token = botToken || db.telegramConfig?.botToken;
  if (!token) return res.status(400).json({ error: "Token do bot não configurado." });
  const targetChatId = chatId || (db.telegramConfig?.assinantes && db.telegramConfig.assinantes[0]);
  if (!targetChatId) return res.status(400).json({ error: "Nenhum chat ID disponível." });
  const text = message || "✅ Conexão com o Sistema de Franquias estabelecida com sucesso!";
  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: targetChatId, text, parse_mode: "HTML" }),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) return res.status(400).json({ error: data?.description || "Falha ao enviar mensagem." });
    return res.json({ ok: true });
  } catch (err: any) {
    return res.status(502).json({ error: `Falha ao conectar com Telegram: ${err?.message || "erro"}` });
  }
});

routeBoth("post", "/api/telegram/broadcast", requireSession, async (req: Request, res: ExpressResponse) => {
  const { message } = req.body as { message?: string };
  const token = db.telegramConfig?.botToken;
  if (!token || !db.telegramConfig?.enabled) return res.status(400).json({ error: "Telegram não configurado ou desativado." });
  const assinantes: string[] = db.telegramConfig?.assinantes || [];
  if (!assinantes.length) return res.json({ enviados: 0 });
  let enviados = 0;
  for (const chatId of assinantes) {
    try {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: message || "📢 Notificação do sistema.", parse_mode: "HTML" }),
      });
      enviados++;
    } catch { /* ignora erros individuais */ }
  }
  return res.json({ enviados });
});

// ── 2FA / TOTP ────────────────────────────────────────────────────────────
// Antes: a chave saía de Math.random, ia para um site externo de QR e nada era gravado (a tela dizia
// "ativado" sem proteger). Agora: chave com criptografia segura, guardada cifrada, e o login passa a pedir o código.
const PRAZO_ATIVACAO_2FA_MS = 15 * 60 * 1000;
routeBoth("get", "/api/2fa/status", requireSession, (req: Request, res: ExpressResponse) => {
  const uid = (req as any).auth?.userId;
  res.json({ has2FA: Boolean(uid && db.mfaSecrets?.[uid]) });
});

routeBoth("post", "/api/2fa/setup", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const user = (req as any).auth?.user;
  if (db.mfaSecrets?.[user.id]) return res.status(409).json({ error: "O 2FA já está ativo nesta conta." });
  const secret = createTotpSecret();
  // Guardada cifrada até a pessoa confirmar com o primeiro código (nunca vai ao navegador depois disto).
  (db as any).mfaPendentes = { ...((db as any).mfaPendentes || {}), [user.id]: { enc: encryptSecret(secret), ate: Date.now() + PRAZO_ATIVACAO_2FA_MS } };
  await saveDatabase(db);
  // Sem QR de site externo (ele veria a chave): o link otpauth abre direto o app autenticador no celular.
  return res.json({ secret, uri: totpUri(secret, user.login || user.email || user.id), qr: "" });
});

routeBoth("post", "/api/2fa/verify", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const user = (req as any).auth?.user;
  const code = String(req.body?.token || "").replace(/\D/g, "");
  const k = `mfa:${user.id}`;
  const f = resetAttempts.get(k);
  if (f && f.resetAt > Date.now() && f.count >= LIMITE_FALHAS_MFA) return res.status(429).json({ ok: false, error: "Muitos códigos errados. Aguarde 15 minutos." });
  const pendente = (db as any).mfaPendentes?.[user.id];
  const secret = pendente && pendente.ate > Date.now() ? decryptSecret(pendente.enc) : null;
  if (!secret) return res.status(400).json({ ok: false, error: "A ativação expirou. Clique em Ativar 2FA de novo." });
  if (!/^\d{6}$/.test(code) || !verifyTotp(secret, code)) { limiteRedefinicao(k, LIMITE_FALHAS_MFA); return res.json({ ok: false }); }
  resetAttempts.delete(k);
  db.mfaSecrets = { ...(db.mfaSecrets || {}), [user.id]: encryptSecret(secret) };
  const { [user.id]: _usado, ...resto } = (db as any).mfaPendentes || {}; void _usado;
  (db as any).mfaPendentes = resto;
  db.accessUpdatedAt = Date.now();
  db.auditLogs.unshift({ id: `audit_2fa_${Date.now()}`, timestamp: new Date().toISOString(), action: "MFA_ATIVADO", key: user.id, oldValue: null, newValue: "Verificação em 2 etapas ativada", user: user.nome || user.login });
  await saveDatabase(db);
  return res.json({ ok: true, state: getFullState(db) });
});

routeBoth("post", "/api/2fa/disable", requireSession, requireOwnerRole, async (req: Request, res: ExpressResponse) => {
  const user = (req as any).auth?.user;
  const code = String(req.body?.token || "").replace(/\D/g, "");
  const k = `mfa:${user.id}`;
  const f = resetAttempts.get(k);
  if (f && f.resetAt > Date.now() && f.count >= LIMITE_FALHAS_MFA) return res.status(429).json({ ok: false, error: "Muitos códigos errados. Aguarde 15 minutos." });
  const atual = db.mfaSecrets?.[user.id] ? decryptSecret(db.mfaSecrets[user.id]) : null;
  if (!atual) return res.json({ ok: true, state: getFullState(db) });
  // Desligar exige o código atual: quem pegou só a sessão aberta não consegue tirar a proteção.
  if (!/^\d{6}$/.test(code) || !verifyTotp(atual, code)) { limiteRedefinicao(k, LIMITE_FALHAS_MFA); return res.json({ ok: false }); }
  resetAttempts.delete(k);
  const { [user.id]: _antigo, ...resto } = db.mfaSecrets || {}; void _antigo;
  db.mfaSecrets = resto;
  db.accessUpdatedAt = Date.now();
  db.auditLogs.unshift({ id: `audit_2fa_${Date.now()}`, timestamp: new Date().toISOString(), action: "MFA_DESATIVADO", key: user.id, oldValue: "Verificação em 2 etapas ativa", newValue: null, user: user.nome || user.login });
  await saveDatabase(db);
  return res.json({ ok: true, state: getFullState(db) });
});

// Resilient 404 handler for unmatched API routes
app.use((req, res, next) => {
  if (req.path.startsWith("/api")) {
    return res.status(404).json({ error: "Endpoint não encontrado." });
  }
  next();
});

app.use((error: any, _req: Request, res: ExpressResponse, next: any) => {
  if (res.headersSent) return next(error);
  console.error("Erro interno não tratado", { name: error?.name, message: error?.message });
  (res.locals as any).detalheErro = `${error?.name || "Erro"}: ${error?.message || ""} ${error?.stack ? String(error.stack).split("\n").slice(1, 4).join(" | ") : ""}`;
  // Monitoramento: erro inesperado do servidor (no máximo 1 aviso por rota a cada hora).
  void alertarAdministrador(`erro500:${_req.method}:${_req.path}`, "Erro inesperado no servidor", `${_req.method} ${_req.path}: ${String(error?.message || error?.name || "erro").slice(0, 160)}. Os detalhes estão no Log de Erros.`, 60 * 60 * 1000);
  return res.status(500).json({ error: "Não foi possível concluir a operação." });
});

export { app, db, saveDatabase, loadDatabase, avisarTelegram as avisarTelegramParaTeste, avisarWhatsApp as avisarWhatsAppParaTeste };
export default app;
