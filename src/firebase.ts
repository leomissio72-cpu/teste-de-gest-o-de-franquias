import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import appletConfig from "../firebase-applet-config.json";

/**
 * Cópia de TESTE: o Firebase só liga se firebase-applet-config.json tiver um projeto de teste.
 * Nunca há configuração de produção embutida aqui (o teste não pode ler nem gravar os dados reais).
 */
export const firebaseConfigurado = Boolean(appletConfig && appletConfig.projectId && appletConfig.apiKey);

export const firebaseConfig = {
  apiKey: appletConfig.apiKey,
  authDomain: appletConfig.authDomain,
  projectId: appletConfig.projectId,
  storageBucket: appletConfig.storageBucket,
  messagingSenderId: appletConfig.messagingSenderId,
  appId: appletConfig.appId,
};

const firebaseApp = firebaseConfigurado ? (getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)) : null;
export const firebaseAuth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
export const firebaseDb = (firebaseApp
  ? ((appletConfig as any).firestoreDatabaseId ? getFirestore(firebaseApp, (appletConfig as any).firestoreDatabaseId) : getFirestore(firebaseApp))
  : null) as Firestore;

let firebaseSessionPromise: Promise<boolean> | null = null;

export async function ensureFirebaseSession(): Promise<boolean> {
  if (!firebaseAuth) return false;
  if (firebaseAuth.currentUser) return true;
  if (!firebaseSessionPromise) {
    firebaseSessionPromise = signInAnonymously(firebaseAuth)
      .then(() => true)
      .catch((error) => {
        console.info("Firebase Anonymous Auth notice:", error?.message || error);
        return true;
      });
  }
  return firebaseSessionPromise;
}
