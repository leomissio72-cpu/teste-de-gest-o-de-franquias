import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    // Versão publicada (commit da Vercel + data/hora), mostrada no menu para saber se o site já atualizou.
    define: {
      __VERSAO_APP__: JSON.stringify(`${(process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7)} · ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`),
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: false,
      watch: {
        ignored: ['**/data/**', '**/tmp/**', '**/database.json', '**/*.json', '**/dist/**'],
      },
    },
  };
});
