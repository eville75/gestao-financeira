// Modelo de dados da Gestão Financeira (Etapa 1).
// `id` é o id do documento: é acrescentado na leitura e nunca gravado.
// Valores: inteiros em centavos. DataCivil: 'AAAA-MM-DD'. Mes: 'AAAA-MM'.
import type { Timestamp } from 'firebase/firestore';

export type Centavos = number;
export type DataCivil = string;
export type Mes = string;

interface Carimbos { criadoEm: Timestamp; atualizadoEm: Timestamp }

/** autorizados/{email em minúsculas} */
export interface Autorizado { id: string; papel: 'admin' | 'usuario'; ativo: boolean; criadoEm: Timestamp; criadoPor: string }

/** codigosSuporte/{codigo}: 8 números sorteados pelo aplicativo; vale 30 minutos */
export interface CodigoSuporte { id: string; uid: string; criadoEm: Timestamp; expiraEm: Timestamp; usadoPor: string | null; usadoEm: Timestamp | null;
  encerradoPor: string | null; encerradoEm: Timestamp | null }

/** usuarios/{uid}/suporte/atual: leitura liberada a um administrador; apagar encerra o acesso */
export interface AcessoSuporte { codigo: string; tecnicoUid: string; iniciadoEm: Timestamp; expiraEm: Timestamp }

/** usuarios/{uid} */
export interface Usuario extends Carimbos { nome: string; email: string; tema?: 'claro' | 'escuro' | 'automatico'; cienciaPrivacidadeEm: Timestamp }

/** usuarios/{uid}/contas/{contaId} */
export interface Conta extends Carimbos {
  id: string;
  nome: string; /** 'cofrinho' fica fora do saldo do dia a dia */ tipo: 'banco' | 'dinheiro' | 'cofrinho';
  /** Só em cofrinho: quanto foi tirado e ainda não voltou. */ aDevolverCentavos?: Centavos;
  saldoInicialCentavos: Centavos; saldoAtualCentavos: Centavos;
  ativa: boolean; emUso: boolean; operacaoId: string | null;
}

/** usuarios/{uid}/categorias/{categoriaId}; chave também reservada em chavesCategorias/{chave} */
export interface Categoria extends Carimbos { id: string; nome: string; tipo: 'receita' | 'despesa'; chave: string; ativa: boolean; emUso: boolean }
export interface ChaveCategoria { categoriaId: string }

/** usuarios/{uid}/cartoes/{cartaoId} */
export interface DiasDoCartao { diaFechamento: number; diaVencimento: number; compraNoDiaDoFechamento: 'fatura_atual' | 'proxima_fatura' }
export interface Cartao extends Carimbos, DiasDoCartao {
  id: string;
  nome: string; instituicao: string; /** '#rrggbb' */ cor: string;
  /** Dias que valiam para as faturas que fecham até o mês `ate`, do mais antigo ao mais novo (RN09). */ anteriores?: (DiasDoCartao & { ate: Mes })[];
  contaPagamentoId: string; faturasPagas: Mes[]; ativo: boolean; emUso: boolean; operacaoId: string | null;
}

/** usuarios/{uid}/faturas/{cartaoId}_{mes do fechamento} */
export interface Fatura extends Carimbos {
  id: string;
  cartaoId: string; mes: Mes; inicioCiclo: DataCivil; fimCiclo: DataCivil;
  dataFechamento: DataCivil; dataVencimento: DataCivil; competencia: Mes;
  totalCentavos: Centavos; pagamentoId: string | null; operacaoId: string;
}

/** usuarios/{uid}/pagamentosFatura/{pagamentoId} */
export interface PagamentoFatura {
  id: string;
  faturaId: string; cartaoId: string; contaId: string; valorCentavos: Centavos; data: DataCivil;
  situacao: 'efetivado' | 'estornado'; estornadoEm: Timestamp | null; operacaoId: string; criadoEm: Timestamp;
}

/** usuarios/{uid}/parcelamentos/{parcelamentoId} */
export interface Parcelamento extends Carimbos {
  id: string;
  descricao: string; valorTotalCentavos: Centavos; parcelasTotal: number; parcelaInicial: number;
  cartaoId: string; categoriaId: string; dataCompra: DataCivil;
  situacao: 'ativo' | 'cancelado' | 'excluido'; operacaoId: string;
}

interface MovimentacaoBase extends Carimbos {
  id: string;
  descricao: string; valorCentavos: Centavos; data: DataCivil; competencia: Mes;
  status: 'prevista' | 'efetivada'; situacao: 'ativa' | 'cancelada' | 'excluida'; operacaoId: string;
}
interface SemCartao { cartaoId: null; faturaId: null; faturaMes: null }
interface SemParcela { parcelamentoId: null; parcelaNumero: null; parcelasTotal: null }
interface ComParcela { parcelamentoId: string; parcelaNumero: number; parcelasTotal: number }

export type ModoCofrinho = 'guardar' | 'tirar' | 'devolver';
export type Receita = MovimentacaoBase & SemCartao & SemParcela &
  { tipo: 'receita'; categoriaId: string; formaPagamento: null; contaId: string; contaDestinoId: null };
export type Transferencia = MovimentacaoBase & SemCartao & SemParcela &
  { tipo: 'transferencia'; categoriaId: null; formaPagamento: null; contaId: string; contaDestinoId: string;
    /** Movimento de cofrinho; ausente nas transferências comuns. */ cofrinho?: ModoCofrinho; sobraDe?: undefined };
/** Leva para a fatura aberta o crédito que sobrou numa fatura encerrada. */
export type SobraDeFatura = MovimentacaoBase & SemParcela &
  { tipo: 'transferencia'; categoriaId: null; formaPagamento: null; contaId: null; contaDestinoId: null; cofrinho?: undefined;
    cartaoId: string; faturaId: string; faturaMes: Mes; /** Mês da fatura de onde o crédito saiu. */ sobraDe: Mes };
export type DespesaEmConta = MovimentacaoBase & SemCartao & SemParcela &
  { tipo: 'despesa'; categoriaId: string; formaPagamento: 'dinheiro' | 'pix' | 'debito' | 'boleto'; contaId: string; contaDestinoId: null };
export type DespesaNoCredito = MovimentacaoBase & (SemParcela | ComParcela) &
  { tipo: 'despesa'; categoriaId: string; formaPagamento: 'credito'; contaId: null; contaDestinoId: null;
    cartaoId: string; faturaId: string; faturaMes: Mes;
    /** Crédito de devolução: diminui a fatura e os gastos. É o id da compra ou, se `compraParcelada`, do parcelamento. */ compraId?: string; compraParcelada?: boolean };
/** usuarios/{uid}/movimentacoes/{id}; parcelas usam o id {parcelamentoId}_{parcelaNumero} */
export type Movimentacao = Receita | Transferencia | SobraDeFatura | DespesaEmConta | DespesaNoCredito;

export type TipoOperacao =
  | 'criar_movimentacao' | 'editar_movimentacao' | 'excluir_movimentacao' | 'devolver_compra'
  | 'criar_parcelamento' | 'editar_parcelamento' | 'cancelar_parcelamento' | 'excluir_parcelamento' | 'devolver_parcelamento'
  | 'pagar_fatura' | 'estornar_pagamento' | 'ajustar_saldo_inicial' | 'reprogramar_faturas';

export type TipoMovimentacao = Movimentacao['tipo'];
export type FormaEmConta = DespesaEmConta['formaPagamento'];

/** usuarios/{uid}/operacoes/{operacaoId}: só cresce, nunca muda */
export interface Operacao {
  tipo: TipoOperacao; alvoId: string; faturaMes: Mes | null;
  efeitosContas: Record<string, Centavos>; efeitosFaturas: Record<string, Centavos>;
  /** Quanto muda o que falta devolver em cada cofrinho; ausente nas demais operações. */ efeitosDevolver?: Record<string, Centavos>;
  /** Estado anterior dos documentos alterados, por id. */
  antes: Record<string, unknown>; criadoEm: Timestamp;
}

/** Situação da fatura: calculada, nunca gravada. */
export function situacaoFatura(f: Pick<Fatura, 'pagamentoId' | 'fimCiclo' | 'dataVencimento'>, hoje: DataCivil) {
  const status = f.pagamentoId ? 'paga' : hoje > f.fimCiclo ? 'fechada' : 'aberta';
  return { status, vencida: status === 'fechada' && hoje > f.dataVencimento } as const;
}
