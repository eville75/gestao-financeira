import { deleteDoc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { Conta } from '../dominio/tipos';
import { colecao, lista, novoId, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { db } from './firebase';

export type DadosConta = Pick<Conta, 'nome' | 'tipo' | 'saldoInicialCentavos'>;

export const observarContas = (uid: string, cb: (c: Conta[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(colecao(uid, 'contas'), q => cb(lista<Conta>(q).sort((a, b) => a.criadoEm.toMillis() - b.criadoEm.toMillis())), erro);

export const criarConta = (uid: string, id: string, d: DadosConta) => comConexao(() =>
  setDoc(refDe(uid, 'contas', id), { ...d, ...(d.tipo === 'cofrinho' ? { aDevolverCentavos: 0 } : {}), saldoAtualCentavos: d.saldoInicialCentavos, ativa: true, emUso: false, operacaoId: null, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }));

/** Corrigir o saldo inicial leva o saldo atual junto e deixa uma operação no histórico (RF026). */
export const editarConta = (uid: string, id: string, d: DadosConta) => comConexao(() => runTransaction(db, async t => {
  const ref = refDe(uid, 'contas', id);
  const antes = (await t.get(ref)).data() as Omit<Conta, 'id'> | undefined;
  if (!antes) throw new ErroConhecido('Esta conta não existe mais.');
  const diferenca = d.saldoInicialCentavos - antes.saldoInicialCentavos;
  const mudanca: Record<string, unknown> = { nome: d.nome, atualizadoEm: serverTimestamp() };
  if (!antes.emUso) mudanca.tipo = d.tipo;
  if (diferenca !== 0) {
    if (antes.tipo === 'cofrinho' && antes.saldoAtualCentavos + diferenca < 0) throw new ErroConhecido('Com esse valor o cofrinho ficaria negativo.');
    const operacaoId = novoId();
    Object.assign(mudanca, { saldoInicialCentavos: d.saldoInicialCentavos, saldoAtualCentavos: antes.saldoAtualCentavos + diferenca, operacaoId });
    t.set(refDe(uid, 'operacoes', operacaoId), { tipo: 'ajustar_saldo_inicial', alvoId: id, faturaMes: null, efeitosContas: {}, efeitosFaturas: {}, antes: { [id]: antes }, criadoEm: serverTimestamp() });
  }
  t.update(ref, mudanca);
}));

export const ativarConta = (uid: string, id: string, ativa: boolean) => comConexao(() =>
  updateDoc(refDe(uid, 'contas', id), { ativa, atualizadoEm: serverTimestamp() }));
/** As regras recusam a exclusão de conta que já teve movimentação (RF023). */
export const excluirConta = (uid: string, id: string) => comConexao(() => deleteDoc(refDe(uid, 'contas', id)));
