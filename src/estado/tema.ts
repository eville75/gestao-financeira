import { useSyncExternalStore } from 'react';
import type { Usuario } from '../dominio/tipos';

export type Tema = NonNullable<Usuario['tema']>;
const CHAVE = 'gf-tema';
const escuroNoAparelho = matchMedia('(prefers-color-scheme: dark)');
const ouvintes = new Set<() => void>();
const ler = () => localStorage.getItem(CHAVE) as Tema | null;
let tema: Tema = ler() ?? 'escuro';

function pintar() {
  const modo = tema === 'automatico' ? (escuroNoAparelho.matches ? 'escuro' : 'claro') : tema;
  document.documentElement.dataset.modo = modo;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', modo === 'escuro' ? '#07070c' : '#f6f7fb');
}
export function mudarTema(novo: Tema) {
  tema = novo;
  localStorage.setItem(CHAVE, novo);
  pintar();
  ouvintes.forEach(f => f());
}
/** Aparelho novo: usa o tema guardado no perfil. Se já houve escolha aqui, ela vale. */
export const temaDoPerfil = (t: Tema | undefined) => { if (t && !ler()) mudarTema(t); };
export const useTema = () => useSyncExternalStore(f => (ouvintes.add(f), () => ouvintes.delete(f)), () => tema);
pintar();
escuroNoAparelho.addEventListener('change', pintar);
