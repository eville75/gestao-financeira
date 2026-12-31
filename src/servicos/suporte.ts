import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, where, writeBatch } from 'firebase/firestore';
import type { CodigoSuporte, Conta, Movimentacao } from '../dominio/tipos';
import { colecao, lista, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { db } from './firebase';

export const MINUTOS = 30;
const refCodigo = (c: string) => doc(db, 'codigosSuporte', c);

export const observarCodigos = (uid: string, cb: (c: CodigoSuporte[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(query(collection(db, 'codigosSuporte'), where('uid', '==', uid)),
    q => cb(lista<CodigoSuporte>(q).sort((a, b) => b.criadoEm.toMillis() - a.criadoEm.toMillis())), erro);

export const codigoVale = (c: CodigoSuporte | undefined, agora = Date.now()) => Boolean(c && !c.encerradoEm && c.expiraEm.toMillis() > agora);

export const gerarCodigo = (uid: string) => comConexao(async () => {
  const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, '0');
  await setDoc(refCodigo(codigo), { uid, criadoEm: serverTimestamp(), expiraEm: Timestamp.fromMillis(Date.now() + MINUTOS * 60_000), usadoPor: null, usadoEm: null, encerradoPor: null, encerradoEm: null });
});

/** Cancela o código ou encerra o acesso em vigor; vale para a dona e para quem está atendendo. */
export const encerrarSuporte = (codigo: string, donaUid: string, quemUid: string) => comConexao(() => {
  const b = writeBatch(db);
  b.update(refCodigo(codigo), { encerradoPor: quemUid, encerradoEm: serverTimestamp() });
  b.delete(refDe(donaUid, 'suporte', 'atual'));
  return b.commit();
});

export interface Atendimento { codigo: string; donaUid: string; expiraEm: number }

export const abrirComCodigo = (codigo: string, adminUid: string): Promise<Atendimento> => comConexao(async () => {
  try {
    const c = (await getDoc(refCodigo(codigo))).data() as CodigoSuporte | undefined;
    if (!c) throw new ErroConhecido('Código errado ou vencido. Peça outro à pessoa.');
    if (c.uid === adminUid) throw new ErroConhecido('Este código é seu. Ele serve para outra pessoa ver os seus dados.');
    const b = writeBatch(db);
    b.update(refCodigo(codigo), { usadoPor: adminUid, usadoEm: serverTimestamp() });
    b.set(refDe(c.uid, 'suporte', 'atual'), { codigo, tecnicoUid: adminUid, iniciadoEm: serverTimestamp(), expiraEm: c.expiraEm });
    await b.commit();
    return { codigo, donaUid: c.uid, expiraEm: c.expiraEm.toMillis() };
  } catch (e) {
    // As regras escondem se o código não existe, venceu ou já foi usado.
    if ((e as { code?: string }).code === 'permission-denied') throw new ErroConhecido('Código errado, vencido ou já usado. Peça outro à pessoa.');
    throw e;
  }
});

/** Leitura única, e não contínua: o prazo é conferido pelo banco a cada consulta. */
export const lerParaAtendimento = (uid: string) => comConexao(async () => {
  const [contas, movs] = await Promise.all([
    getDocs(colecao(uid, 'contas')),
    getDocs(query(colecao(uid, 'movimentacoes'), where('situacao', '==', 'ativa'), orderBy('data', 'desc'), limit(30))),
  ]);
  return { contas: lista<Conta>(contas), movimentacoes: lista<Movimentacao>(movs) };
});
