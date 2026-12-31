import { collection, doc, type DocumentSnapshot, type QuerySnapshot } from 'firebase/firestore';
import { db } from './firebase';

export type Colecao = 'contas' | 'categorias' | 'chavesCategorias' | 'movimentacoes' | 'operacoes' | 'suporte' | 'cartoes' | 'faturas' | 'pagamentosFatura' | 'parcelamentos';
export const refUsuario = (uid: string) => doc(db, 'usuarios', uid);
export const colecao = (uid: string, c: Colecao) => collection(db, 'usuarios', uid, c);
export const refDe = (uid: string, c: Colecao, id: string) => doc(db, 'usuarios', uid, c, id);
export const novoId = () => doc(collection(db, 'x')).id;

export const comId = <T>(d: DocumentSnapshot) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as T;
export const lista = <T>(q: QuerySnapshot) => q.docs.map(d => comId<T>(d));
