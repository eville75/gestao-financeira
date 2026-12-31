import type { Centavos } from './tipos';

/** Maior valor que o teclado do aplicativo aceita: R$ 999.999,99. */
export const VALOR_MAXIMO: Centavos = 99_999_999;

const semSinal = (c: Centavos) =>
  `${String(Math.floor(Math.abs(c) / 100)).replace(/\B(?=(\d{3})+$)/g, '.')},${String(Math.abs(c) % 100).padStart(2, '0')}`;

export const reais = (c: Centavos) => `${c < 0 ? '− ' : ''}R$\u00a0${semSinal(c)}`;
export const paraCampo = (c: Centavos) => semSinal(c);

/** Lê "1.234,56", "1234.56", "1234" ou "R$ 10". Devolve null quando não é um valor. */
export function lerValor(texto: string): Centavos | null {
  let t = texto.replace(/[R$\s\u00a0]/g, '');
  if (!t) return 0;
  if (/^\d+\.\d{1,2}$/.test(t)) t = t.replace('.', ',');
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{0,2})?$/.test(t)) return null;
  const [inteiro, decimal = ''] = t.replace(/\./g, '').split(',');
  const c = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  return c <= VALOR_MAXIMO ? c : null;
}

/** Teclado próprio: cada tecla empurra os centavos para a esquerda. */
export function digitar(valor: Centavos, tecla: string): Centavos {
  if (tecla === 'apagar') return Math.floor(valor / 10);
  const novo = Number(String(valor) + tecla);
  return novo > VALOR_MAXIMO ? valor : novo;
}
