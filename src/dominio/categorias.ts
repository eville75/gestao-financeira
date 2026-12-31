import type { Categoria } from './tipos';

/** Chave que impede nomes repetidos: "Contas da Casa" e "contas da casa" são a mesma categoria (RF048). */
export function chaveDaCategoria(tipo: Categoria['tipo'], nome: string): string | null {
  const limpo = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return limpo ? `${tipo}_${limpo}` : null;
}

/** Categorias criadas no primeiro acesso. O id é fixo para que repetir o primeiro acesso não duplique. */
export const CATEGORIAS_INICIAIS = [
  ['mercado', 'Mercado', 'despesa'], ['moradia', 'Moradia', 'despesa'], ['contas-da-casa', 'Contas da casa', 'despesa'],
  ['saude', 'Saúde', 'despesa'], ['transporte', 'Transporte', 'despesa'], ['restaurante', 'Restaurante', 'despesa'],
  ['compras', 'Compras', 'despesa'], ['lazer', 'Lazer', 'despesa'], ['outras-despesas', 'Outras despesas', 'despesa'],
  ['salario', 'Salário', 'receita'], ['aposentadoria', 'Aposentadoria', 'receita'], ['vendas', 'Vendas', 'receita'],
  ['outras-receitas', 'Outras receitas', 'receita'],
] as const satisfies readonly (readonly [string, string, Categoria['tipo']])[];
