import { reais } from './dinheiro';
import type { Centavos, Conta, ModoCofrinho, Movimentacao } from './tipos';

export const NOME_MODO: Record<ModoCofrinho, string> = { guardar: 'Guardado no cofrinho', tirar: 'Tirado do cofrinho', devolver: 'Devolvido ao cofrinho' };
export const modoDe = (m: Movimentacao): ModoCofrinho | undefined => m.tipo === 'transferencia' ? m.cofrinho : undefined;

/** Quanto o movimento muda o que falta devolver. Guardar não quita: quem devolve escolhe devolver. */
export const efeitoDevolver = (modo: ModoCofrinho | undefined, valor: Centavos): Centavos => modo === 'tirar' ? valor : modo === 'devolver' ? -valor : 0;

type Cofrinho = Pick<Conta, 'saldoAtualCentavos' | 'aDevolverCentavos'>;
export function erroDoValor(modo: ModoCofrinho, valor: Centavos | null, c: Cofrinho): string | undefined {
  const falta = c.aDevolverCentavos ?? 0;
  if (valor === null) return 'Escreva só o valor, como 1.250,00.';
  if (valor === 0) return 'Digite um valor.';
  if (modo === 'tirar' && valor > c.saldoAtualCentavos) return `Só há ${reais(c.saldoAtualCentavos)} guardados.`;
  if (modo === 'devolver' && valor > falta) return `Faltam só ${reais(falta)}. Para pôr mais, use Guardar.`;
}

/** Total já tirado e já devolvido, para a pessoa saber por que falta. */
export function resumoDevolucao(movs: Movimentacao[]) {
  const soma = (modo: ModoCofrinho) => movs.reduce((s, m) => s + (modoDe(m) === modo ? m.valorCentavos : 0), 0);
  return { tirado: soma('tirar'), devolvido: soma('devolver') };
}
