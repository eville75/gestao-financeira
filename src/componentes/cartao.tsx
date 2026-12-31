import type { CSSProperties } from 'react';
import { BANCOS, COR_PADRAO, corDoTexto } from '../dominio/cartoes';
import type { StatusFatura } from '../dominio/faturas';
import type { Cartao } from '../dominio/tipos';

const estilo = (cor: string) => { const c = /^#[0-9a-f]{6}$/i.test(cor) ? cor : COR_PADRAO; return { '--c': c, '--t': corDoTexto(c) } as CSSProperties; };

type ParaArte = Pick<Cartao, 'nome' | 'instituicao' | 'cor'> & { diaFechamento: number | ''; diaVencimento: number | '' };
export const ArteCartao = ({ c }: { c: ParaArte }) => <div className={`cc e${BANCOS[c.instituicao]?.[1] ?? 0}`} style={estilo(c.cor)}>
  <div><b>{c.nome || 'Nome do cartão'}</b><br />{c.instituicao && c.instituicao !== c.nome ? c.instituicao : 'Crédito'}</div><span className="chip" />
  <div className="ln"><span>Fecha<b>{c.diaFechamento ? `dia ${c.diaFechamento}` : '--'}</b></span><span>Vence<b>{c.diaVencimento ? `dia ${c.diaVencimento}` : '--'}</b></span></div></div>;
export const MiniCartao = ({ cor }: { cor: string }) => <span className="mini" style={estilo(cor)} />;

const SITUACAO: Record<StatusFatura, readonly [string, string]> = { futura: ['Futura', ''], aberta: ['Aberta', ''], fechada: ['Fechada', 'warn'], vencida: ['Vencida', 'late'], paga: ['Paga', 'ok'] };
/** Fatura sem valor não tem o que pagar, então não assusta com "vencida". */
export const TagFatura = ({ status, vazia, credora }: { status: StatusFatura; vazia: boolean; /** Com crédito a favor da pessoa. */ credora?: boolean }) => credora ? <span className="tag ok">Com crédito</span> : vazia && status !== 'aberta' ? <span className="tag">Sem compras</span>
  : <span className={`tag ${SITUACAO[status][1]}`}>{SITUACAO[status][0]}</span>;
