import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails as negado, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, writeBatch, serverTimestamp, setDoc, getDoc, setLogLevel } from 'firebase/firestore';
setLogLevel('silent');
export { assertSucceeds };
// Recusa por estouro de limite não conta: a regra é que precisa ter recusado.
export async function assertFails(p) {
  const e = await negado(p);
  if (/maximum of|Service call error/.test(e?.message ?? '')) throw new Error('Recusado por limite, não pela regra: ' + e.message.slice(0, 200));
  return e;
}
const ts = () => serverTimestamp();
const pad = n => String(n).padStart(2, '0');
export const mesMais = (mes, n) => {
  const [a, m] = mes.split('-').map(Number); const t = a * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`;
};
export const mesHoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 7);
// Fatura com ciclo de mês inteiro, fecha dia 28 e vence dia 5 seguinte.
export const fat = (mes, extra = {}) => ({
  cartaoId: 'k1', mes, inicioCiclo: `${mesMais(mes, -1)}-29`.replace(/-02-29$/, '-02-28'), fimCiclo: `${mes}-28`,
  dataFechamento: `${mes}-28`, dataVencimento: `${mesMais(mes, 1)}-05`, competencia: mesMais(mes, 1),
  totalCentavos: 0, pagamentoId: null, ...extra });

export async function ambiente(nome) {
  return initializeTestEnvironment({ projectId: `demo-${nome}`,
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } });
}
export const token = (email, extra = {}) => ({ email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...extra });
export const dbDe = (env, uid, email = `${uid}@gmail.com`, extra) => env.authenticatedContext(uid, token(email, extra)).firestore();

const m0 = { criadoEm: new Date(1e12), atualizadoEm: new Date(1e12) };
export async function semear(env) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore(), b = writeBatch(db), u = p => doc(db, `usuarios/ana/${p}`);
    b.set(doc(db, 'autorizados/chefe@gmail.com'), { papel: 'admin', ativo: true });
    b.set(doc(db, 'autorizados/ana@gmail.com'), { papel: 'usuario', ativo: true });
    b.set(doc(db, 'autorizados/bia@gmail.com'), { papel: 'usuario', ativo: true });
    b.set(doc(db, 'autorizados/exmembro@gmail.com'), { papel: 'usuario', ativo: false });
    const conta = (id, tipo, x = {}) => b.set(u(`contas/${id}`), { nome: id, tipo, saldoInicialCentavos: 100000, saldoAtualCentavos: 100000, ativa: true, emUso: true, operacaoId: null, ...m0, ...x });
    conta('banco1', 'banco'); conta('banco2', 'banco'); conta('carteira', 'dinheiro');
    conta('inativa', 'banco', { ativa: false }); conta('nova', 'banco', { emUso: false });
    const cat = (id, tipo, x = {}) => { b.set(u(`categorias/${id}`), { nome: id, tipo, chave: `${tipo}_${id}`, ativa: true, emUso: true, ...m0, ...x }); b.set(u(`chavesCategorias/${tipo}_${id}`), { categoriaId: id }); };
    cat('mercado', 'despesa'); cat('salario', 'receita'); cat('antiga', 'despesa', { ativa: false }); cat('livre', 'despesa', { emUso: false });
    b.set(u('cartoes/k1'), { nome: 'K', instituicao: 'Banco', cor: '#8a05be', diaFechamento: 28, diaVencimento: 5, compraNoDiaDoFechamento: 'fatura_atual', contaPagamentoId: 'banco1', faturasPagas: [], ativo: true, emUso: true, operacaoId: null, ...m0 });
    await b.commit();
  });
}
export const mov = (x = {}) => ({ tipo: 'despesa', descricao: 'Feira', valorCentavos: 5000, data: '2026-10-10', competencia: '2026-10',
  status: 'efetivada', situacao: 'ativa', categoriaId: 'mercado', formaPagamento: 'pix', contaId: 'banco1', contaDestinoId: null, cartaoId: null,
  faturaId: null, faturaMes: null, parcelamentoId: null, parcelaNumero: null, parcelasTotal: null, ...x });
export const credito = (mes, x = {}) => mov({ formaPagamento: 'credito', contaId: null, cartaoId: 'k1', faturaMes: mes, faturaId: `k1_${mes}`,
  data: `${mes}-10`, competencia: mesMais(mes, 1), ...x });

let seq = 0;
/** Monta a transação como o app fará. */
export class Tx {
  constructor(db, uid = 'ana', opId = `op${++seq}`) { this.db = db; this.uid = uid; this.op = opId; this.b = writeBatch(db); this.lidos = {}; this.antes = {}; }
  ref(p) { return doc(this.db, `usuarios/${this.uid}/${p}`); }
  async ler(p) { return this.lidos[p] ??= (await getDoc(this.ref(p))).data(); }
  operacao(tipo, alvoId, x = {}) { this.b.set(this.ref(`operacoes/${this.op}`), { tipo, alvoId, faturaMes: null, efeitosContas: {}, efeitosFaturas: {}, antes: this.antes, criadoEm: ts(), ...x }); return this; }
  criar(p, d) { this.b.set(this.ref(p), { ...d, operacaoId: this.op, criadoEm: ts(), atualizadoEm: ts() }); return this; }
  async mudar(p, d, guardar = false) { const a = await this.ler(p); if (guardar) this.antes[p.split('/')[1]] = a; this.b.set(this.ref(p), { ...a, operacaoId: this.op, atualizadoEm: ts(), ...d }); return this; }
  async saldo(id, delta) { const c = await this.ler(`contas/${id}`); return this.mudar(`contas/${id}`, { saldoAtualCentavos: c.saldoAtualCentavos + delta }); }
  async total(mes, delta, extra) { const f = await this.ler(`faturas/k1_${mes}`); return f ? this.mudar(`faturas/k1_${mes}`, { totalCentavos: f.totalCentavos + delta }) : this.criar(`faturas/k1_${mes}`, fat(mes, { totalCentavos: delta, ...extra })); }
  gravar() { return this.b.commit(); }
}
export async function criarPix(db, id = 'm1', x = {}, delta) {
  const m = mov(x), t = new Tx(db), d = delta ?? -m.valorCentavos;
  t.operacao('criar_movimentacao', id, { efeitosContas: { [m.contaId]: d } }).criar(`movimentacoes/${id}`, m);
  await t.saldo(m.contaId, d); return t.gravar();
}
export async function criarCredito(db, mes, id = 'c1', x = {}) {
  const m = credito(mes, x), t = new Tx(db);
  t.operacao('criar_movimentacao', id, { efeitosFaturas: { [m.faturaId]: m.valorCentavos } }).criar(`movimentacoes/${id}`, m);
  await t.total(mes, m.valorCentavos); return t.gravar();
}
export async function pagar(db, mes, pid = 'p1', x = {}) {
  const t = new Tx(db), f = await t.ler(`faturas/k1_${mes}`), k = await t.ler('cartoes/k1'); const v = x.valor ?? f.totalCentavos, conta = x.conta ?? 'banco1';
  t.operacao('pagar_fatura', pid, { faturaMes: mes, efeitosContas: { [conta]: -v } });
  t.b.set(t.ref(`pagamentosFatura/${pid}`), { faturaId: `k1_${mes}`, cartaoId: 'k1', contaId: conta, valorCentavos: v, data: x.data ?? `${mesMais(mes, 1)}-03`, situacao: 'efetivado', estornadoEm: null, operacaoId: t.op, criadoEm: ts() });
  await t.mudar(`faturas/k1_${mes}`, { pagamentoId: pid });
  if (!x.semTrava) await t.mudar('cartoes/k1', { faturasPagas: [...k.faturasPagas, mes] });
  await t.saldo(conta, -v); return t.gravar();
}
export async function estornar(db, mes, pid = 'p1') {
  const t = new Tx(db), p = await t.ler(`pagamentosFatura/${pid}`), k = await t.ler('cartoes/k1');
  t.operacao('estornar_pagamento', pid, { faturaMes: mes, efeitosContas: { [p.contaId]: p.valorCentavos } });
  t.b.set(t.ref(`pagamentosFatura/${pid}`), { ...p, situacao: 'estornado', estornadoEm: ts(), operacaoId: t.op });
  await t.mudar(`faturas/k1_${mes}`, { pagamentoId: null });
  await t.mudar('cartoes/k1', { faturasPagas: k.faturasPagas.filter(m => m !== mes) });
  await t.saldo(p.contaId, p.valorCentavos); return t.gravar();
}
export async function parcelar(db, { id = 'par', mes, n, total, inicial = 1, valores, extra = {} }) {
  const t = new Tx(db), parte = Math.floor(total / n), ef = {};
  for (let i = inicial; i <= n; i++) {
    const me = mesMais(mes, i - inicial), v = valores?.[i] ?? (i < n ? parte : total - parte * (n - 1)); ef[`k1_${me}`] = v;
    t.criar(`movimentacoes/${id}_${i}`, credito(me, { data: `${mes}-10`, valorCentavos: v, descricao: 'TV', parcelamentoId: id, parcelaNumero: i, parcelasTotal: n }));
    await t.total(me, v);
  }
  t.operacao('criar_parcelamento', id, { efeitosFaturas: ef });
  t.criar(`parcelamentos/${id}`, { descricao: 'TV', valorTotalCentavos: total, parcelasTotal: n, parcelaInicial: inicial, cartaoId: 'k1', categoriaId: 'mercado', dataCompra: `${mes}-10`, situacao: 'ativo', ...extra });
  return t.gravar();
}
export const ler = async (db, p, uid = 'ana') => (await getDoc(doc(db, `usuarios/${uid}/${p}`))).data();
