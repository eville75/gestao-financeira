import { mesDe, somarDias, somarMeses } from './datas';
import { situacaoFatura, type Cartao, type Centavos, type DataCivil, type DiasDoCartao, type Fatura, type Mes, type Movimentacao } from './tipos';

export type Ciclo = Pick<Fatura, 'mes' | 'inicioCiclo' | 'fimCiclo' | 'dataFechamento' | 'dataVencimento' | 'competencia'>;
type ComDias = DiasDoCartao & Pick<Cartao, 'anteriores'>;

export const idDaFatura = (cartaoId: string, mes: Mes) => `${cartaoId}_${mes}`;

/** RN12: dia que o mês não tem vira o último dia dele. */
export function diaNoMes(mes: Mes, dia: number): DataCivil {
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(Math.min(dia, new Date(a, m, 0).getDate())).padStart(2, '0')}`;
}

/** RN09: cada fatura usa os dias que valiam para ela, mesmo que o cartão tenha mudado depois. */
const diasDe = (c: ComDias, mes: Mes): DiasDoCartao => c.anteriores?.find(a => mes <= a.ate) ?? c;
function fimDoCiclo(c: ComDias, mes: Mes): DataCivil {
  const { diaFechamento, compraNoDiaDoFechamento } = diasDe(c, mes);
  const fechamento = diaNoMes(mes, diaFechamento);
  return compraNoDiaDoFechamento === 'fatura_atual' ? fechamento : somarDias(fechamento, -1);
}

/** Datas da fatura que fecha em `mes`. O ciclo começa no dia seguinte ao fim do anterior. */
export function cicloDoMes(c: ComDias, mes: Mes): Ciclo {
  const { diaFechamento, diaVencimento } = diasDe(c, mes);
  const fimCiclo = fimDoCiclo(c, mes), inicio = somarDias(fimDoCiclo(c, somarMeses(mes, -1)), 1);
  const dataVencimento = diaNoMes(diaVencimento > diaFechamento ? mes : somarMeses(mes, 1), diaVencimento);
  // Ao adiantar o fechamento, o mês da troca pode ficar sem nenhum dia de compra.
  return { mes, inicioCiclo: inicio < fimCiclo ? inicio : fimCiclo, fimCiclo, dataFechamento: diaNoMes(mes, diaFechamento), dataVencimento, competencia: mesDe(dataVencimento) };
}

/** Fatura que recebe uma compra feita em `data` (RF031). */
export function cicloDaData(c: ComDias, data: DataCivil): Ciclo {
  let mes = mesDe(data);
  while (data > fimDoCiclo(c, mes)) mes = somarMeses(mes, 1);
  return cicloDoMes(c, mes);
}

export type StatusFatura = 'futura' | 'aberta' | 'fechada' | 'vencida' | 'paga';
export function statusDaFatura(f: Ciclo & Pick<Fatura, 'pagamentoId'>, hoje: DataCivil): StatusFatura {
  const { status, vencida } = situacaoFatura(f, hoje);
  return vencida ? 'vencida' : status === 'aberta' && hoje < f.inicioCiclo ? 'futura' : status;
}
/** Fechada, com valor e sem pagamento. */
export const faltaPagar = (f: Fatura, hoje: DataCivil) => !f.pagamentoId && f.totalCentavos > 0 && hoje > f.fimCiclo;

export function prazo(vencimento: DataCivil, hoje: DataCivil): string {
  const n = Math.round((Date.parse(vencimento) - Date.parse(hoje)) / 864e5);
  if (n === 0) return 'vence hoje';
  if (n > 0) return n === 1 ? 'vence amanhã' : `vence em ${n} dias`;
  return n === -1 ? 'venceu ontem' : `venceu há ${-n} dias`;
}

/**
 * Mudar os dias do cartão só alcança faturas que ainda não começaram. A aberta hoje e as antigas ficam
 * registradas em `anteriores` com os dias que tinham. Devolve null quando os dias não mudaram.
 */
export function trocarDias(c: ComDias, novos: DiasDoCartao, hoje: DataCivil) {
  if (c.diaFechamento === novos.diaFechamento && c.diaVencimento === novos.diaVencimento && c.compraNoDiaDoFechamento === novos.compraNoDiaDoFechamento) return null;
  const ate = cicloDaData(c, hoje).mes, anteriores = c.anteriores ?? [];
  // Segunda troca no mesmo ciclo: o que valia para ele já está guardado.
  const jaGuardado = anteriores.length > 0 && anteriores.at(-1)!.ate >= ate;
  return { ate, anteriores: jaGuardado ? anteriores : [...anteriores, { ate, diaFechamento: c.diaFechamento, diaVencimento: c.diaVencimento, compraNoDiaDoFechamento: c.compraNoDiaDoFechamento }] };
}

/** Fechada e com valor a favor da pessoa, que precisa ir para a fatura aberta. */
export const temSobra = (f: Pick<Fatura, 'fimCiclo' | 'totalCentavos'>, hoje: DataCivil) => f.totalCentavos < 0 && hoje > f.fimCiclo;

type NoCredito = Pick<Movimentacao, 'faturaId' | 'valorCentavos' | 'status' | 'situacao'> & { cartaoId?: string | null; compraId?: string; sobraDe?: Mes };
/** Crédito de devolução ou sobra de outra fatura: diminui a fatura em vez de somar. */
export const ehCredito = (m: object): boolean => Boolean((m as NoCredito).compraId ?? (m as NoCredito).sobraDe);
/** Quanto cada fatura muda quando `antes` vira `depois`. Faturas sem mudança ficam de fora. */
export function efeitosNasFaturas(antes: NoCredito | null, depois: NoCredito | null): Record<string, Centavos> {
  const total: Record<string, Centavos> = {};
  const somar = (id: string, v: Centavos) => { total[id] = (total[id] ?? 0) + v; };
  for (const [m, sinal] of [[antes, -1], [depois, 1]] as const) {
    if (!m?.faturaId || m.situacao !== 'ativa' || m.status !== 'efetivada') continue;
    somar(m.faturaId, sinal * (ehCredito(m) ? -m.valorCentavos : m.valorCentavos));
    if (m.sobraDe) somar(idDaFatura(m.cartaoId!, m.sobraDe), sinal * m.valorCentavos);
  }
  return Object.fromEntries(Object.entries(total).filter(([, v]) => v !== 0));
}
