import { dataExiste, hoje, mesDe } from './datas';
import { ehCredito, idDaFatura, type Ciclo } from './faturas';
import type { Categoria, Centavos, Conta, DataCivil, FormaEmConta, ModoCofrinho, Movimentacao, TipoMovimentacao } from './tipos';

export const NOME_TIPO: Record<TipoMovimentacao, string> = { despesa: 'Despesa', receita: 'Receita', transferencia: 'Transferência' };
export const NOME_FORMA = { pix: 'Pix', debito: 'Débito', dinheiro: 'Dinheiro', boleto: 'Boleto', credito: 'Crédito' } as const;
export type Forma = FormaEmConta | 'credito';
export const FORMAS: Forma[] = ['pix', 'debito', 'credito', 'dinheiro', 'boleto'];

/** O que a pessoa informa. Os demais campos do documento são deduzidos daqui. */
export interface DadosLancamento {
  tipo: TipoMovimentacao; descricao: string; valorCentavos: Centavos; data: DataCivil;
  status: 'prevista' | 'efetivada'; categoriaId: string | null; formaPagamento: Forma | null;
  /** Vazia em compra no crédito. */ contaId: string; /** Só em compra no crédito. */ cartaoId?: string | null;
  contaDestinoId: string | null; cofrinho?: ModoCofrinho;
}

/** Campos do documento sem operação e carimbos, que são postos na gravação. `ciclo` é a fatura da compra no crédito. */
export function camposDaMovimentacao(d: DadosLancamento, ciclo: Ciclo | null = null) {
  const credito = ciclo && d.cartaoId ? { cartaoId: d.cartaoId, faturaId: idDaFatura(d.cartaoId, ciclo.mes), faturaMes: ciclo.mes } : null;
  const transferencia = d.tipo === 'transferencia';
  return {
    tipo: d.tipo,
    descricao: d.descricao.trim() || NOME_TIPO[d.tipo],
    valorCentavos: d.valorCentavos,
    data: d.data,
    competencia: ciclo?.competencia ?? mesDe(d.data), // RN01: no cartão, o mês do vencimento; sem cartão, o da movimentação
    status: d.status,
    situacao: 'ativa' as const,
    categoriaId: transferencia ? null : d.categoriaId,
    formaPagamento: d.tipo === 'despesa' ? d.formaPagamento : null,
    contaId: credito ? null : d.contaId,
    contaDestinoId: transferencia ? d.contaDestinoId : null,
    cartaoId: null, faturaId: null, faturaMes: null, ...credito,
    parcelamentoId: null, parcelaNumero: null, parcelasTotal: null,
    ...(d.cofrinho ? { cofrinho: d.cofrinho } : {}),
  };
}

type ParaEfeito = Pick<Movimentacao, 'tipo' | 'valorCentavos' | 'contaId' | 'contaDestinoId' | 'status' | 'situacao'>;

/** RN02: quanto cada saldo muda quando `antes` vira `depois`. Contas sem mudança ficam de fora. */
export function efeitosNasContas(antes: ParaEfeito | null, depois: ParaEfeito | null): Record<string, Centavos> {
  const total: Record<string, Centavos> = {};
  const somar = (m: ParaEfeito | null, sinal: 1 | -1) => {
    if (!m || m.situacao !== 'ativa' || m.status !== 'efetivada' || !m.contaId) return;
    const naConta = m.tipo === 'receita' ? m.valorCentavos : -m.valorCentavos;
    total[m.contaId] = (total[m.contaId] ?? 0) + sinal * naConta;
    if (m.contaDestinoId) total[m.contaDestinoId] = (total[m.contaDestinoId] ?? 0) + sinal * m.valorCentavos;
  };
  somar(antes, -1);
  somar(depois, 1);
  return Object.fromEntries(Object.entries(total).filter(([, v]) => v !== 0));
}

/** RN06: dinheiro sai de conta em espécie; Pix, débito e boleto, de conta bancária. */
export const contaServeParaForma = (conta: Pick<Conta, 'tipo'>, forma: Forma | null) =>
  forma === null || (conta.tipo === 'dinheiro') === (forma === 'dinheiro');

/** Receitas, despesas e resultado do mês, só com o que foi efetivado (RF054 a RF056). Devolução diminui as despesas. */
export function resumir(movs: Pick<Movimentacao, 'tipo' | 'status' | 'situacao' | 'valorCentavos'>[]) {
  let entrou = 0, saiu = 0;
  for (const m of movs) {
    if (m.situacao !== 'ativa' || m.status !== 'efetivada') continue;
    if (m.tipo === 'receita') entrou += m.valorCentavos;
    if (m.tipo === 'despesa') saiu += ehCredito(m) ? -m.valorCentavos : m.valorCentavos;
  }
  return { entrou, saiu, resultado: entrou - saiu };
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface Filtro { busca: string; mes: string; tipo: '' | TipoMovimentacao; categoriaId: string }
export function filtrar<T extends Pick<Movimentacao, 'descricao' | 'tipo' | 'categoriaId'>>(movs: T[], f: Omit<Filtro, 'mes'>): T[] {
  const termo = semAcento(f.busca.trim());
  return movs.filter(m => (!f.tipo || m.tipo === f.tipo) && (!f.categoriaId || m.categoriaId === f.categoriaId)
    && (!termo || semAcento(m.descricao).includes(termo)));
}

// ---------- Preenchimento do lançamento ----------

export interface Rascunho {
  /** Ids sorteados ao abrir o formulário: reenviar o mesmo rascunho não duplica (RNF029). */
  id: string; operacaoId: string;
  original: Movimentacao | null;
  tipo: TipoMovimentacao; valorCentavos: Centavos;
  categoriaId: string; descricao: string; descricaoAutomatica: string;
  formaPagamento: Forma | ''; contaId: string; contaDestinoId: string;
  cartaoId: string; parcelas: number;
  /** Compra que já estava em andamento: `proximaParcela` é a primeira que falta pagar, e cai na fatura aberta ou na que já fechou. */
  emAndamento: boolean; proximaParcela: number; naFechada: boolean;
  quando: 'hoje' | 'ontem' | 'outra'; outraData: string; jaAconteceu: boolean;
}

export type CampoLancamento = 'valor' | 'categoria' | 'descricao' | 'conta' | 'destino' | 'forma' | 'quando' | 'cartao' | 'parcela';
export type Passo = 1 | 2 | 3;

export const noCredito = (r: Pick<Rascunho, 'tipo' | 'formaPagamento'>) => r.tipo === 'despesa' && r.formaPagamento === 'credito';

export function errosDoPasso(r: Rascunho, data: string, passo: Passo, ref = hoje()): Partial<Record<CampoLancamento, string>> {
  const transferencia = r.tipo === 'transferencia';
  if (passo === 1) return r.valorCentavos > 0 ? {} : { valor: 'Digite um valor para continuar.' };
  if (passo === 2) {
    if (transferencia) {
      if (!r.contaId) return { conta: 'Escolha de onde sai.' };
      return r.contaDestinoId && r.contaDestinoId !== r.contaId ? {} : { destino: 'Escolha para onde vai.' };
    }
    if (!r.categoriaId) return { categoria: 'Escolha uma categoria.' };
    return r.descricao.trim() ? {} : { descricao: 'Escreva uma descrição curta.' };
  }
  if (r.tipo === 'despesa' && !r.formaPagamento) return { forma: 'Escolha como você pagou.' };
  if (noCredito(r)) {
    if (!r.cartaoId) return { cartao: 'Escolha o cartão.' };
    if (r.parcelas > 1 && r.emAndamento && !r.proximaParcela) return { parcela: 'Escolha a próxima parcela a pagar.' };
    if (dataExiste(data) && data > ref) return { quando: 'Compra no cartão precisa ser de hoje ou de antes.' };
  } else if (!transferencia && !r.contaId) return { conta: 'Escolha a conta.' };
  return dataExiste(data) ? {} : { quando: data ? 'Essa data não é válida.' : 'Escolha a data.' };
}

export const dadosDoRascunho = (r: Rascunho, data: DataCivil, hoje: DataCivil): DadosLancamento => ({
  tipo: r.tipo, descricao: r.descricao, valorCentavos: r.valorCentavos, data,
  status: !noCredito(r) && (data > hoje || !r.jaAconteceu) ? 'prevista' : 'efetivada',
  categoriaId: r.categoriaId || null, formaPagamento: r.formaPagamento || null,
  contaId: noCredito(r) ? '' : r.contaId, contaDestinoId: r.contaDestinoId || null, cartaoId: noCredito(r) ? r.cartaoId : null,
});

export const categoriasPara = (cats: Categoria[], tipo: TipoMovimentacao, atual?: string) =>
  cats.filter(c => c.tipo === tipo && (c.ativa || c.id === atual));
