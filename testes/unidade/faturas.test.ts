import { describe, expect, it } from 'vitest';
import { cicloDaData, cicloDoMes, diaNoMes, efeitosNasFaturas, prazo, statusDaFatura, temSobra, trocarDias } from '../../src/dominio/faturas';
import { camposDaMovimentacao, errosDoPasso, dadosDoRascunho, resumir, type Rascunho } from '../../src/dominio/movimentacoes';
import { gerarParcelas, juntarLinhas, progresso } from '../../src/dominio/parcelas';
import type { DiasDoCartao, Movimentacao, Parcelamento } from '../../src/dominio/tipos';
import { somarDias } from '../../src/dominio/datas';

const dias = (diaFechamento: number, diaVencimento: number, compraNoDiaDoFechamento: DiasDoCartao['compraNoDiaDoFechamento'] = 'fatura_atual'): DiasDoCartao => ({ diaFechamento, diaVencimento, compraNoDiaDoFechamento });

describe('ciclo da fatura', () => {
  it('compra no dia do fechamento segue a escolha do cartão', () => {
    expect(cicloDaData(dias(10, 20), '2026-12-10').mes).toBe('2026-12');
    expect(cicloDaData(dias(10, 20, 'proxima_fatura'), '2026-12-10').mes).toBe('2027-01');
    expect(cicloDaData(dias(10, 20, 'proxima_fatura'), '2026-12-09').mes).toBe('2026-12');
  });
  it('vencimento cai no mesmo mês ou no seguinte, e define a competência', () => {
    expect(cicloDoMes(dias(10, 20), '2026-12')).toMatchObject({ inicioCiclo: '2026-11-11', fimCiclo: '2026-12-10', dataVencimento: '2026-12-20', competencia: '2026-12' });
    expect(cicloDoMes(dias(28, 5), '2026-12')).toMatchObject({ dataVencimento: '2027-01-05', competencia: '2027-01' });
  });
  it('meses curtos usam o último dia (RN12)', () => {
    expect(diaNoMes('2027-02', 31)).toBe('2027-02-28'); expect(diaNoMes('2028-02', 30)).toBe('2028-02-29');
    expect(cicloDoMes(dias(31, 7), '2027-02')).toMatchObject({ inicioCiclo: '2027-02-01', dataFechamento: '2027-02-28', dataVencimento: '2027-03-07' });
    expect(cicloDoMes(dias(20, 31), '2027-04').dataVencimento).toBe('2027-04-30');
  });
  it('todo dia cai em exatamente uma fatura, sem buraco nem sobra', () => {
    for (const c of [dias(1, 10), dias(1, 10, 'proxima_fatura'), dias(15, 5), dias(29, 9, 'proxima_fatura'), dias(30, 31), dias(31, 1, 'proxima_fatura')])
      for (let d = '2027-01-01'; d < '2028-04-01'; d = somarDias(d, 1)) {
        const f = cicloDaData(c, d);
        expect(d >= f.inicioCiclo && d <= f.fimCiclo && f.dataFechamento.startsWith(f.mes) && f.dataVencimento >= f.dataFechamento).toBe(true);
        expect(cicloDoMes(c, f.mes)).toEqual(f);
      }
  });
  it('situação e prazo', () => {
    const f = { ...cicloDoMes(dias(10, 20), '2026-12'), pagamentoId: null };
    expect(['2026-11-10', '2026-12-10', '2026-12-11', '2026-12-20', '2026-12-21'].map(d => statusDaFatura(f, d))).toEqual(['futura', 'aberta', 'fechada', 'fechada', 'vencida']);
    expect(statusDaFatura({ ...f, pagamentoId: 'p' }, '2027-01-30')).toBe('paga');
    expect(prazo('2026-12-20', '2026-12-20')).toBe('vence hoje'); expect(prazo('2027-01-02', '2026-12-31')).toBe('vence em 2 dias'); expect(prazo('2026-12-20', '2026-12-21')).toBe('venceu ontem');
  });
});

describe('troca dos dias do cartão (RN09)', () => {
  const antigo = dias(10, 20), troca = trocarDias(antigo, dias(25, 5), '2026-12-31')!, novo = { ...dias(25, 5), anteriores: troca.anteriores };
  it('fatura aberta e antigas não mudam; a seguinte começa onde a aberta termina', () => {
    expect(troca.ate).toBe('2027-01');
    for (const m of ['2026-05', '2026-12', '2027-01']) expect(cicloDoMes(novo, m)).toEqual(cicloDoMes(antigo, m));
    expect(cicloDoMes(novo, '2027-02')).toMatchObject({ inicioCiclo: '2027-01-11', fimCiclo: '2027-02-25', dataVencimento: '2027-03-05' });
  });
  it('trocar de novo no mesmo ciclo não perde o original', () => {
    expect(trocarDias(novo, dias(3, 9), '2026-12-31')!.anteriores).toEqual(troca.anteriores);
    expect(trocarDias(novo, dias(3, 9), '2027-03-01')!.anteriores).toHaveLength(2);
    expect(trocarDias(novo, dias(25, 5), '2026-12-31')).toBeNull();
  });
  it('adiantar o fechamento sobre o fim do anterior não inverte o ciclo', () => {
    const t = trocarDias(dias(31, 7), dias(1, 7, 'proxima_fatura'), '2027-01-15')!, c = { ...dias(1, 7, 'proxima_fatura'), anteriores: t.anteriores };
    const vazia = cicloDoMes(c, '2027-02'); expect(vazia.inicioCiclo <= vazia.fimCiclo).toBe(true);
    expect(cicloDaData(c, '2027-01-31').mes).toBe('2027-01'); expect(cicloDaData(c, '2027-02-01').mes).toBe('2027-03');
  });
});

describe('parcelas', () => {
  it('soma sempre o total, com a diferença na última', () => {
    for (const [total, n] of [[10000, 3], [1000001, 48], [100, 7]]) expect(gerarParcelas({ valorTotalCentavos: total, parcelasTotal: n, parcelaInicial: 1, primeiroMes: '2026-12' }).reduce((s, p) => s + p.valorCentavos, 0)).toBe(total);
    expect(gerarParcelas({ valorTotalCentavos: 10000, parcelasTotal: 3, parcelaInicial: 1, primeiroMes: '2026-12' })).toEqual([{ numero: 1, mes: '2026-12', valorCentavos: 3333 }, { numero: 2, mes: '2027-01', valorCentavos: 3333 }, { numero: 3, mes: '2027-02', valorCentavos: 3334 }]);
  });
  it('em andamento gera só as que faltam', () => { expect(gerarParcelas({ valorTotalCentavos: 100000, parcelasTotal: 10, parcelaInicial: 9, primeiroMes: '2026-12' }).map(p => p.numero)).toEqual([9, 10]); });
  it('progresso conta as pagas antes, as pagas aqui e as canceladas', () => {
    const p = (faturaMes: string, situacao: Movimentacao['situacao'] = 'ativa') => ({ faturaMes, situacao, valorCentavos: 100 });
    expect(progresso({ parcelaInicial: 3 }, [p('2026-11'), p('2026-12'), p('2027-01', 'cancelada')], { faturasPagas: ['2026-11'] })).toEqual({ pagas: 3, faltam: 1, valorQueFalta: 100, canceladas: 1 });
  });
  it('a compra parcelada entra uma vez na lista, na ordem da data', () => {
    const em = (n: number) => ({ toMillis: () => n });
    const l = juntarLinhas([{ id: 'a', data: '2026-12-30', criadoEm: em(1) }, { id: 'b', data: '2026-12-01', criadoEm: em(2) }] as never, [{ id: 'p', dataCompra: '2026-12-10', criadoEm: em(3) }] as unknown as Parcelamento[], 2);
    expect(l.map(x => x.data)).toEqual(['2026-12-30', '2026-12-10']);
  });
});

describe('compra no crédito', () => {
  const r: Rascunho = { id: 'm', operacaoId: 'o', original: null, tipo: 'despesa', valorCentavos: 5000, categoriaId: 'mercado', descricao: 'Feira', descricaoAutomatica: '', formaPagamento: 'credito', contaId: 'a', contaDestinoId: '', quando: 'hoje', outraData: '', jaAconteceu: false, cartaoId: 'k', parcelas: 1, emAndamento: false, proximaParcela: 0, naFechada: false };
  it('vale desde já, conta no mês do vencimento e guarda a data real', () => {
    const d = dadosDoRascunho(r, '2026-12-30', '2026-12-31'); expect(d).toMatchObject({ status: 'efetivada', contaId: '', cartaoId: 'k' });
    expect(camposDaMovimentacao(d, cicloDaData(dias(28, 5), d.data))).toMatchObject({ data: '2026-12-30', competencia: '2027-02', faturaId: 'k_2027-01', faturaMes: '2027-01', contaId: null });
  });
  it('pede cartão, próxima parcela e data que já passou', () => {
    expect(errosDoPasso({ ...r, cartaoId: '' }, '2026-12-31', 3, '2026-12-31')).toHaveProperty('cartao'); expect(errosDoPasso({ ...r, parcelas: 3, emAndamento: true }, '2026-12-31', 3, '2026-12-31')).toHaveProperty('parcela');
    expect(errosDoPasso(r, '2027-01-01', 3, '2026-12-31')).toHaveProperty('quando'); expect(errosDoPasso(r, '2026-12-31', 3, '2026-12-31')).toEqual({});
  });
  it('trocar de fatura tira de uma e põe na outra', () => {
    const m = (faturaId: string | null, valorCentavos = 5000) => ({ faturaId, valorCentavos, status: 'efetivada', situacao: 'ativa' }) as const;
    expect(efeitosNasFaturas(m('a'), m('b'))).toEqual({ a: -5000, b: 5000 }); expect(efeitosNasFaturas(m('a'), m('a', 6000))).toEqual({ a: 1000 }); expect(efeitosNasFaturas(m(null), m('a'))).toEqual({ a: 5000 }); expect(efeitosNasFaturas(m('a'), m('a'))).toEqual({});
  });
  it('devolução diminui a fatura e os gastos; sobra passa de uma fatura para outra', () => {
    const c = { cartaoId: 'k', faturaId: 'k_2027-01', valorCentavos: 5000, status: 'efetivada', situacao: 'ativa', compraId: 'x' } as const;
    expect(efeitosNasFaturas(null, c)).toEqual({ 'k_2027-01': -5000 }); expect(efeitosNasFaturas(c, { ...c, situacao: 'excluida' })).toEqual({ 'k_2027-01': 5000 });
    const s = { ...c, compraId: undefined, sobraDe: '2026-12' }; expect(efeitosNasFaturas(null, s)).toEqual({ 'k_2027-01': -5000, 'k_2026-12': 5000 });
    expect(resumir([{ ...c, tipo: 'despesa', valorCentavos: 8000, compraId: undefined }, { ...c, tipo: 'despesa' }, { ...s, tipo: 'transferencia' }] as never).saiu).toBe(3000);
    const f = cicloDoMes(dias(10, 20), '2026-12'); expect([[-1, '2026-12-11'], [-1, '2026-12-10'], [0, '2026-12-11']].map(([t, d]) => temSobra({ ...f, totalCentavos: t as number }, d as string))).toEqual([true, false, false]);
  });
});
