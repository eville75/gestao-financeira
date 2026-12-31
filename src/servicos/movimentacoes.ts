import { limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, type QueryConstraint } from 'firebase/firestore';
import { camposDaMovimentacao, efeitosNasContas, type DadosLancamento } from '../dominio/movimentacoes';
import type { Conta, Movimentacao, TipoOperacao } from '../dominio/tipos';
import { efeitoDevolver, modoDe } from '../dominio/cofrinho';
import { colecao, comId, lista, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { db } from './firebase';

export interface Consulta { mes?: string; ateData?: string; limite?: number; saiuDe?: string; foiPara?: string }
export function observarMovimentacoes(uid: string, c: Consulta, cb: (m: Movimentacao[]) => void, erro: (e: unknown) => void) {
  const filtros: QueryConstraint[] = [where('situacao', '==', 'ativa')];
  if (c.mes) filtros.push(where('competencia', '==', c.mes));
  if (c.saiuDe) filtros.push(where('contaId', '==', c.saiuDe));
  if (c.foiPara) filtros.push(where('contaDestinoId', '==', c.foiPara));
  if (c.ateData) filtros.push(where('data', '<=', c.ateData));
  filtros.push(orderBy('data', 'desc'));
  if (c.limite) filtros.push(limit(c.limite));
  return onSnapshot(query(colecao(uid, 'movimentacoes'), ...filtros), q => cb(ordenar(lista<Movimentacao>(q))), erro);
}
/** Mais recente primeiro; no mesmo dia, o último cadastrado vem antes. */
const ordenar = (l: Movimentacao[]) => l.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.toMillis() - a.criadoEm.toMillis());

export const observarMovimentacao = (uid: string, id: string, cb: (m: Movimentacao | null) => void, erro: (e: unknown) => void) =>
  onSnapshot(refDe(uid, 'movimentacoes', id), d => cb(d.exists() ? comId<Movimentacao>(d) : null), erro);

type Documento = Omit<Movimentacao, 'id'>;

/**
 * Grava movimentação, saldos e histórico numa transação só (RNF033). `operacaoId` identifica a
 * tentativa: repetir a mesma, depois de uma queda de internet, não grava de novo (RNF029).
 */
function gravar(uid: string, id: string, operacaoId: string, tipo: TipoOperacao, mudar: (antes: Documento | null) => Record<string, unknown>) {
  return comConexao(() => runTransaction(db, async t => {
    const ref = refDe(uid, 'movimentacoes', id);
    const antes = ((await t.get(ref)).data() as Documento | undefined) ?? null;
    if (antes?.operacaoId === operacaoId) return;
    if (tipo === 'criar_movimentacao' ? antes : antes?.situacao !== 'ativa') throw new ErroConhecido('Este lançamento não existe mais.');

    const depois = { ...antes, ...mudar(antes) } as unknown as Documento;
    const efeitos = efeitosNasContas(antes as never, depois as never);
    // Movimento de cofrinho só é criado ou excluído; excluir desfaz o efeito.
    const modo = modoDe(depois as Movimentacao), idCofrinho = modo && (modo === 'tirar' ? depois.contaId : depois.contaDestinoId)!;
    const devolver = efeitoDevolver(modo, depois.valorCentavos) * (antes ? -1 : 1);
    const usadas = depois.situacao === 'ativa' ? [depois.contaId, depois.contaDestinoId].filter(c => c !== null) : [];
    const idsContas = [...new Set([...usadas, ...Object.keys(efeitos)])];
    const refCategoria = depois.situacao === 'ativa' && depois.categoriaId ? refDe(uid, 'categorias', depois.categoriaId) : null;
    const [categoria, ...contas] = await Promise.all([refCategoria && t.get(refCategoria), ...idsContas.map(c => t.get(refDe(uid, 'contas', c)))]);

    contas.forEach((d, i) => {
      if (!d?.exists()) throw new ErroConhecido('Esta conta não existe mais. Escolha outra.');
      const c = d.data() as Conta, idConta = idsContas[i], mudanca: Record<string, unknown> = {};
      if (!c.emUso) mudanca.emUso = true;
      if (efeitos[idConta]) Object.assign(mudanca, { saldoAtualCentavos: c.saldoAtualCentavos + efeitos[idConta], operacaoId });
      if (idConta === idCofrinho) {
        const guardado = c.saldoAtualCentavos + (efeitos[idConta] ?? 0), falta = (c.aDevolverCentavos ?? 0) + devolver;
        if (guardado < 0) throw new ErroConhecido(antes ? 'Não dá para excluir: parte desse dinheiro já saiu do cofrinho.' : 'O cofrinho não tem todo esse valor.');
        if (falta < 0) throw new ErroConhecido(antes ? 'Não dá para excluir: esse valor já foi devolvido. Exclua antes a devolução.' : 'Falta devolver menos do que isso.');
        if (devolver) mudanca.aDevolverCentavos = falta;
      }
      if (Object.keys(mudanca).length) t.update(d.ref, { ...mudanca, atualizadoEm: serverTimestamp() });
    });
    if (categoria) {
      if (!categoria.exists()) throw new ErroConhecido('Esta categoria não existe mais. Escolha outra.');
      if (!categoria.data().emUso) t.update(categoria.ref, { emUso: true, atualizadoEm: serverTimestamp() });
    }
    t.set(ref, { ...depois, operacaoId, criadoEm: antes?.criadoEm ?? serverTimestamp(), atualizadoEm: serverTimestamp() });
    t.set(refDe(uid, 'operacoes', operacaoId), { tipo, alvoId: id, faturaMes: null, efeitosContas: efeitos, efeitosFaturas: {}, ...(devolver ? { efeitosDevolver: { [idCofrinho!]: devolver } } : {}), antes: antes ? { [id]: antes } : {}, criadoEm: serverTimestamp() });
  }));
}

export const criarMovimentacao = (uid: string, id: string, operacaoId: string, d: DadosLancamento) =>
  gravar(uid, id, operacaoId, 'criar_movimentacao', () => camposDaMovimentacao(d));
export const editarMovimentacao = (uid: string, id: string, operacaoId: string, d: DadosLancamento) =>
  gravar(uid, id, operacaoId, 'editar_movimentacao', () => camposDaMovimentacao(d));
/** Exclusão lógica: some das telas e dos saldos, mas o registro continua guardado (RF012). */
export const excluirMovimentacao = (uid: string, id: string, operacaoId: string) =>
  gravar(uid, id, operacaoId, 'excluir_movimentacao', () => ({ situacao: 'excluida' }));

export const dadosDaMovimentacao = (m: Movimentacao): DadosLancamento => ({
  tipo: m.tipo, descricao: m.descricao, valorCentavos: m.valorCentavos, data: m.data, status: m.status, categoriaId: m.categoriaId,
  formaPagamento: m.formaPagamento === 'credito' ? null : m.formaPagamento, contaId: m.contaId ?? '', contaDestinoId: m.contaDestinoId,
});
