import { useSyncExternalStore } from 'react';

interface PedidoInstalacao extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach(f => f());
let pedido: PedidoInstalacao | null = null;
let instalado = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

// O navegador avisa uma vez só, logo ao abrir; por isso este módulo é carregado junto com a página.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedido = e as PedidoInstalacao; avisar(); });
addEventListener('appinstalled', () => { pedido = null; instalado = true; avisar(); });

export type Aparelho = 'ios' | 'ios-outro-app' | 'android' | 'android-outro-app' | 'computador';

/** `outro-app`: página aberta dentro do WhatsApp, Instagram etc., que não deixam instalar. */
export function descobrirAparelho(ua: string, toques: number): Aparelho {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1);
  const embutido = /FBAN|FBAV|Instagram|WhatsApp|Line\//.test(ua);
  if (ios) return embutido || !/Safari\//.test(ua) ? 'ios-outro-app' : 'ios';
  if (/Android/.test(ua)) return embutido || /; wv\)/.test(ua) ? 'android-outro-app' : 'android';
  return 'computador';
}
export const aparelho = descobrirAparelho(navigator.userAgent, navigator.maxTouchPoints);

export type Instalacao = 'instalado' | 'direta' | 'passos';
/** `direta`: basta um toque. `passos`: a pessoa faz pelo menu do navegador (é sempre assim no iPhone). */
export const useInstalacao = (): Instalacao => useSyncExternalStore(
  f => (ouvintes.add(f), () => ouvintes.delete(f)), () => (instalado ? 'instalado' : pedido ? 'direta' : 'passos'));

export async function instalar(): Promise<boolean> {
  if (!pedido) return false;
  const p = pedido;
  pedido = null; // cada aviso do navegador só pode ser usado uma vez
  await p.prompt();
  const { outcome } = await p.userChoice;
  avisar();
  return outcome === 'accepted';
}
