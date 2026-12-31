/** Cor aproximada e estampa genérica por banco, sem logotipos. */
export const BANCOS: Record<string, readonly [cor: string, estampa: 0 | 1 | 2]> = {
  Nubank: ['#820ad1', 0], 'Itaú': ['#ec7000', 1], Bradesco: ['#cc092f', 2], 'Banco do Brasil': ['#f9dd16', 1], Caixa: ['#005ca9', 1], Santander: ['#d90000', 0], Inter: ['#ff7a00', 0],
  'Mercado Pago': ['#00a8e8', 2], 'C6 Bank': ['#242424', 1], PicPay: ['#11a34a', 0], PagBank: ['#1bb99a', 2], Neon: ['#00c8d7', 0], 'Will Bank': ['#ffd900', 0], 'BTG Pactual': ['#001e61', 1],
  XP: ['#111111', 2], Sicoob: ['#003641', 1], Sicredi: ['#3fa110', 2],
};
export const CORES = [['#820ad1', 'Roxo'], ['#ec7000', 'Laranja'], ['#cc092f', 'Vermelho'], ['#f9dd16', 'Amarelo'], ['#11a34a', 'Verde'], ['#005ca9', 'Azul'], ['#00a8e8', 'Azul claro'],
  ['#001e61', 'Azul-marinho'], ['#e0457b', 'Rosa'], ['#b08d3c', 'Dourado'], ['#a9adb8', 'Prata'], ['#1c1c1e', 'Preto']] as const;
export const COR_PADRAO = '#3157ff';

/** Texto claro ou escuro, o que der para ler melhor sobre a cor do cartão. */
export function corDoTexto(cor: string) {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(cor.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const y = .2126 * r + .7152 * g + .0722 * b;
  return 1.05 / (y + .05) >= (y + .05) / .055 * .62 ? '#ffffff' : '#14162e';
}
