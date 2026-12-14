/**
 * Envio de e-mail pelo Resend (https://resend.com), sem biblioteca extra: só uma chamada HTTPS.
 *
 * Variáveis de ambiente (Vercel → Settings → Environment Variables):
 *  - RESEND_API_KEY   chave da conta no Resend (obrigatória para enviar);
 *  - EMAIL_REMETENTE  quem envia, ex.: "Teste de Gestão de Franquias <nao-responda@suaempresa.com.br>"
 *                     (o domínio precisa estar verificado no Resend; sem isso use onboarding@resend.dev,
 *                     que só entrega para o e-mail da própria conta do Resend);
 *  - APP_URL          endereço do sistema usado no link (padrão: o endereço da Vercel).
 */

import nodemailer from "nodemailer";
import { comNomeNovo } from "./utils/nomeSistema.ts";

const API_URL = () => process.env.RESEND_API_URL || "https://api.resend.com/emails";
export const APP_URL_PADRAO = "https://sistema-franquias1.vercel.app";

/**
 * Como o sistema envia e-mail. Ordem: variáveis da Vercel (Resend ou SMTP) → configuração salva na tela
 * Configurações → E-mail (cifrada no banco). Gmail: usuário = o e-mail, senha = "senha de app" do Google.
 */
export type ConfigEmail =
  | { tipo: "resend"; chave: string; remetente?: string }
  | { tipo: "smtp"; host: string; porta: number; usuario: string; senha: string; remetente?: string };

let fonteDaTela: () => ConfigEmail | null = () => null;
/** O servidor informa como ler a configuração salva pela tela (fica cifrada no banco). */
export function configurarFonteEmail(fn: () => ConfigEmail | null): void { fonteDaTela = fn; }

export function configEmailAtual(): (ConfigEmail & { origem: "vercel" | "sistema" }) | null {
  const c = configEmailGravada();
  // Remetente gravado com o nome antigo ("Gestão de Franquias <...>") sai com o nome novo; o que está salvo não muda.
  return c?.remetente ? { ...c, remetente: comNomeNovo(c.remetente) } : c;
}

function configEmailGravada(): (ConfigEmail & { origem: "vercel" | "sistema" }) | null {
  if (process.env.RESEND_API_KEY) return { tipo: "resend", chave: process.env.RESEND_API_KEY, remetente: process.env.EMAIL_REMETENTE, origem: "vercel" };
  if (process.env.SMTP_USUARIO && process.env.SMTP_SENHA) {
    return { tipo: "smtp", host: process.env.SMTP_HOST || "smtp.gmail.com", porta: Number(process.env.SMTP_PORTA) || 465, usuario: process.env.SMTP_USUARIO, senha: process.env.SMTP_SENHA, remetente: process.env.EMAIL_REMETENTE, origem: "vercel" };
  }
  try { const c = fonteDaTela(); return c ? { ...c, origem: "sistema" } : null; } catch { return null; }
}

export function emailConfigurado(): boolean {
  return Boolean(configEmailAtual());
}

/** Servidor SMTP pelo domínio do e-mail (Gmail, Outlook/Hotmail, Yahoo, Zoho); outros: informar na tela. */
export function smtpDoEmail(email: string): { host: string; porta: number } | null {
  const d = String(email || "").split("@")[1]?.toLowerCase() || "";
  if (["gmail.com", "googlemail.com"].includes(d)) return { host: "smtp.gmail.com", porta: 465 };
  if (["outlook.com", "hotmail.com", "live.com", "outlook.com.br", "hotmail.com.br"].includes(d)) return { host: "smtp-mail.outlook.com", porta: 587 };
  if (d.startsWith("yahoo.")) return { host: "smtp.mail.yahoo.com", porta: 465 };
  if (d.startsWith("zoho")) return { host: "smtp.zoho.com", porta: 465 };
  return null;
}

export function enderecoDoSistema(): string {
  const configurado = String(
    process.env.APP_URL
      || process.env.VERCEL_PROJECT_PRODUCTION_URL
      || process.env.VERCEL_URL
      || APP_URL_PADRAO,
  ).trim();
  const comProtocolo = /^https?:\/\//i.test(configurado) ? configurado : `https://${configurado}`;
  return comProtocolo.replace(/\/+$/, "");
}

export function emailValido(email: unknown): email is string {
  return typeof email === "string" && email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
}

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function modeloRedefinicao(nome: string, link: string, minutos: number) {
  const n = escapar(nome || "");
  const l = escapar(link);
  return {
    subject: "Redefinir sua senha — Teste de Gestão de Franquias",
    text: `Olá${nome ? `, ${nome}` : ""}.\n\nRecebemos um pedido para redefinir a sua senha do Teste de Gestão de Franquias.\nAbra o link abaixo para criar uma nova senha (vale por ${minutos} minutos e só pode ser usado uma vez):\n\n${link}\n\nSe não foi você, ignore este e-mail: sua senha continua a mesma.`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#152238">
  <h2 style="margin:0 0 12px">Redefinir sua senha</h2>
  <p>Olá${n ? `, ${n}` : ""}.</p>
  <p>Recebemos um pedido para redefinir a sua senha do <b>Teste de Gestão de Franquias</b>.</p>
  <p style="margin:24px 0"><a href="${l}" style="background:#3c63da;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Criar nova senha</a></p>
  <p style="font-size:13px;color:#526078">O link vale por ${minutos} minutos e só pode ser usado uma vez.<br/>Se o botão não abrir, copie este endereço no navegador:<br/><span style="word-break:break-all">${l}</span></p>
  <p style="font-size:13px;color:#526078">Se não foi você, ignore este e-mail: sua senha continua a mesma.</p>
</div>`,
  };
}

export async function enviarEmail(msg: { to: string; subject: string; html: string; text: string }, fetcher: typeof fetch = fetch, config: ConfigEmail | null = configEmailAtual()): Promise<void> {
  if (!config) throw new Error("Envio de e-mail não configurado.");
  if (config.tipo === "smtp") {
    const transporte = nodemailer.createTransport({
      host: config.host, port: config.porta, secure: config.porta === 465,
      auth: { user: config.usuario, pass: config.senha },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    });
    const from = config.remetente || `Teste de Gestão de Franquias <${config.usuario}>`;
    await transporte.sendMail({ from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text });
    return;
  }
  const chave = config.chave;
  const from = config.remetente || "Teste de Gestão de Franquias <onboarding@resend.dev>";
  const res = await fetcher(API_URL(), {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const corpo = await res.text().catch(() => "");
    throw new Error(`Resend respondeu ${res.status}: ${corpo.slice(0, 300)}`);
  }
}
