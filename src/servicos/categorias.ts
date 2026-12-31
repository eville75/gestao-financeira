import { onSnapshot, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { chaveDaCategoria } from '../dominio/categorias';
import type { Categoria } from '../dominio/tipos';
import { colecao, lista, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { db } from './firebase';

const REPETIDA = 'Já existe uma categoria com esse nome.';

export const observarCategorias = (uid: string, cb: (c: Categoria[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(colecao(uid, 'categorias'), q => cb(lista<Categoria>(q)), erro);

/** Cria ou renomeia. O nome fica reservado em chavesCategorias, então não há como repetir (RF048). */
export const salvarCategoria = (uid: string, id: string, nome: string, tipo: Categoria['tipo']) => comConexao(() => runTransaction(db, async t => {
  const chave = chaveDaCategoria(tipo, nome);
  if (!chave) throw new ErroConhecido('Use pelo menos uma letra ou número no nome.');
  const ref = refDe(uid, 'categorias', id), refChave = refDe(uid, 'chavesCategorias', chave);
  const [atual, reserva] = await Promise.all([t.get(ref), t.get(refChave)]);
  if (reserva.exists() && reserva.data().categoriaId !== id) throw new ErroConhecido(REPETIDA);
  if (!atual.exists()) {
    t.set(ref, { nome, tipo, chave, ativa: true, emUso: false, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
    t.set(refChave, { categoriaId: id });
    return;
  }
  const antiga = (atual.data() as Categoria).chave;
  t.update(ref, { nome, chave, atualizadoEm: serverTimestamp() });
  if (antiga !== chave) {
    t.delete(refDe(uid, 'chavesCategorias', antiga));
    t.set(refChave, { categoriaId: id });
  }
}));

export const ativarCategoria = (uid: string, id: string, ativa: boolean) => comConexao(() =>
  updateDoc(refDe(uid, 'categorias', id), { ativa, atualizadoEm: serverTimestamp() }));

export const excluirCategoria = (uid: string, c: Categoria) => comConexao(() => runTransaction(db, async t => {
  t.delete(refDe(uid, 'categorias', c.id));
  t.delete(refDe(uid, 'chavesCategorias', c.chave));
}));
