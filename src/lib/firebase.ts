import type { Firestore } from 'firebase/firestore'

// Firebase só é ativado se as variáveis VITE_FIREBASE_* existirem (.env.local / Vercel / Firebase Hosting).
// Sem elas, o app funciona 100% local (localStorage) — modo de teste.
const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
}

export const firebaseAtivo = !!(cfg.apiKey && cfg.projectId)

type FS = typeof import('firebase/firestore')
let pronto: Promise<{ db: Firestore; fs: FS } | null> | null = null

/** Carrega o SDK sob demanda (não pesa no bundle quando o Firebase não está configurado). */
export function getFirestoreLazy() {
  if (!firebaseAtivo) return Promise.resolve(null)
  if (!pronto) {
    pronto = Promise.all([import('firebase/app'), import('firebase/firestore')]).then(([app, fs]) => {
      const a = app.initializeApp(cfg as Record<string, string>)
      return { db: fs.getFirestore(a), fs }
    }).catch(e => { console.error('Falha ao iniciar Firebase', e); return null })
  }
  return pronto
}
