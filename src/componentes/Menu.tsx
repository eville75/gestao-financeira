import { useRascunho } from '../estado/rascunho';
import { ir, irInicio } from '../estado/rotas';
import { Icone } from './base';

const ABAS = [['/', 'Início', 'house'], ['/historico', 'Histórico', 'list'], null, ['/cartoes', 'Cartões', 'credit-card'], ['/ajustes', 'Ajustes', 'settings-2']] as const;
export const ehAba = (caminho: string) => ABAS.some(a => a?.[0] === caminho);

export function Menu({ caminho }: { caminho: string }) {
  const { comecar } = useRascunho();
  return <nav id="nav" aria-label="Menu principal">{ABAS.map(a => a
    ? <button type="button" key={a[0]} aria-current={a[0] === caminho ? 'page' : undefined} onClick={() => a[0] === '/' ? caminho !== '/' && irInicio(undefined, 'aba') : ir(a[0], { como: 'aba', substituir: caminho !== '/' })}><span><Icone nome={a[2]} /></span>{a[1]}</button>
    : <button type="button" key="novo" className="plus" aria-label="Novo lançamento" onClick={() => comecar()}><Icone nome="plus" /></button>)}</nav>;
}
