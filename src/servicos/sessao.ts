import { browserPopupRedirectResolver, GoogleAuthProvider, getRedirectResult, onAuthStateChanged, signInWithCredential, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import type { Autorizado, Usuario } from '../dominio/tipos';
import { comId, refUsuario } from './caminhos';
import { ErroConhecido } from './erros';
import { auth, db, marcarEntrada, usandoEmulador } from './firebase';

/** Vai até o Google e volta na mesma página: enquanto isso, a tela de entrada não deve aparecer. */
const INDO = 'gf-indo-ao-google';
export const voltandoDoGoogle = () => sessionStorage.getItem(INDO) === '1';

export const observarLogin = (cb: (u: User | null) => void) => onAuthStateChanged(auth, u => { marcarEntrada(Boolean(u)); sessionStorage.removeItem(INDO); cb(u); });
/** Recarrega a página: tira os dados da memória e deixa a janela do Google pronta para a próxima pessoa. */
export async function sair() { await signOut(auth); marcarEntrada(false); location.replace('/'); }

export async function entrarComGoogle() {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, google, browserPopupRedirectResolver);
  } catch (e) {
    const codigo = (e as { code?: string }).code ?? '';
    // Alguns aparelhos não abrem a janela do Google; nesse caso a página inteira vai até lá e volta.
    if (/popup-blocked|operation-not-supported/.test(codigo)) { sessionStorage.setItem(INDO, '1'); return signInWithRedirect(auth, google, browserPopupRedirectResolver); }
    if (/popup-closed|cancelled-popup|user-cancelled/.test(codigo)) throw new ErroConhecido('O login não foi concluído. Toque em “Entrar com Google” para tentar de novo.');
    if (/unauthorized-domain/.test(codigo)) throw new ErroConhecido('Este endereço ainda não foi liberado para o login do Google.');
    throw e;
  }
}
/** Falha do login por redirecionamento, se houve. */
export const conferirRedirecionamento = () => getRedirectResult(auth, browserPopupRedirectResolver);

/** Só existe no emulador: entra com um e-mail qualquer, sem passar pelo Google. */
export function entrarNoEmulador(email: string) {
  if (!usandoEmulador) throw new Error('Disponível só no emulador');
  return signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name: email.split('@')[0] })));
}

/** `undefined`: ainda não dá para saber, porque a resposta não veio do servidor. */
export type Leitura<T> = T | null | undefined;

export function observarAutorizacao(email: string, cb: (a: Leitura<Autorizado>) => void, erro: (e: unknown) => void) {
  return onSnapshot(doc(db, 'autorizados', email.toLowerCase()), { includeMetadataChanges: true },
    d => cb(d.exists() ? comId<Autorizado>(d) : d.metadata.fromCache ? undefined : null), erro);
}
export function observarPerfil(uid: string, cb: (p: Leitura<Usuario>) => void, erro: (e: unknown) => void) {
  return onSnapshot(refUsuario(uid), { includeMetadataChanges: true },
    d => cb(d.exists() ? (d.data({ serverTimestamps: 'estimate' }) as Usuario) : d.metadata.fromCache ? undefined : null), erro);
}
