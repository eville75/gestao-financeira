import { deleteDoc, getDocsFromServer, onSnapshot, query, runTransaction, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { cicloDoMes, trocarDias } from '../dominio/faturas';
import type { Cartao, Conta, DataCivil, Fatura, Movimentacao } from '../dominio/tipos';
import { colecao, lista, novoId, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { lerCartao } from './faturas';
import { db } from './firebase';

export type DadosCartao = Pick<Cartao, 'nome' | 'instituicao' | 'cor' | 'diaFechamento' | 'diaVencimento' | 'compraNoDiaDoFechamento' | 'contaPagamentoId'>;

export const observarCartoes = (uid: string, cb: (c: Cartao[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(colecao(uid, 'cartoes'), q => cb(lista<Cartao>(q).sort((a, b) => a.criadoEm.toMillis() - b.criadoEm.toMillis())), erro);

export const criarCartao = (uid: string, id: string, d: DadosCartao) => comConexao(() => runTransaction(db, async t => {
  const ref = refDe(uid, 'cartoes', id), refConta = refDe(uid, 'contas', d.contaPagamentoId);
  const [jaFeito, conta] = await Promise.all([t.get(ref), t.get(refConta)]);
  if (jaFeito.exists()) return;
  prenderConta(conta.data() as Conta | undefined, () => t.update(refConta, { emUso: true, atualizadoEm: serverTimestamp() }));
  t.set(ref, { ...d, faturasPagas: [], ativo: true, emUso: false, operacaoId: null, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
}));

/** A conta que paga um cartão deixa de poder ser excluída. */
function prenderConta(conta: Conta | undefined, marcar: () => void) {
  if (!conta) throw new ErroConhecido('Esta conta não existe mais. Escolha outra.');
  if (!conta.emUso) marcar();
}

/**
 * Mudar os dias refaz as datas das faturas que ainda não começaram e o mês em que as parcelas delas contam (RF028, RN09).
 * As demais ficam como estão. As consultas vêm antes porque a transação só lê documento por documento.
 */
export const editarCartao = (uid: string, id: string, atual: Cartao, d: DadosCartao, hoje: DataCivil) => comConexao(async () => {
  const [faturas, movs] = !atual.emUso || !trocarDias(atual, d, hoje) ? [] : await Promise.all([
    getDocsFromServer(query(colecao(uid, 'faturas'), where('cartaoId', '==', id), where('pagamentoId', '==', null))),
    getDocsFromServer(query(colecao(uid, 'movimentacoes'), where('cartaoId', '==', id), where('situacao', '==', 'ativa'))),
  ]);
  await runTransaction(db, async t => {
    const antes = await lerCartao(t, uid, id), refConta = refDe(uid, 'contas', d.contaPagamentoId);
    const conta = await t.get(refConta);
    const troca = antes.emUso ? trocarDias(antes, d, hoje) : null;
    const novo = { ...antes, ...d, ...(troca ? { anteriores: troca.anteriores } : {}) };
    const refazer = troca ? await Promise.all((faturas?.docs ?? []).filter(f => f.data().mes > troca.ate).map(f => t.get(f.ref))) : [];
    const mover = troca ? await Promise.all((movs?.docs ?? []).filter(m => m.data().faturaMes > troca.ate).map(m => t.get(m.ref))) : [];

    if (d.contaPagamentoId !== antes.contaPagamentoId) prenderConta(conta.data() as Conta | undefined, () => t.update(refConta, { emUso: true, atualizadoEm: serverTimestamp() }));
    t.update(refDe(uid, 'cartoes', id), { ...d, ...(troca ? { anteriores: troca.anteriores } : {}), atualizadoEm: serverTimestamp() });
    if (!refazer.length) return;
    const operacaoId = novoId(), registro: Record<string, unknown> = {};
    for (const f of refazer) {
      registro[f.id] = f.data();
      t.update(f.ref, { ...cicloDoMes(novo, (f.data() as Fatura).mes), operacaoId, atualizadoEm: serverTimestamp() });
    }
    for (const m of mover) {
      const mov = m.data() as Movimentacao, { competencia } = cicloDoMes(novo, mov.faturaMes!);
      if (competencia === mov.competencia) continue;
      registro[m.id] = mov;
      t.update(m.ref, { competencia, operacaoId, atualizadoEm: serverTimestamp() });
    }
    t.set(refDe(uid, 'operacoes', operacaoId), { tipo: 'reprogramar_faturas', alvoId: id, faturaMes: null, efeitosContas: {}, efeitosFaturas: {}, antes: registro, criadoEm: serverTimestamp() });
  });
});

export const ativarCartao = (uid: string, id: string, ativo: boolean) => comConexao(() => updateDoc(refDe(uid, 'cartoes', id), { ativo, atualizadoEm: serverTimestamp() }));
/** As regras recusam a exclusão de cartão que já teve compra (RF029). */
export const excluirCartao = (uid: string, id: string) => comConexao(() => deleteDoc(refDe(uid, 'cartoes', id)));
