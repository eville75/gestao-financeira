import { describe, expect, it } from 'vitest';
import { chaveDaCategoria } from '../../src/dominio/categorias';
import { dataExiste, diaPorExtenso, somarDias, somarMeses } from '../../src/dominio/datas';
import { digitar, lerValor, reais, VALOR_MAXIMO } from '../../src/dominio/dinheiro';
import { camposDaMovimentacao, dadosDoRascunho, efeitosNasContas, errosDoPasso, filtrar, resumir, type DadosLancamento, type Rascunho } from '../../src/dominio/movimentacoes';

const pix: DadosLancamento = { tipo: 'despesa', descricao: ' Feira ', valorCentavos: 5000, data: '2026-12-30', status: 'efetivada', categoriaId: 'mercado', formaPagamento: 'pix', contaId: 'a', contaDestinoId: null };
const mov = (x: Partial<DadosLancamento> = {}) => camposDaMovimentacao({ ...pix, ...x });

describe('dinheiro', () => {
  it('mostra em reais', () => { expect(reais(123456789)).toBe('R$\u00a01.234.567,89'); expect(reais(-5)).toBe('− R$\u00a00,05'); });
  it('lê o que a pessoa escreve', () => {
    for (const [t, c] of [['1.234,56', 123456], ['1234.56', 123456], ['1.234', 123400], ['R$ 10', 1000], ['0,5', 50], ['', 0]] as const) expect(lerValor(t)).toBe(c);
    for (const t of ['abc', '1,234,5', '10,999', '99999999999', '-5']) expect(lerValor(t)).toBeNull();
  });
  it('teclado empurra centavos e respeita o máximo', () => {
    expect(['4', '5', '9', '0'].reduce(digitar, 0)).toBe(4590); expect(digitar(4590, 'apagar')).toBe(459); expect(digitar(VALOR_MAXIMO, '1')).toBe(VALOR_MAXIMO);
  });
});

describe('datas', () => {
  it('atravessa mês e ano', () => { expect(somarDias('2026-12-31', 1)).toBe('2027-01-01'); expect(somarDias('2028-03-01', -1)).toBe('2028-02-29'); expect(somarMeses('2026-01', -1)).toBe('2025-12'); });
  it('recusa datas que não existem', () => { expect(dataExiste('2026-02-31')).toBe(false); expect(dataExiste('0026-01-01')).toBe(false); expect(dataExiste('2028-02-29')).toBe(true); });
  it('escreve o dia', () => { expect(diaPorExtenso('2026-12-30', '2026-12-31')).toBe('Ontem'); expect(diaPorExtenso('2026-03-05', '2026-12-31')).toBe('5 de março de 2026'); });
});

describe('efeito nos saldos (RN02)', () => {
  it('despesa tira, receita põe, prevista não mexe', () => {
    expect(efeitosNasContas(null, mov())).toEqual({ a: -5000 }); expect(efeitosNasContas(null, mov({ tipo: 'receita' }))).toEqual({ a: 5000 }); expect(efeitosNasContas(null, mov({ status: 'prevista' }))).toEqual({});
  });
  it('transferência move sem criar dinheiro', () => { expect(efeitosNasContas(null, mov({ tipo: 'transferencia', contaDestinoId: 'b' }))).toEqual({ a: -5000, b: 5000 }); });
  it('edição só leva a diferença, inclusive ao trocar de conta', () => {
    expect(efeitosNasContas(mov(), mov({ valorCentavos: 7000 }))).toEqual({ a: -2000 }); expect(efeitosNasContas(mov(), mov({ contaId: 'b' }))).toEqual({ a: 5000, b: -5000 }); expect(efeitosNasContas(mov(), mov({ descricao: 'x' }))).toEqual({});
  });
  it('inverter a transferência conta em dobro', () => { expect(efeitosNasContas(mov({ tipo: 'transferencia', contaDestinoId: 'b' }), mov({ tipo: 'transferencia', contaId: 'b', contaDestinoId: 'a' }))).toEqual({ a: 10000, b: -10000 }); });
  it('excluir devolve', () => { expect(efeitosNasContas(mov(), { ...mov(), situacao: 'excluida' })).toEqual({ a: 5000 }); });
});

it('resumo do mês ignora previstas e transferências', () => {
  expect(resumir([mov(), mov({ status: 'prevista' }), mov({ tipo: 'transferencia', contaDestinoId: 'b' }), mov({ tipo: 'receita', valorCentavos: 9000 })])).toEqual({ entrou: 9000, saiu: 5000, resultado: 4000 });
});
it('campos deduzidos: competência, descrição padrão e nada de sobra entre tipos', () => {
  expect(mov().competencia).toBe('2026-12'); expect(mov().descricao).toBe('Feira');
  expect(mov({ tipo: 'transferencia', descricao: '', contaDestinoId: 'b' })).toMatchObject({ descricao: 'Transferência', categoriaId: null, formaPagamento: null }); expect(mov({ tipo: 'receita' }).formaPagamento).toBeNull();
});
it('procura sem ligar para acento e maiúscula', () => {
  const l = [mov({ descricao: 'Farmácia São João' }), mov({ descricao: 'Feira' })];
  expect(filtrar(l, { busca: 'farmacia SAO', tipo: '', categoriaId: '' })).toHaveLength(1); expect(filtrar(l, { busca: '', tipo: 'receita', categoriaId: '' })).toHaveLength(0);
});
it('chave da categoria iguala nomes parecidos', () => { expect(chaveDaCategoria('despesa', ' Saúde & Bem-estar ')).toBe('despesa_saude-bem-estar'); expect(chaveDaCategoria('despesa', '!!!')).toBeNull(); });

describe('formulário', () => {
  const r: Rascunho = { id: 'm', operacaoId: 'o', original: null, tipo: 'despesa', valorCentavos: 100, categoriaId: 'mercado', descricao: 'Pão', descricaoAutomatica: '', formaPagamento: 'pix', contaId: 'a', contaDestinoId: '', quando: 'hoje', outraData: '', jaAconteceu: true, cartaoId: '', parcelas: 1, emAndamento: false, proximaParcela: 0, naFechada: false };
  it('aponta o que falta em cada passo', () => {
    expect(errosDoPasso({ ...r, valorCentavos: 0 }, '2026-12-31', 1)).toHaveProperty('valor'); expect(errosDoPasso({ ...r, descricao: ' ' }, '2026-12-31', 2)).toHaveProperty('descricao');
    expect(errosDoPasso({ ...r, tipo: 'transferencia', contaDestinoId: 'a' }, '2026-12-31', 2)).toHaveProperty('destino'); expect(errosDoPasso(r, '', 3)).toHaveProperty('quando'); expect(errosDoPasso(r, '2026-12-31', 3)).toEqual({});
  });
  it('data futura fica prevista mesmo marcada como paga', () => { expect(dadosDoRascunho(r, '2027-01-01', '2026-12-31').status).toBe('prevista'); expect(dadosDoRascunho(r, '2026-12-31', '2026-12-31').status).toBe('efetivada'); });
});
