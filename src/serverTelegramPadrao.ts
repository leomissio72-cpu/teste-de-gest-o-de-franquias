/**
 * Token do bot de TESTE do Telegram, fixo no código a pedido do cliente (repositório privado),
 * para o bot funcionar sem configurar nada. Ordem de uso: TELEGRAM_BOT_TOKEN da Vercel > token salvo
 * na tela > este. Ao trocar para o bot definitivo, gere um token novo no @BotFather e troque aqui
 * (ou coloque TELEGRAM_BOT_TOKEN na Vercel).
 */
export const TELEGRAM_TOKEN_PADRAO = "9119844082:AAEbJ5bt8Hp5YzRZY3_6qDWogicqYYGpl6I";

/**
 * Telegram do Administrador Geral, fixo (número do chat que o bot mostra em /meucodigo).
 * Preenchido: só esse chat vira administrador, mesmo com o armazenamento fora; ninguém mais "pega" o lugar.
 * Vazio: o primeiro que falar com o bot vira administrador. Também aceita TELEGRAM_DONO_CHAT_ID na Vercel (vírgula separa vários).
 */
export const TELEGRAM_DONO_CHAT_IDS: string[] = [];
