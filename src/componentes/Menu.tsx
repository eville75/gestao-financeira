import { useRascunho } from '../estado/rascunho';
import { ir, irInicio } from '../estado/rotas';
import { Icone } from './base';

const ABAS = [['/', 'Início', 'house'], ['/historico', 'Histórico', 'list'], null, ['/cartoes', 'Cartões', 'credit-card'], ['/ajustes', 'Ajustes', 'settings-2']] as const;
export const ehAba = (caminho: string) => ABAS.some(a => a?.[0] === caminho);

/** Aba a que cada tela interna pertence, para marcar no menu lateral. */
const PERTENCE: Record<string, string> = { 'meus-cartoes': '/cartoes', cartao: '/cartoes', fatura: '/cartoes', parcelas: '/cartoes', compra: '/cartoes', parcela: '/cartoes', lancamento: '/historico', contas: '/ajustes', conta: '/ajustes', cofrinhos: '/ajustes', cofrinho: '/ajustes', categorias: '/ajustes', categoria: '/ajustes', privacidade: '/ajustes', ajuda: '/ajustes', pessoas: '/ajustes', atender: '/ajustes' };

/** No celular fica embaixo e só nas abas. Em telas largas vira barra lateral e continua nas telas internas. */
export function Menu({ caminho }: { caminho: string }) {
  const { comecar } = useRascunho();
  const aba = ehAba(caminho);
  const marcada = aba ? caminho : PERTENCE[caminho.split('/')[1]];
  const abrir = (para: string) => {
    if (para === caminho) return;
    if (para === '/') irInicio(undefined, 'aba');
    else ir(para, { como: 'aba', substituir: aba && caminho !== '/' });
  };
  return <nav id="nav" className={aba ? '' : 'so-larga'} aria-label="Menu principal">{ABAS.map(a => a
    ? <button type="button" key={a[0]} aria-current={a[0] === marcada ? 'page' : undefined} onClick={() => abrir(a[0])}><span><Icone nome={a[2]} /></span>{a[1]}</button>
    : <button type="button" key="novo" className="plus" aria-label="Novo lançamento" onClick={() => comecar()}><Icone nome="plus" /><em aria-hidden="true">Novo lançamento</em></button>)}</nav>;
}
