import { useLayoutEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

/** Sentido da animação: entrar numa tela, voltar, trocar de aba ou abrir por cima. */
export type Movimento = 'frente' | 'volta' | 'aba' | 'sobe';
interface Opcoes { como?: Movimento; substituir?: boolean }

const ouvintes = new Set<() => void>();
const rolagens = new Map<number, number>();
export const indice = () => (history.state as { i?: number } | null)?.i ?? 0;
let atual = location.pathname;
let posicao = indice();

const corpo = () => document.querySelector('.scr .body');
const guardarRolagem = () => rolagens.set(posicao, corpo()?.scrollTop ?? 0);

function trocar(como: Movimento | null, rolagem: number, depois?: () => void) {
  const aplicar = () => {
    atual = location.pathname;
    posicao = indice();
    flushSync(() => ouvintes.forEach(f => f()));
    depois?.();
    corpo()?.scrollTo(0, rolagem);
    document.querySelector<HTMLElement>('.scr h1')?.focus({ preventScroll: true });
  };
  const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!como || parado || !document.startViewTransition) return aplicar();
  document.documentElement.dataset.trans = como;
  document.startViewTransition(aplicar);
}

export function ir(caminho: string, { como = 'frente', substituir = false }: Opcoes = {}) {
  if (caminho === location.pathname) return;
  guardarRolagem();
  if (substituir) history.replaceState({ i: indice() }, '', caminho);
  else history.pushState({ i: indice() + 1 }, '', caminho);
  trocar(como, 0);
}
/** Volta uma tela; quem entrou direto por um endereço vai para `reserva`. */
export function voltar(reserva = '/') {
  if (indice() > 0) history.back();
  else ir(reserva, { como: 'volta', substituir: true });
}

interface Recuo { caminho?: string; como: Movimento | null; depois?: () => void }
let recuo: Recuo | null = null;
/** Desfaz a pilha até a posição `i`, para o botão de voltar do celular não reabrir telas já encerradas. */
export function recuar(i: number, r: Recuo) {
  const passos = Math.max(0, i) - indice();
  if (passos < 0) { recuo = r; history.go(passos); return; }
  if (r.caminho) history.replaceState({ i: indice() }, '', r.caminho);
  trocar(r.como, 0, r.depois);
}
export const irInicio = (depois?: () => void, como: Movimento | null = 'volta') => recuar(0, { caminho: '/', como, depois });

addEventListener('popstate', () => {
  guardarRolagem();
  const i = indice();
  if (recuo) {
    const { caminho, como, depois } = recuo;
    recuo = null;
    if (caminho) history.replaceState({ i }, '', caminho);
    return trocar(como, caminho ? 0 : rolagens.get(i) ?? 0, depois);
  }
  trocar(i < posicao ? 'volta' : 'frente', rolagens.get(i) ?? 0);
});

export const useCaminho = () => useSyncExternalStore(f => (ouvintes.add(f), () => ouvintes.delete(f)), () => atual);

/** Endereço que não vale mais (formulário já enviado, por exemplo): troca sem animar. */
export function Redirecionar({ para }: { para: string }) {
  useLayoutEffect(() => {
    queueMicrotask(() => recuar(para === '/' ? 0 : indice(), { caminho: para, como: null }));
  }, [para]);
  return null;
}
