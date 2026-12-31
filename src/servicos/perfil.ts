import { runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CATEGORIAS_INICIAIS, chaveDaCategoria } from '../dominio/categorias';
import type { Usuario } from '../dominio/tipos';
import { refDe, refUsuario } from './caminhos';
import { comConexao } from './erros';
import { db } from './firebase';

/** O banco aceita 20 consultas por gravação, e cada categoria usa duas. */
const POR_VEZ = 5;

/**
 * Primeiro acesso: cria as categorias iniciais e, por último, o perfil com a ciência do aviso de
 * privacidade (RNF018). Se cair no meio, repetir completa o que faltou.
 */
export const iniciarUso = (uid: string, nome: string, email: string, tema: Usuario['tema']) => comConexao(async () => {
  for (let i = 0; i < CATEGORIAS_INICIAIS.length; i += POR_VEZ) {
    const parte = CATEGORIAS_INICIAIS.slice(i, i + POR_VEZ);
    await runTransaction(db, async t => {
      const chaves = parte.map(([, n, tipo]) => chaveDaCategoria(tipo, n)!);
      const existentes = await Promise.all(chaves.map(c => t.get(refDe(uid, 'chavesCategorias', c))));
      parte.forEach(([id, n, tipo], j) => {
        if (existentes[j].exists()) return;
        t.set(refDe(uid, 'categorias', id), { nome: n, tipo, chave: chaves[j], ativa: true, emUso: false, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
        t.set(refDe(uid, 'chavesCategorias', chaves[j]), { categoriaId: id });
      });
    });
  }
  await setDoc(refUsuario(uid), { nome: nome.trim().slice(0, 120) || email, email: email.toLowerCase(), tema, cienciaPrivacidadeEm: serverTimestamp(), criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
});

export const guardarTema = (uid: string, tema: NonNullable<Usuario['tema']>) =>
  updateDoc(refUsuario(uid), { tema, atualizadoEm: serverTimestamp() });
