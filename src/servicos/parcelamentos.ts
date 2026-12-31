import { limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where, type Transaction } from 'firebase/firestore';
import { cicloDoMes, idDaFatura, statusDaFatura, type Ciclo } from '../dominio/faturas';
import { gerarParcelas, type DadosParcelamento } from '../dominio/parcelas';
import type { Centavos, DataCivil, Movimentacao, Parcelamento, TipoOperacao } from '../dominio/tipos';
import { colecao, comId, lista, refDe } from './caminhos';
import { comConexao, ErroConhecido } from './erros';
import { FATURA_PAGA, lerCartao, marcarCartaoEmUso, prepararFaturas } from './faturas';
import { db } from './firebase';

type Erro = (e: unknown) => void;
export const observarParcelamento = (uid: string, id: string, cb: (p: Parcelamento | null) => void, erro: Erro) =>
  onSnapshot(refDe(uid, 'parcelamentos', id), d => cb(d.exists() ? comId<Parcelamento>(d) : null), erro);
/** Compras não excluídas, da mais recente para a mais antiga. */
export const observarParcelamentos = (uid: string, limite: number | undefined, cb: (p: Parcelamento[]) => void, erro: Erro) =>
  onSnapshot(query(colecao(uid, 'parcelamentos'), where('situacao', 'in', ['ativo', 'cancelado']), orderBy('dataCompra', 'desc'), ...(limite ? [limit(limite)] : [])), q => cb(lista<Parcelamento>(q)), erro);
export const observarParcelas = (uid: string, parcelamentoId: string, cb: (m: Movimentacao[]) => void, erro: Erro) =>
  onSnapshot(query(colecao(uid, 'movimentacoes'), where('parcelamentoId', '==', parcelamentoId), orderBy('parcelaNumero')), q => cb(lista<Movimentacao>(q)), erro);
/** Parcelas ativas de todas as compras. */
export const observarTodasAsParcelas = (uid: string, cb: (m: Movimentacao[]) => void, erro: Erro) =>
  onSnapshot(query(colecao(uid, 'movimentacoes'), where('situacao', '==', 'ativa'), where('parcelamentoId', '>', ''), orderBy('parcelamentoId'), orderBy('data', 'desc')), q => cb(lista<Movimentacao>(q)), erro);

const registrar = (t: Transaction, uid: string, operacaoId: string, tipo: TipoOperacao, alvoId: string, efeitosFaturas: Record<string, Centavos>, antes: Record<string, unknown>, faturaMes: string | null = null) =>
  t.set(refDe(uid, 'operacoes', operacaoId), { tipo, alvoId, faturaMes, efeitosContas: {}, efeitosFaturas, antes, criadoEm: serverTimestamp() });
const semId = <T extends { id: string }>({ id: _, ...resto }: T) => resto;

/** Grava a compra, uma movimentação por parcela e o total de cada fatura, tudo junto (RF038, RF039, RF046). */
export const criarParcelamento = (uid: string, id: string, operacaoId: string, d: DadosParcelamento) => comConexao(() => runTransaction(db, async t => {
  const ref = refDe(uid, 'parcelamentos', id), refCategoria = refDe(uid, 'categorias', d.categoriaId);
  const [jaFeito, cartao, categoria] = await Promise.all([t.get(ref), lerCartao(t, uid, d.cartaoId), t.get(refCategoria)]);
  if (jaFeito.exists()) return;
  if (!cartao.ativo) throw new ErroConhecido('Este cartão está fora de uso. Escolha outro.');
  if (!categoria.exists()) throw new ErroConhecido('Esta categoria não existe mais. Escolha outra.');
  const parcelas = gerarParcelas(d).map(p => ({ ...p, ciclo: cicloDoMes(cartao, p.mes), faturaId: idDaFatura(d.cartaoId, p.mes) }));
  if (parcelas.some(p => cartao.faturasPagas.includes(p.mes))) throw new ErroConhecido(FATURA_PAGA);
  const efeitos = Object.fromEntries(parcelas.map(p => [p.faturaId, p.valorCentavos]));
  const ciclos: Record<string, { cartaoId: string; ciclo: Ciclo }> = Object.fromEntries(parcelas.map(p => [p.faturaId, { cartaoId: d.cartaoId, ciclo: p.ciclo }]));
  const gravarFaturas = await prepararFaturas(t, uid, efeitos, operacaoId, ciclos);

  const carimbo = { operacaoId, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() }, descricao = d.descricao.trim();
  marcarCartaoEmUso(t, uid, cartao);
  if (!categoria.data().emUso) t.update(refCategoria, { emUso: true, atualizadoEm: serverTimestamp() });
  gravarFaturas();
  t.set(ref, { descricao, valorTotalCentavos: d.valorTotalCentavos, parcelasTotal: d.parcelasTotal, parcelaInicial: d.parcelaInicial, cartaoId: d.cartaoId, categoriaId: d.categoriaId, dataCompra: d.data, situacao: 'ativo', ...carimbo });
  for (const p of parcelas) t.set(refDe(uid, 'movimentacoes', `${id}_${p.numero}`), {
    tipo: 'despesa', descricao, valorCentavos: p.valorCentavos, data: d.data, competencia: p.ciclo.competencia, status: 'efetivada', situacao: 'ativa', categoriaId: d.categoriaId, formaPagamento: 'credito',
    contaId: null, contaDestinoId: null, cartaoId: d.cartaoId, faturaId: p.faturaId, faturaMes: p.mes, parcelamentoId: id, parcelaNumero: p.numero, parcelasTotal: d.parcelasTotal, ...carimbo });
  registrar(t, uid, operacaoId, 'criar_parcelamento', id, efeitos, {});
}));

/** Lê a compra e as parcelas ativas. O id de cada parcela é conhecido, então não é preciso consultar. */
async function lerCompra(t: Transaction, uid: string, id: string, operacaoId: string, aceitaCancelada = false) {
  const d = await t.get(refDe(uid, 'parcelamentos', id));
  if (!d.exists()) throw new ErroConhecido('Esta compra não existe mais.');
  const compra = comId<Parcelamento>(d);
  if (compra.operacaoId === operacaoId) return null;
  if (compra.situacao !== 'ativo' && !(aceitaCancelada && compra.situacao === 'cancelado')) throw new ErroConhecido('Esta compra já foi cancelada ou excluída.');
  const numeros = Array.from({ length: compra.parcelasTotal - compra.parcelaInicial + 1 }, (_, i) => compra.parcelaInicial + i);
  const [cartao, ...docs] = await Promise.all([lerCartao(t, uid, compra.cartaoId), ...numeros.map(n => t.get(refDe(uid, 'movimentacoes', `${id}_${n}`)))]);
  const parcelas = docs.map(m => comId<Movimentacao>(m)).filter(m => m.situacao === 'ativa');
  return { compra, cartao, parcelas, paga: (m: Movimentacao) => cartao.faturasPagas.includes(m.faturaMes!) };
}

/** Retira parcelas das faturas e marca a compra. */
async function retirar(t: Transaction, uid: string, operacaoId: string, compra: Parcelamento, parcelas: Movimentacao[], tipo: 'excluir_parcelamento' | 'cancelar_parcelamento' | 'devolver_parcelamento') {
  const cancelar = tipo !== 'excluir_parcelamento';
  const efeitos = Object.fromEntries(parcelas.map(m => [m.faturaId!, -m.valorCentavos]));
  const gravarFaturas = await prepararFaturas(t, uid, efeitos, operacaoId);
  const carimbo = { operacaoId, atualizadoEm: serverTimestamp() };
  gravarFaturas();
  for (const m of parcelas) t.update(refDe(uid, 'movimentacoes', m.id), { situacao: cancelar ? 'cancelada' : 'excluida', ...carimbo });
  t.update(refDe(uid, 'parcelamentos', compra.id), { situacao: cancelar ? 'cancelado' : 'excluido', ...carimbo });
  registrar(t, uid, operacaoId, tipo, compra.id, efeitos,
    Object.fromEntries([compra, ...parcelas].map(x => [x.id, semId(x)])), tipo === 'cancelar_parcelamento' ? parcelas[0].faturaMes : null);
}

/** Exclusão lógica da compra inteira. Só quando nenhuma parcela está em fatura paga (RF036). */
export const excluirParcelamento = (uid: string, id: string, operacaoId: string) => comConexao(() => runTransaction(db, async t => {
  const c = await lerCompra(t, uid, id, operacaoId);
  if (!c) return;
  if (c.parcelas.some(c.paga)) throw new ErroConhecido('Uma das parcelas está em fatura paga. Desfaça antes o pagamento dela.');
  await retirar(t, uid, operacaoId, c.compra, c.parcelas, 'excluir_parcelamento');
}));

/** RF047: cancela só as parcelas de faturas abertas ou futuras. */
export const cancelarParcelamento = (uid: string, id: string, operacaoId: string, hoje: DataCivil) => comConexao(() => runTransaction(db, async t => {
  const c = await lerCompra(t, uid, id, operacaoId);
  if (!c) return;
  const abertas = c.parcelas.filter(m => ['aberta', 'futura'].includes(statusDaFatura({ ...cicloDoMes(c.cartao, m.faturaMes!), pagamentoId: null }, hoje)));
  if (!abertas.length) throw new ErroConhecido('Não há parcelas que possam ser canceladas.');
  await retirar(t, uid, operacaoId, c.compra, abertas, 'cancelar_parcelamento');
}));

/** Compra devolvida: cancela todas as parcelas de faturas ainda não pagas, inclusive as que já fecharam. */
export const devolverParcelamento = (uid: string, id: string, operacaoId: string) => comConexao(() => runTransaction(db, async t => {
  const c = await lerCompra(t, uid, id, operacaoId, true);
  const naoPagas = c?.parcelas.filter(m => !c.paga(m)) ?? [];
  if (c && naoPagas.length) await retirar(t, uid, operacaoId, c.compra, naoPagas, 'devolver_parcelamento');
}));

/** Muda nome e categoria da compra. Parcelas de faturas pagas ficam como estavam (RF036). */
export const editarParcelamento = (uid: string, id: string, operacaoId: string, d: { descricao: string; categoriaId: string }) => comConexao(() => runTransaction(db, async t => {
  const refCategoria = refDe(uid, 'categorias', d.categoriaId);
  const [c, categoria] = await Promise.all([lerCompra(t, uid, id, operacaoId), t.get(refCategoria)]);
  if (!c) return;
  if (!categoria.exists()) throw new ErroConhecido('Esta categoria não existe mais. Escolha outra.');
  const mudam = c.parcelas.filter(m => !c.paga(m)), novo = { descricao: d.descricao.trim(), categoriaId: d.categoriaId, operacaoId, atualizadoEm: serverTimestamp() };
  if (!categoria.data().emUso) t.update(refCategoria, { emUso: true, atualizadoEm: serverTimestamp() });
  for (const m of mudam) t.update(refDe(uid, 'movimentacoes', m.id), novo);
  t.update(refDe(uid, 'parcelamentos', id), novo);
  registrar(t, uid, operacaoId, 'editar_parcelamento', id, {}, Object.fromEntries([c.compra, ...mudam].map(x => [x.id, semId(x)])));
}));

/** RF042: corrige o valor de uma parcela, o total da fatura dela e o total da compra. */
export const corrigirParcela = (uid: string, id: string, operacaoId: string, valorCentavos: Centavos) => comConexao(() => runTransaction(db, async t => {
  const d = await t.get(refDe(uid, 'movimentacoes', id));
  const m = d.exists() ? comId<Movimentacao>(d) : null;
  if (m?.operacaoId === operacaoId) return;
  if (m?.situacao !== 'ativa' || !m.parcelamentoId || !m.cartaoId || !m.faturaId) throw new ErroConhecido('Esta parcela não existe mais.');
  const refCompra = refDe(uid, 'parcelamentos', m.parcelamentoId);
  const [cartao, compra] = await Promise.all([lerCartao(t, uid, m.cartaoId), t.get(refCompra)]);
  if (cartao.faturasPagas.includes(m.faturaMes)) throw new ErroConhecido(FATURA_PAGA);
  const diferenca = valorCentavos - m.valorCentavos;
  if (!diferenca) return;
  const antiga = compra.data() as Omit<Parcelamento, 'id'>, efeitos = { [m.faturaId]: diferenca };
  const gravarFaturas = await prepararFaturas(t, uid, efeitos, operacaoId);
  gravarFaturas();
  t.update(d.ref, { valorCentavos, operacaoId, atualizadoEm: serverTimestamp() });
  t.update(refCompra, { valorTotalCentavos: antiga.valorTotalCentavos + diferenca, operacaoId, atualizadoEm: serverTimestamp() });
  registrar(t, uid, operacaoId, 'editar_movimentacao', id, efeitos, { [id]: semId(m), [m.parcelamentoId]: antiga });
}));
