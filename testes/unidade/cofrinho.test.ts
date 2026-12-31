import { expect, test } from 'vitest';
import { efeitoDevolver, erroDoValor, resumoDevolucao } from '../../src/dominio/cofrinho';
import { camposDaMovimentacao, efeitosNasContas, resumir } from '../../src/dominio/movimentacoes';

const mov = (cofrinho: 'guardar' | 'tirar' | 'devolver', valorCentavos: number) => camposDaMovimentacao({ tipo: 'transferencia', cofrinho, descricao: '', valorCentavos, data: '2026-12-31', status: 'efetivada',
  categoriaId: null, formaPagamento: null, contaId: cofrinho === 'tirar' ? 'cofre' : 'banco', contaDestinoId: cofrinho === 'tirar' ? 'banco' : 'cofre' });

test('movimento de cofrinho não é receita nem despesa', () => {
  const m = mov('tirar', 5000);
  expect(resumir([m, mov('guardar', 900)])).toEqual({ entrou: 0, saiu: 0, resultado: 0 });
  expect(efeitosNasContas(null, m as never)).toEqual({ cofre: -5000, banco: 5000 });
});
test('tirar cria pendência, devolver diminui e guardar não mexe nela', () => {
  expect([efeitoDevolver('tirar', 50), efeitoDevolver('devolver', 50), efeitoDevolver('guardar', 50), efeitoDevolver(undefined, 50)]).toEqual([50, -50, 0, 0]);
  expect(resumoDevolucao([mov('tirar', 300), mov('devolver', 100), mov('guardar', 900)] as never)).toEqual({ tirado: 300, devolvido: 100 });
});
test('limites de valor', () => {
  const c = { saldoAtualCentavos: 1000, aDevolverCentavos: 200 };
  expect(erroDoValor('tirar', 1001, c)).toBeTruthy(); expect(erroDoValor('tirar', 1000, c)).toBeUndefined();
  expect(erroDoValor('devolver', 201, c)).toBeTruthy(); expect(erroDoValor('devolver', 200, c)).toBeUndefined();
  expect(erroDoValor('guardar', 0, c)).toBeTruthy(); expect(erroDoValor('guardar', null, c)).toBeTruthy();
});
