import type { InputHTMLAttributes, ReactNode } from 'react';
import { Icone, Ponto } from './base';
import type { NomeIcone } from './icones';

export const Erro = ({ id, texto }: { id?: string; texto?: string }) => <p className="err" id={id} role="alert">{texto}</p>;

export const Grupo = ({ titulo, dica, erro, children }: { titulo: string; dica?: string; erro?: string; children: ReactNode }) =>
  <fieldset className="fld"><legend className="lab">{titulo}</legend>{dica && <p className="hint">{dica}</p>}{children}<Erro texto={erro} /></fieldset>;

type PropsCampo = InputHTMLAttributes<HTMLInputElement> & { id: string; titulo: string; dica?: string; erro?: string };
export const Campo = ({ id, titulo, dica, erro, className = '', ...resto }: PropsCampo) =>
  <div className="fld"><label className="lab" htmlFor={id}>{titulo}</label>{dica && <p className="hint" id={`${id}-dica`}>{dica}</p>}
    <input id={id} className={`inp ${className}`} autoComplete="off" aria-invalid={Boolean(erro)} aria-describedby={`${id}-dica ${id}-erro`} {...resto} />
    <Erro id={`${id}-erro`} texto={erro} /></div>;

export interface Opcao { id: string; nome: string; detalhe?: string; icone?: NomeIcone }
/** Escolha única. `stack`: lista; `tiles`: quadros com ícone; `pills` e `seg`: botões lado a lado. */
export function Escolha({ nome, rotulo, opcoes, valor, aoMudar, estilo = 'stack' }: {
  nome: string; rotulo?: string; opcoes: Opcao[]; valor: string; aoMudar(id: string): void; estilo?: 'stack' | 'tiles' | 'pills' | 'pills four' | 'seg';
}) {
  return <div className={estilo} role="radiogroup" aria-label={rotulo}>{opcoes.map(o =>
    <label className="pk" key={o.id}>
      <input type="radio" name={nome} value={o.id} checked={valor === o.id} onChange={() => aoMudar(o.id)} />
      <span>{o.icone && <Ponto icone={o.icone} />}<span>{o.nome}{o.detalhe && <small>{o.detalhe}</small>}</span>{estilo === 'stack' && <i className="ck"><Icone nome="check" /></i>}</span>
    </label>)}</div>;
}

export const Chave = ({ titulo, detalhe, ligada, aoMudar }: { titulo: string; detalhe: string; ligada: boolean; aoMudar(v: boolean): void }) =>
  <label className="sw"><span>{titulo}<small>{detalhe}</small></span><em>{ligada ? 'Sim' : 'Não'}</em>
    <input type="checkbox" checked={ligada} onChange={e => aoMudar(e.target.checked)} /></label>;
