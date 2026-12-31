import { hoje, mesDe } from '../dominio/datas';
import { observarCategorias } from './categorias';
import { observarContas } from './contas';
import { observarMovimentacoes, type Consulta } from './movimentacoes';

/** As duas consultas da tela inicial. */
export const consultasDoInicio = (dia: string): [doMes: Consulta, recentes: Consulta] => [{ mes: mesDe(dia) }, { ateData: dia, limite: 6 }];

/**
 * Pede os dados da tela inicial enquanto a permissão ainda está sendo conferida, em vez de um pedido por vez.
 * O banco só responde a quem tem permissão, e a tela aproveita a mesma escuta quando abrir.
 */
export function adiantarInicio(uid: string) {
  const nada = () => {};
  const parar = [observarContas(uid, nada, nada), observarCategorias(uid, nada, nada), ...consultasDoInicio(hoje()).map(c => observarMovimentacoes(uid, c, nada, nada))];
  const t = setTimeout(() => parar.forEach(f => f()), 15_000);
  return () => { clearTimeout(t); parar.forEach(f => f()); };
}
