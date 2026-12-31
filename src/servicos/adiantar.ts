import { hoje, mesDe, somarDias } from '../dominio/datas';
import { observarCartoes } from './cartoes';
import { observarCategorias } from './categorias';
import { observarContas } from './contas';
import { observarFaturasSemPagamento } from './faturas';
import { observarMovimentacoes, type Consulta } from './movimentacoes';
import { observarParcelamentos } from './parcelamentos';

/** Quantos lançamentos recentes a tela inicial mostra. */
export const RECENTES = 6;
export const limiteDasFaturas = (dia: string) => somarDias(dia, 70);
/** As consultas de lançamentos da tela inicial. */
export const consultasDoInicio = (dia: string): [doMes: Consulta, recentes: Consulta] => [{ mes: mesDe(dia) }, { ateData: dia, limite: RECENTES, semParcelas: true }];

/**
 * Pede os dados da tela inicial enquanto a permissão ainda está sendo conferida, em vez de um pedido por vez.
 * O banco só responde a quem tem permissão, e a tela aproveita a mesma escuta quando abrir.
 */
export function adiantarInicio(uid: string) {
  const nada = () => {};
  const parar = [observarContas(uid, nada, nada), observarCategorias(uid, nada, nada), observarCartoes(uid, nada, nada), observarFaturasSemPagamento(uid, limiteDasFaturas(hoje()), nada, nada), observarParcelamentos(uid, RECENTES, nada, nada),
    ...consultasDoInicio(hoje()).map(c => observarMovimentacoes(uid, c, nada, nada))];
  const t = setTimeout(() => parar.forEach(f => f()), 15_000);
  return () => { clearTimeout(t); parar.forEach(f => f()); };
}
