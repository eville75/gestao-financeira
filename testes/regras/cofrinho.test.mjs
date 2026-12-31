import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ambiente, semear, dbDe, assertFails, assertSucceeds, Tx, mov, ler } from './apoio.mjs';
let env, db; before(async () => { env = await ambiente('cofrinho'); }); after(() => env.cleanup());
const novo = (x = {}) => ({ nome: 'Reserva', tipo: 'cofrinho', saldoInicialCentavos: 20000, saldoAtualCentavos: 20000, aDevolverCentavos: 0, ativa: true, emUso: false, operacaoId: null, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp(), ...x });
const criarCofre = (id, x) => setDoc(doc(db, `usuarios/ana/contas/${id}`), novo(x));
beforeEach(async () => { await semear(env); db = dbDe(env, 'ana'); await criarCofre('cofre'); });
const cofre = async () => { const c = await ler(db, 'contas/cofre'); return [c.saldoAtualCentavos, c.aDevolverCentavos]; };
/** `x`: campos trocados no movimento; `f`: efeitos declarados e gravados, para simular adulteração. */
async function mover(modo, valor, { x = {}, id = `m${Math.random()}`.replace('.', ''), devolver, declarado, banco = 'banco1' } = {}) {
  const sai = modo === 'tirar', sinal = sai ? -1 : 1, d = devolver ?? (sai ? valor : modo === 'devolver' ? -valor : 0), op = declarado ?? d;
  const t = new Tx(db), c = await t.ler('contas/cofre');
  t.operacao('criar_movimentacao', id, { efeitosContas: { cofre: sinal * valor, [banco]: -sinal * valor }, ...(op ? { efeitosDevolver: { cofre: op } } : {}) })
    .criar(`movimentacoes/${id}`, mov({ tipo: 'transferencia', categoriaId: null, formaPagamento: null, valorCentavos: valor, cofrinho: modo, contaId: sai ? 'cofre' : banco, contaDestinoId: sai ? banco : 'cofre', ...x }));
  await t.saldo(banco, -sinal * valor);
  await t.mudar('contas/cofre', { emUso: true, saldoAtualCentavos: c.saldoAtualCentavos + sinal * valor, aDevolverCentavos: c.aDevolverCentavos + d });
  return t.gravar();
}
test('guardar, tirar e devolver acompanham o que falta', async () => {
  await assertSucceeds(mover('guardar', 5000)); assert.deepEqual(await cofre(), [25000, 0]);
  await assertSucceeds(mover('tirar', 8000)); assert.deepEqual(await cofre(), [17000, 8000]);
  await assertSucceeds(mover('devolver', 3000)); assert.deepEqual(await cofre(), [20000, 5000]);
});
test('não dá para tirar sem deixar a pendência, nem apagá-la', async () => {
  await assertFails(mover('tirar', 8000, { devolver: 0 })); await assertFails(mover('tirar', 8000, { devolver: 100 })); await assertFails(mover('tirar', 8000, { devolver: 0, declarado: 8000 }));
  await mover('tirar', 8000); await assertFails(mover('guardar', 8000, { devolver: -8000 }));
  const t = new Tx(db); await t.mudar('contas/cofre', { aDevolverCentavos: 0, operacaoId: (await t.ler('contas/cofre')).operacaoId }); await assertFails(t.gravar());
});
test('não tira mais do que há nem devolve mais do que falta', async () => { await assertFails(mover('tirar', 20001)); await mover('tirar', 5000); await assertFails(mover('devolver', 5001)); });
test('transferência sem marca, receita ou despesa não alcançam o cofrinho', async () => {
  const t = new Tx(db), m = mov({ tipo: 'transferencia', categoriaId: null, formaPagamento: null, contaId: 'cofre', contaDestinoId: 'banco1' });
  t.operacao('criar_movimentacao', 'x', { efeitosContas: { cofre: -5000, banco1: 5000 } }).criar('movimentacoes/x', m); await t.saldo('banco1', 5000); await t.mudar('contas/cofre', { emUso: true, saldoAtualCentavos: 15000 }); await assertFails(t.gravar());
  const r = new Tx(db); r.operacao('criar_movimentacao', 'y', { efeitosContas: { cofre: 5000 } }).criar('movimentacoes/y', mov({ tipo: 'receita', categoriaId: 'salario', formaPagamento: null, contaId: 'cofre' })); await r.mudar('contas/cofre', { emUso: true, saldoAtualCentavos: 25000 }); await assertFails(r.gravar());
  await assertFails(mover('guardar', 100, { x: { cofrinho: 'gastar' } })); await assertFails(mover('guardar', 100, { x: { status: 'prevista' } }));
});
test('excluir a retirada desfaz a pendência; editar é recusado', async () => {
  await mover('tirar', 8000, { id: 'r' });
  const e = new Tx(db); await e.mudar('movimentacoes/r', { descricao: 'Outra' }, true); e.operacao('editar_movimentacao', 'r'); await assertFails(e.gravar());
  const excluir = async devolver => { const t = new Tx(db); await t.mudar('movimentacoes/r', { situacao: 'excluida' }, true); t.operacao('excluir_movimentacao', 'r', { efeitosContas: { cofre: 8000, banco1: -8000 }, ...(devolver ? { efeitosDevolver: { cofre: -devolver } } : {}) }); await t.saldo('banco1', -8000); await t.mudar('contas/cofre', { saldoAtualCentavos: 20000, aDevolverCentavos: 8000 - devolver }); return t.gravar(); };
  await assertFails(excluir(0)); await assertSucceeds(excluir(8000)); assert.deepEqual(await cofre(), [20000, 0]);
});
test('cofrinho nasce sem pendência e não vira conta comum; conta comum não tem pendência', async () => {
  await assertFails(criarCofre('c2', { aDevolverCentavos: 500 })); await assertFails(criarCofre('c2', { saldoInicialCentavos: -1, saldoAtualCentavos: -1 })); await assertFails(criarCofre('c2', { tipo: 'banco' }));
  const { deleteField, updateDoc } = await import('firebase/firestore');
  await assertFails(updateDoc(doc(db, 'usuarios/ana/contas/cofre'), { tipo: 'banco', aDevolverCentavos: deleteField(), atualizadoEm: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, 'usuarios/ana/contas/cofre'), { nome: 'Viagem', atualizadoEm: serverTimestamp() }));
});
