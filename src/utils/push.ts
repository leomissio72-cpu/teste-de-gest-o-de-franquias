/** Notificações push neste navegador/aparelho (service worker + inscrição no servidor). */
export const pushSuportado = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** iPhone/iPad só recebem push com o sistema instalado na tela de início (iOS 16.4+). */
export const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const instaladoComoApp = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;

export async function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try { return await navigator.serviceWorker.register("/sw.js", { scope: "/" }); } catch { return null; }
}

function chaveParaBytes(base64: string): Uint8Array {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (!pushSuportado()) return null;
  const reg = (await navigator.serviceWorker.getRegistration("/")) || (await registrarServiceWorker());
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Pede permissão e inscreve este aparelho com a chave pública do servidor. */
export async function inscreverAparelho(chavePublica: string): Promise<PushSubscription> {
  if (!pushSuportado()) throw new Error("Este navegador não recebe notificações. Use o Chrome, Edge, Firefox ou, no iPhone, instale o sistema na tela de início.");
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") throw new Error("As notificações foram bloqueadas. Libere nas configurações do navegador (cadeado ao lado do endereço) e tente de novo.");
  const reg = (await registrarServiceWorker()) || (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;
  const existente = await reg.pushManager.getSubscription();
  if (existente) {
    // Se a chave do servidor mudou, refaz a inscrição.
    const atual = existente.options?.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(existente.options.applicationServerKey as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
    if (!atual || atual === chavePublica.replace(/=+$/, "")) return existente;
    await existente.unsubscribe();
  }
  try {
    return await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chavePublica) as BufferSource });
  } catch (e: any) {
    throw new Error(`O navegador não conseguiu se inscrever no serviço de notificações (${e?.message || e}). Confira se não está em janela anônima e se o navegador está atualizado; no iPhone, abra pelo ícone da tela de início.`);
  }
}

export function nomeDoAparelho(): string {
  const ua = navigator.userAgent;
  const sistema = /android/i.test(ua) ? "Android" : /iphone|ipad/i.test(ua) ? "iPhone/iPad" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "Aparelho";
  const nav = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "navegador";
  return `${sistema} · ${nav}`;
}
