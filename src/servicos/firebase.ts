import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const env = import.meta.env;
export const usandoEmulador = env.MODE === 'emulador';

const config = usandoEmulador
  ? { apiKey: 'demo', authDomain: 'demo-gestao.firebaseapp.com', projectId: 'demo-gestao' }
  : { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID };

/** Falso enquanto o arquivo .env não tiver os dados do projeto Firebase. */
export const configurado = Boolean(config.apiKey && config.projectId);

const app = initializeApp(configurado ? config : { apiKey: 'ausente', projectId: 'ausente' });
export const auth = getAuth(app);
// Sem cache em disco: em aparelho compartilhado, nada fica guardado depois de sair.
export const db = getFirestore(app);
auth.languageCode = 'pt-BR';

if (usandoEmulador) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
