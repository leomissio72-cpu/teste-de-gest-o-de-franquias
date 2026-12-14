import webpush from "web-push";
import { decryptSecret, encryptSecret } from "./serverSecurity.ts";

/**
 * Notificações push (Web Push). As chaves VAPID vêm de VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY na Vercel;
 * sem elas, o sistema cria um par e guarda a chave privada cifrada no banco.
 */
export interface InscricaoPush {
  id: string;
  userId: string;
  perfil: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  tipos: string[];
  aparelho?: string;
  criadoEm: string;
  ultimoEnvio?: string;
}
export interface ChavesGuardadas { publica: string; privadaCifrada: string }

export function chavesVapid(guardadas: ChavesGuardadas | undefined): { publica: string; privada: string; novas?: ChavesGuardadas } {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publica: process.env.VAPID_PUBLIC_KEY, privada: process.env.VAPID_PRIVATE_KEY };
  const privada = guardadas ? decryptSecret(guardadas.privadaCifrada) : null;
  if (guardadas && privada) return { publica: guardadas.publica, privada };
  const k = webpush.generateVAPIDKeys();
  return { publica: k.publicKey, privada: k.privateKey, novas: { publica: k.publicKey, privadaCifrada: encryptSecret(k.privateKey) } };
}

/** Envia para uma inscrição. "gone" = o aparelho saiu (a inscrição deve ser apagada). */
export async function enviarPush(inscricao: InscricaoPush, chaves: { publica: string; privada: string }, aviso: { titulo: string; corpo: string; tela?: string; tag?: string }): Promise<"ok" | "gone" | "erro"> {
  try {
    await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: inscricao.keys },
      JSON.stringify({ title: aviso.titulo, body: aviso.corpo, tela: aviso.tela, tag: aviso.tag }),
      { vapidDetails: { subject: process.env.VAPID_SUBJECT || "mailto:suporte@gestaodefranquias.app", publicKey: chaves.publica, privateKey: chaves.privada }, TTL: 60 * 60 * 12, timeout: 8000 },
    );
    return "ok";
  } catch (err: any) {
    const st = Number(err?.statusCode);
    return st === 404 || st === 410 || st === 403 ? "gone" : "erro";
  }
}
