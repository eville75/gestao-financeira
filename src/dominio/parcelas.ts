import { somarMeses } from './datas';
import type { Cartao, Centavos, DataCivil, Mes, Movimentacao, Parcelamento } from './tipos';

/** O formulário oferece até 48; as regras do banco aceitam até 72. */
export const MAXIMO_PARCELAS = 48;

/** RF045: partes iguais, com a diferença de centavos na última. */
export const valorDaParcela = (total: Centavos, parcelas: number, numero: number): Centavos => {
  const parte = Math.floor(total / parcelas);
  return numero < parcelas ? parte : total - parte * (parcelas - 1);
};

export interface DadosParcelamento {
  descricao: string; categoriaId: string; cartaoId: string; data: DataCivil; valorTotalCentavos: Centavos;
  parcelasTotal: number; /** Maior que 1 quando as anteriores foram pagas antes de usar o aplicativo (RF046). */ parcelaInicial: number;
  /** Fatura da parcela inicial. */ primeiroMes: Mes;
}
/** Parcelas a gravar, uma por fatura, a partir da inicial. */
export const gerarParcelas = (d: Pick<DadosParcelamento, 'valorTotalCentavos' | 'parcelasTotal' | 'parcelaInicial' | 'primeiroMes'>) =>
  Array.from({ length: d.parcelasTotal - d.parcelaInicial + 1 }, (_, i) => {
    const numero = d.parcelaInicial + i;
    return { numero, mes: somarMeses(d.primeiroMes, i), valorCentavos: valorDaParcela(d.valorTotalCentavos, d.parcelasTotal, numero) };
  });

/** Quanto já foi pago e quanto falta, conforme as faturas pagas do cartão (RF041, RF044). */
export function progresso(p: Pick<Parcelamento, 'parcelaInicial'>, parcelas: Pick<Movimentacao, 'situacao' | 'faturaMes' | 'valorCentavos'>[], cartao: Pick<Cartao, 'faturasPagas'> | undefined) {
  let pagas = p.parcelaInicial - 1, faltam = 0, valorQueFalta = 0, canceladas = 0;
  for (const m of parcelas) {
    if (m.situacao === 'cancelada') canceladas++;
    if (m.situacao !== 'ativa') continue;
    if (cartao?.faturasPagas.includes(m.faturaMes!)) pagas++;
    else { faltam++; valorQueFalta += m.valorCentavos; }
  }
  return { pagas, faltam, valorQueFalta, canceladas };
}

/** Uma linha por compra: as parcelas têm todas a mesma data e encheriam a lista. */
export interface CompraParcelada extends Pick<Parcelamento, 'descricao' | 'categoriaId' | 'criadoEm'> { tipo: 'despesa'; data: DataCivil; parcelamento: Parcelamento }
export type Linha = Movimentacao | CompraParcelada;
export const comoLinha = (p: Parcelamento): CompraParcelada => ({ tipo: 'despesa', descricao: p.descricao, categoriaId: p.categoriaId, criadoEm: p.criadoEm, data: p.dataCompra, parcelamento: p });

/** Mais recente primeiro; no mesmo dia, o último cadastrado vem antes. Cada lista já vem cortada em `limite`. */
export const juntarLinhas = (movs: Movimentacao[], compras: Parcelamento[], limite?: number): Linha[] =>
  [...movs, ...compras.map(comoLinha)].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.toMillis() - a.criadoEm.toMillis()).slice(0, limite);
