import { onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, type DocumentSnapshot, type Transaction } from 'firebase/firestore';
import { idDaFatura, type Ciclo } from '../dominio/faturas';
import type { Cartao, Centavos, Conta, DataCivil, Fatura, Mes, PagamentoFatura } from '../dominio/tipos';
import { colecao, comId, lista, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { db } from './firebase';

/** `null` quando a fatura ainda não teve nenhuma compra. */
export const observarFatura = (uid: string, id: string, cb: (f: Fatura | null) => void, erro: (e: unknown) => void) =>
  onSnapshot(refDe(uid, 'faturas', id), d => cb(d.exists() ? comId<Fatura>(d) : null), erro);
export const observarFaturasSemPagamento = (uid: string, venceAte: DataCivil, cb: (f: Fatura[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(query(colecao(uid, 'faturas'), where('pagamentoId', '==', null), where('dataVencimento', '<=', venceAte), orderBy('dataVencimento')), q => cb(lista<Fatura>(q)), erro);
export const observarPagamentos = (uid: string, faturaId: string, cb: (p: PagamentoFatura[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(query(colecao(uid, 'pagamentosFatura'), where('faturaId', '==', faturaId)), q => cb(lista<PagamentoFatura>(q).sort((a, b) => b.criadoEm.toMillis() - a.criadoEm.toMillis())), erro);

export const FATURA_PAGA = 'A fatura dessa compra já foi paga. Desfaça antes o pagamento dela.';

/** Lê o cartão dentro da transação, com os dados do momento. */
export async function lerCartao(t: Transaction, uid: string, id: string): Promise<Cartao> {
  const d = await t.get(refDe(uid, 'cartoes', id));
  if (!d.exists()) throw new ErroConhecido('Este cartão não existe mais. Escolha outro.');
  return comId<Cartao>(d);
}
export const marcarCartaoEmUso = (t: Transaction, uid: string, c: Cartao) => { if (!c.emUso) t.update(refDe(uid, 'cartoes', c.id), { emUso: true, atualizadoEm: serverTimestamp() }); };

/**
 * Lê as faturas afetadas e devolve a gravação dos novos totais, porque numa transação todas as leituras vêm antes.
 * `ciclos` traz as datas das faturas que podem ainda não existir.
 */
export async function prepararFaturas(t: Transaction, uid: string, efeitos: Record<string, Centavos>, operacaoId: string, ciclos: Record<string, { cartaoId: string; ciclo: Ciclo }> = {}) {
  const ids = Object.keys(efeitos);
  const docs: DocumentSnapshot[] = await Promise.all(ids.map(id => t.get(refDe(uid, 'faturas', id))));
  return () => docs.forEach((d, i) => {
    const efeito = efeitos[ids[i]];
    if (d.exists()) t.update(d.ref, { totalCentavos: d.data().totalCentavos + efeito, operacaoId, atualizadoEm: serverTimestamp() });
    else {
      const { cartaoId, ciclo } = ciclos[ids[i]];
      t.set(d.ref, { cartaoId, ...ciclo, totalCentavos: efeito, pagamentoId: null, operacaoId, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
    }
  });
}

/** RF034: paga a fatura inteira. O cartão guarda o mês em `faturasPagas`, que trava as compras dela. */
export const pagarFatura = (uid: string, d: { cartaoId: string; mes: Mes; contaId: string; data: DataCivil; valorCentavos: Centavos }, pagamentoId: string, operacaoId: string) => comConexao(() => runTransaction(db, async t => {
  const faturaId = idDaFatura(d.cartaoId, d.mes), refFatura = refDe(uid, 'faturas', faturaId), refConta = refDe(uid, 'contas', d.contaId), refPagamento = refDe(uid, 'pagamentosFatura', pagamentoId);
  const [jaFeito, cartao, f, c] = await Promise.all([t.get(refPagamento), lerCartao(t, uid, d.cartaoId), t.get(refFatura), t.get(refConta)]);
  if (jaFeito.exists()) return;
  const fatura = f.data() as Fatura | undefined, conta = c.data() as Conta | undefined;
  if (!fatura || !conta) throw new ErroConhecido('Não deu para achar a fatura ou a conta. Volte e tente de novo.');
  if (fatura.pagamentoId) throw new ErroConhecido('Esta fatura já está paga.');
  if (fatura.totalCentavos !== d.valorCentavos) throw new ErroConhecido('O valor da fatura mudou. Confira e confirme de novo.');
  t.set(refPagamento, { faturaId, cartaoId: d.cartaoId, contaId: d.contaId, valorCentavos: d.valorCentavos, data: d.data, situacao: 'efetivado', estornadoEm: null, operacaoId, criadoEm: serverTimestamp() });
  t.update(refFatura, { pagamentoId, operacaoId, atualizadoEm: serverTimestamp() });
  t.update(refDe(uid, 'cartoes', d.cartaoId), { faturasPagas: [...cartao.faturasPagas, d.mes], operacaoId, atualizadoEm: serverTimestamp() });
  t.update(refConta, { saldoAtualCentavos: conta.saldoAtualCentavos - d.valorCentavos, emUso: true, operacaoId, atualizadoEm: serverTimestamp() });
  t.set(refDe(uid, 'operacoes', operacaoId), { tipo: 'pagar_fatura', alvoId: pagamentoId, faturaMes: d.mes, efeitosContas: { [d.contaId]: -d.valorCentavos }, efeitosFaturas: {}, antes: { [faturaId]: fatura }, criadoEm: serverTimestamp() });
}));

/** RF037: desfaz o pagamento, devolve o valor à conta e mantém os dois registros. */
export const estornarPagamento = (uid: string, pagamentoId: string, operacaoId: string) => comConexao(() => runTransaction(db, async t => {
  const refPagamento = refDe(uid, 'pagamentosFatura', pagamentoId);
  const p = (await t.get(refPagamento)).data() as PagamentoFatura | undefined;
  if (p?.operacaoId === operacaoId) return;
  if (p?.situacao !== 'efetivado') throw new ErroConhecido('Este pagamento já foi desfeito.');
  const refConta = refDe(uid, 'contas', p.contaId), mes = p.faturaId.slice(p.cartaoId.length + 1);
  const [cartao, c] = await Promise.all([lerCartao(t, uid, p.cartaoId), t.get(refConta)]);
  t.update(refPagamento, { situacao: 'estornado', estornadoEm: serverTimestamp(), operacaoId });
  t.update(refDe(uid, 'faturas', p.faturaId), { pagamentoId: null, operacaoId, atualizadoEm: serverTimestamp() });
  t.update(refDe(uid, 'cartoes', p.cartaoId), { faturasPagas: cartao.faturasPagas.filter(m => m !== mes), operacaoId, atualizadoEm: serverTimestamp() });
  t.update(refConta, { saldoAtualCentavos: (c.data() as Conta).saldoAtualCentavos + p.valorCentavos, operacaoId, atualizadoEm: serverTimestamp() });
  t.set(refDe(uid, 'operacoes', operacaoId), { tipo: 'estornar_pagamento', alvoId: pagamentoId, faturaMes: mes, efeitosContas: { [p.contaId]: p.valorCentavos }, efeitosFaturas: {}, antes: { [pagamentoId]: p }, criadoEm: serverTimestamp() });
}));
