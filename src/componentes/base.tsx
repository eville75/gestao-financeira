import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ir, irInicio, voltar } from '../estado/rotas';
import { ICONES, type NomeIcone } from './icones';

export const Icone = ({ nome }: { nome: NomeIcone }) =>
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES[nome] }} />;
export const Ponto = ({ icone, cor = '' }: { icone: NomeIcone; cor?: '' | 'in' | 'out' }) => <span className={`dot ${cor}`}><Icone nome={icone} /></span>;

type PropsBotao = ButtonHTMLAttributes<HTMLButtonElement> & { estilo?: '' | 'sec2' | 'gho' | 'red' | 'wht'; icone?: NomeIcone; ocupado?: boolean };
export function Botao({ estilo = '', icone, ocupado, children, disabled, ...resto }: PropsBotao) {
  return <button type="button" className={`cta ${estilo}`} disabled={disabled || ocupado} aria-busy={ocupado || undefined} {...resto}>
    {ocupado ? <span className="girando" aria-hidden="true" /> : icone && <Icone nome={icone} />}{children}
  </button>;
}

/** Tela interna: seta de voltar, título e rodapé fixo opcional. */
export function Tela({ titulo, children, rodape, reserva }: { titulo: string; children: ReactNode; rodape?: ReactNode; reserva?: string }) {
  return <main className="scr">
    <header className="head">
      <button type="button" className="rnd tap" aria-label="Voltar" onClick={() => voltar(reserva)}><Icone nome="chevron-left" /></button>
      <h1 tabIndex={-1}>{titulo}</h1><span />
    </header>
    <div className="body">{children}</div>
    {rodape && <div className="foot">{rodape}</div>}
  </main>;
}

/** Tela do menu principal, com o caminho de volta escrito (pedido para quem se perde na barra). */
export const TelaDeAba = ({ titulo, children }: { titulo: string; children: ReactNode }) =>
  <main className="scr tabs"><div className="body">
    <button type="button" className="casa tap" onClick={() => irInicio()}><Icone nome="chevron-left" />Voltar ao início</button>
    <h1 tabIndex={-1} className="titulo-aba">{titulo}</h1>
    {children}
  </div></main>;

export const ItemMenu = ({ para, icone, titulo, texto }: { para: string; icone: NomeIcone; titulo: string; texto: string }) =>
  <button type="button" className="row" onClick={() => ir(para)}><Ponto icone={icone} /><span><b>{titulo}</b><small>{texto}</small></span><Icone nome="chevron-right" /></button>;

export const Detalhes = ({ itens }: { itens: (readonly [string, ReactNode] | false | null | undefined)[] }) =>
  <dl className="kv">{itens.filter(i => !!i).map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>;

export const Info = ({ icone, children, alerta }: { icone: NomeIcone; children: ReactNode; alerta?: boolean }) =>
  <div className={`info ${alerta ? 'stop' : ''}`}><Icone nome={icone} /><div>{children}</div></div>;

export const Vazio = ({ icone, titulo, children, cor }: { icone: NomeIcone; titulo: string; children?: ReactNode; cor?: 'out' }) =>
  <div className="empty"><Ponto icone={icone} cor={cor} /><h2>{titulo}</h2>{children}</div>;

export const Carregando = () => <div className="empty" role="status"><div className="spin" /><p className="mut">Carregando</p></div>;
export const Falhou = () => <Vazio icone="wifi-off" titulo="Não deu para carregar" cor="out">
  <p className="mut espaco">Confira a internet e tente de novo.</p><Botao estilo="sec2" onClick={() => location.reload()}>Tentar de novo</Botao></Vazio>;
