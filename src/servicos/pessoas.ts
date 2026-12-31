import { collection, deleteDoc, doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { Autorizado } from '../dominio/tipos';
import { lista } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { db } from './firebase';

export const LIMITE_PESSOAS = 5;
/** Mesmo formato conferido pelas regras do banco. */
export const gmailValido = (e: string) => /^[a-z0-9.+_-]+@gmail\.com$/.test(e);

export const observarPessoas = (cb: (p: Autorizado[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(collection(db, 'autorizados'), q => cb(lista<Autorizado>(q).sort((a, b) => a.papel.localeCompare(b.papel) || a.id.localeCompare(b.id))), erro);

export const autorizarPessoa = (email: string, adminUid: string) => comConexao(() => runTransaction(db, async t => {
  const ref = doc(db, 'autorizados', email);
  if ((await t.get(ref)).exists()) throw new ErroConhecido('Essa pessoa já está na lista.');
  t.set(ref, { papel: 'usuario', ativo: true, criadoEm: serverTimestamp(), criadoPor: adminUid });
}));
export const removerPessoa = (email: string) => comConexao(() => deleteDoc(doc(db, 'autorizados', email)));
