import { limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, type QueryConstraint } from 'firebase/firestore';
import { camposDaMovimentacao, efeitosNasContas, type DadosLancamento } from '../dominio/movimentacoes';
import type { Cartao, Conta, Movimentacao, SobraDeFatura, TipoOperacao } from '../dominio/tipos';
import { efeitoDevolver, modoDe } from '../dominio/cofrinho';
import { cicloDaData, efeitosNasFaturas, type Ciclo } from '../dominio/faturas';
import { colecao, comId, lista, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { FATURA_PAGA, lerCartao, marcarCartaoEmUso, prepararFaturas } from './faturas';
import { db } from './firebase';

export interface Consulta { mes?: string; ateData?: string; limite?: number; saiuDe?: string; foiPara?: string; faturaId?: string; /** Traz também as compras canceladas por devolução. */ comDevolvidas?: boolean; /** Deixa as parcelas de fora. */ semParcelas?: boolean }
export function observarMovimentacoes(uid: string, c: Consulta, cb: (m: Movimentacao[]) => void, erro: (e: unknown) => void) {
  const filtros: QueryConstraint[] = [c.comDevolvidas ? where('situacao', 'in', ['ativa', 'cancelada']) : where('situacao', '==', 'ativa')];
  if (c.mes) filtros.push(where('competencia', '==', c.mes));
  if (c.saiuDe) filtros.push(where('contaId', '==', c.saiuDe));
  if (c.foiPara) filtros.push(where('contaDestinoId', '==', c.foiPara));
  if (c.faturaId) filtros.push(where('faturaId', '==', c.faturaId));
  if (c.semParcelas) filtros.push(where('parcelamentoId', '==', null));
  if (c.ateData) filtros.push(where('data', '<=', c.ateData));
  filtros.push(orderBy('data', 'desc'));
  if (c.limite) filtros.push(limit(c.limite));
  return onSnapshot(query(colecao(uid, 'movimentacoes'), ...filtros), q => cb(ordenar(lista<Movimentacao>(q))), erro);
}
/** Mais recente primeiro; no mesmo dia, o último cadastrado vem antes. */
const ordenar = (l: Movimentacao[]) => l.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.toMillis() - a.criadoEm.toMillis());

/** Créditos de devolução de uma compra. Só igualdades: não precisa de índice composto. */
export const observarCreditos = (uid: string, compraId: string, cb: (m: Movimentacao[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(query(colecao(uid, 'movimentacoes'), where('situacao', '==', 'ativa'), where('compraId', '==', compraId)), q => cb(ordenar(lista<Movimentacao>(q))), erro);
/** Créditos que saíram desta fatura para outra. */
export const observarSobras = (uid: string, cartaoId: string, mes: string, cb: (m: Movimentacao[]) => void, erro: (e: unknown) => void) =>
  onSnapshot(query(colecao(uid, 'movimentacoes'), where('situacao', '==', 'ativa'), where('cartaoId', '==', cartaoId), where('sobraDe', '==', mes)), q => cb(ordenar(lista<Movimentacao>(q))), erro);

export const observarMovimentacao = (uid: string, id: string, cb: (m: Movimentacao | null) => void, erro: (e: unknown) => void) =>
  onSnapshot(refDe(uid, 'movimentacoes', id), d => cb(d.exists() ? comId<Movimentacao>(d) : null), erro);

type Documento = Omit<Movimentacao, 'id'>;

/**
 * Grava movimentação, saldos, faturas e histórico numa transação só (RNF033). Sem `dados`, exclui ou cancela. `operacaoId` identifica a
 * tentativa: repetir a mesma, depois de uma queda de internet, não grava de novo (RNF029).
 */
function gravar(uid: string, id: string, operacaoId: string, tipo: TipoOperacao, dados: DadosLancamento | null, extras?: Record<string, unknown>) {
  return comConexao(() => runTransaction(db, async t => {
    const ref = refDe(uid, 'movimentacoes', id);
    const antes = ((await t.get(ref)).data() as Documento | undefined) ?? null;
    if (antes?.operacaoId === operacaoId) return;
    if (tipo === 'criar_movimentacao' ? antes : antes?.situacao !== 'ativa') throw new ErroConhecido('Este lançamento não existe mais.');

    const cartoes = new Map<string, Cartao>();
    for (const c of new Set([dados?.cartaoId, antes?.cartaoId])) if (c) cartoes.set(c, await lerCartao(t, uid, c));
    const cartao = dados?.cartaoId ? cartoes.get(dados.cartaoId)! : null;
    if (cartao && !extras && !cartao.ativo && cartao.id !== antes?.cartaoId) throw new ErroConhecido('Este cartão está fora de uso. Escolha outro.');
    const ciclo: Ciclo | null = cartao && cicloDaData(cartao, dados!.data);
    const depois = { ...antes, ...(dados ? camposDaMovimentacao(dados, ciclo) : { situacao: tipo === 'devolver_compra' ? 'cancelada' : 'excluida' }), ...extras } as unknown as Documento;
    if ([antes, depois].some(m => m?.cartaoId && cartoes.get(m.cartaoId)!.faturasPagas.includes(m.faturaMes!))) throw new ErroConhecido(FATURA_PAGA);
    const { sobraDe } = depois as Partial<SobraDeFatura>;
    if (sobraDe && cartoes.get(depois.cartaoId!)!.faturasPagas.includes(sobraDe)) throw new ErroConhecido('A fatura de onde o crédito saiu já foi paga. Desfaça antes o pagamento dela.');
    const nasFaturas = efeitosNasFaturas(antes, depois);
    const efeitos = efeitosNasContas(antes as never, depois as never);
    // Movimento de cofrinho só é criado ou excluído; excluir desfaz o efeito.
    const modo = modoDe(depois as Movimentacao), idCofrinho = modo && (modo === 'tirar' ? depois.contaId : depois.contaDestinoId)!;
    const devolver = efeitoDevolver(modo, depois.valorCentavos) * (antes ? -1 : 1);
    const usadas = depois.situacao === 'ativa' ? [depois.contaId, depois.contaDestinoId].filter(c => c !== null) : [];
    const idsContas = [...new Set([...usadas, ...Object.keys(efeitos)])];
    const refCategoria = depois.situacao === 'ativa' && depois.categoriaId ? refDe(uid, 'categorias', depois.categoriaId) : null;
    const [categoria, ...contas] = await Promise.all([refCategoria && t.get(refCategoria), ...idsContas.map(c => t.get(refDe(uid, 'contas', c)))]);

    const gravarFaturas = await prepararFaturas(t, uid, nasFaturas, operacaoId, ciclo && cartao ? { [depois.faturaId!]: { cartaoId: cartao.id, ciclo } } : {});

    gravarFaturas();
    if (cartao) marcarCartaoEmUso(t, uid, cartao);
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
    t.set(refDe(uid, 'operacoes', operacaoId), { tipo, alvoId: id, faturaMes: null, efeitosContas: efeitos, efeitosFaturas: nasFaturas, ...(devolver ? { efeitosDevolver: { [idCofrinho!]: devolver } } : {}), antes: antes ? { [id]: antes } : {}, criadoEm: serverTimestamp() });
  }));
}

export const criarMovimentacao = (uid: string, id: string, operacaoId: string, d: DadosLancamento) =>
  gravar(uid, id, operacaoId, 'criar_movimentacao', d);
export const editarMovimentacao = (uid: string, id: string, operacaoId: string, d: DadosLancamento) =>
  gravar(uid, id, operacaoId, 'editar_movimentacao', d);
/** Exclusão lógica: some das telas e dos saldos, mas o registro continua guardado (RF012). */
export const excluirMovimentacao = (uid: string, id: string, operacaoId: string) =>
  gravar(uid, id, operacaoId, 'excluir_movimentacao', null);

/** Compra devolvida antes de a fatura ser paga: é cancelada e sai do total. */
export const devolverCompra = (uid: string, id: string, operacaoId: string) => gravar(uid, id, operacaoId, 'devolver_compra', null);

type Compra = { id: string; parcelada: boolean; descricao: string; categoriaId: string; cartaoId: string };
const base = { status: 'efetivada', formaPagamento: 'credito', contaId: '', contaDestinoId: null } as const;
/** Compra devolvida depois de paga: o valor vira crédito na fatura aberta em `hoje`. */
export const creditarDevolucao = (uid: string, id: string, operacaoId: string, c: Compra, valorCentavos: number, hoje: string) =>
  gravar(uid, id, operacaoId, 'criar_movimentacao', { ...base, tipo: 'despesa', descricao: c.descricao, valorCentavos, data: hoje, categoriaId: c.categoriaId, cartaoId: c.cartaoId },
    { compraId: c.id, compraParcelada: c.parcelada });
/** Leva o crédito que sobrou na fatura encerrada `mes` para a fatura aberta em `hoje`. */
export const levarSobra = (uid: string, id: string, operacaoId: string, cartaoId: string, mes: string, valorCentavos: number, hoje: string) =>
  gravar(uid, id, operacaoId, 'criar_movimentacao', { ...base, tipo: 'transferencia', descricao: 'Crédito da fatura anterior', valorCentavos, data: hoje, categoriaId: null, cartaoId },
    { sobraDe: mes });

export const dadosDaMovimentacao = (m: Movimentacao): DadosLancamento => ({
  tipo: m.tipo, descricao: m.descricao, valorCentavos: m.valorCentavos, data: m.data, status: m.status, categoriaId: m.categoriaId,
  formaPagamento: m.formaPagamento, cartaoId: m.cartaoId, contaId: m.contaId ?? '', contaDestinoId: m.contaDestinoId,
});
