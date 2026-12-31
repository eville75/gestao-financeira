import test, { before, after, beforeEach } from 'node:test';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, collectionGroup, serverTimestamp, writeBatch } from 'firebase/firestore';
import { ambiente, semear, dbDe, assertFails, assertSucceeds, criarPix } from './apoio.mjs';
let env; before(async () => { env = await ambiente('acesso'); }); after(() => env.cleanup()); beforeEach(() => semear(env));
const conta = 'usuarios/ana/contas/banco1';
test('dona lê e lista os próprios dados', async () => { const db = dbDe(env, 'ana'); await assertSucceeds(getDoc(doc(db, conta))); await assertSucceeds(getDocs(collection(db, 'usuarios/ana/contas'))); });
test('outra pessoa autorizada não lê, não lista e não grava', async () => { const db = dbDe(env, 'bia'); await assertFails(getDoc(doc(db, conta))); await assertFails(getDocs(collection(db, 'usuarios/ana/contas'))); await assertFails(updateDoc(doc(db, conta), { nome: 'x' })); await assertFails(getDocs(collectionGroup(db, 'contas'))); });
test('administrador não lê dados financeiros de terceiros', async () => { await assertFails(getDoc(doc(dbDe(env, 'chefe'), conta))); await assertFails(getDoc(doc(dbDe(env, 'chefe'), 'usuarios/ana'))); });
test('sem login, não autorizado, removido, e-mail não verificado e outro provedor são barrados', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), conta)));
  for (const [uid, x] of [['intruso'], ['exmembro'], ['ana', { email_verified: false }], ['ana', { firebase: { sign_in_provider: 'password' } }]]) await assertFails(getDoc(doc(dbDe(env, uid, undefined, x), `usuarios/${uid}/contas/banco1`)));
});
test('perder a autorização corta o acesso na hora', async () => { const db = dbDe(env, 'ana'); await assertSucceeds(getDoc(doc(db, conta))); await assertSucceeds(updateDoc(doc(dbDe(env, 'chefe'), 'autorizados/ana@gmail.com'), { ativo: false })); await assertFails(getDoc(doc(db, conta))); });
test('só o administrador gerencia a lista', async () => {
  const novo = uid => ({ papel: 'usuario', ativo: true, criadoEm: serverTimestamp(), criadoPor: uid });
  await assertSucceeds(setDoc(doc(dbDe(env, 'chefe'), 'autorizados/leo@gmail.com'), novo('chefe')));
  await assertFails(setDoc(doc(dbDe(env, 'ana'), 'autorizados/zeca@gmail.com'), novo('ana')));
  await assertFails(setDoc(doc(dbDe(env, 'chefe'), 'autorizados/Zeca@gmail.com'), novo('chefe')));
  await assertFails(setDoc(doc(dbDe(env, 'chefe'), 'autorizados/zeca@empresa.com'), novo('chefe')));
  await assertFails(setDoc(doc(dbDe(env, 'chefe'), 'autorizados/zeca@gmail.com'), { ...novo('chefe'), papel: 'admin' }));
  await assertSucceeds(getDocs(collection(dbDe(env, 'chefe'), 'autorizados'))); await assertFails(getDocs(collection(dbDe(env, 'ana'), 'autorizados')));
  await assertSucceeds(deleteDoc(doc(dbDe(env, 'chefe'), 'autorizados/leo@gmail.com')));
});
test('usuário comum não se promove e administrador não se remove', async () => { await assertFails(updateDoc(doc(dbDe(env, 'ana'), 'autorizados/ana@gmail.com'), { papel: 'admin' })); await assertFails(updateDoc(doc(dbDe(env, 'chefe'), 'autorizados/chefe@gmail.com'), { ativo: false })); });
test('pessoa sem autorização consulta só o próprio e-mail na lista', async () => { const db = dbDe(env, 'intruso'); await assertSucceeds(getDoc(doc(db, 'autorizados/intruso@gmail.com'))); await assertFails(getDoc(doc(db, 'autorizados/ana@gmail.com'))); });
test('perfil exige o e-mail do próprio login', async () => { const p = email => ({ nome: 'Ana', email, cienciaPrivacidadeEm: new Date(), criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }); const r = doc(dbDe(env, 'ana'), 'usuarios/ana'); await assertFails(setDoc(r, p('bia@gmail.com'))); await assertSucceeds(setDoc(r, p('ana@gmail.com'))); });
test('caminho desconhecido é negado', async () => { await assertFails(setDoc(doc(dbDe(env, 'ana'), 'usuarios/ana/outra/x'), { a: 1 })); await assertFails(setDoc(doc(dbDe(env, 'ana'), 'solta/x'), { a: 1 })); });
test('conta: exclusão só sem uso; saldo não muda sozinho; tipo travado em uso', async () => {
  const db = dbDe(env, 'ana'), at = { atualizadoEm: serverTimestamp() };
  await assertSucceeds(deleteDoc(doc(db, 'usuarios/ana/contas/nova'))); await assertFails(deleteDoc(doc(db, conta)));
  await assertFails(updateDoc(doc(db, conta), { saldoAtualCentavos: 1, ...at })); await assertFails(updateDoc(doc(db, conta), { emUso: false, ...at })); await assertFails(updateDoc(doc(db, conta), { tipo: 'dinheiro', ...at }));
  await assertSucceeds(updateDoc(doc(db, conta), { nome: 'Novo', ativa: false, ...at }));
});
test('categoria: nome repetido barrado, renomear troca a chave, em uso não exclui', async () => {
  const db = dbDe(env, 'ana'), d = { criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }, u = p => doc(db, `usuarios/ana/${p}`);
  const criar = (id, chave) => { const b = writeBatch(db); b.set(u(`categorias/${id}`), { nome: 'N', tipo: 'despesa', chave, ativa: true, emUso: false, ...d }); b.set(u(`chavesCategorias/${chave}`), { categoriaId: id }); return b.commit(); };
  await assertSucceeds(criar('lazer', 'despesa_lazer')); await assertFails(criar('outra', 'despesa_lazer')); await assertFails(criar('errada', 'receita_x'));
  const b = writeBatch(db); b.update(u('categorias/lazer'), { nome: 'Passeio', chave: 'despesa_passeio', atualizadoEm: serverTimestamp() }); b.delete(u('chavesCategorias/despesa_lazer')); b.set(u('chavesCategorias/despesa_passeio'), { categoriaId: 'lazer' }); await assertSucceeds(b.commit());
  await assertFails(deleteDoc(u('chavesCategorias/despesa_passeio')));
  await assertFails(deleteDoc(u('categorias/mercado')));
  const e = writeBatch(db); e.delete(u('categorias/livre')); e.delete(u('chavesCategorias/despesa_livre')); await assertSucceeds(e.commit());
});
test('tema do perfil aceita só claro, escuro ou automático', async () => { const r = doc(dbDe(env, 'ana'), 'usuarios/ana'), p = tema => ({ nome: 'Ana', email: 'ana@gmail.com', tema, cienciaPrivacidadeEm: new Date(), criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }); await assertFails(setDoc(r, p('azul'))); await assertSucceeds(setDoc(r, p('automatico'))); await assertSucceeds(updateDoc(r, { tema: 'claro', atualizadoEm: serverTimestamp() })); });
