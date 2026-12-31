import { dataBR } from '../dominio/datas';
import { reais } from '../dominio/dinheiro';
import { ehCredito } from '../dominio/faturas';
import { NOME_FORMA } from '../dominio/movimentacoes';
import type { CompraParcelada, Linha } from '../dominio/parcelas';
import type { Conta, Movimentacao } from '../dominio/tipos';
import { useDados } from '../estado/dados';
import { ir } from '../estado/rotas';
import { Ponto } from './base';
import type { NomeIcone } from './icones';

const DAS_CATEGORIAS: Record<string, NomeIcone> = {
  mercado: 'shopping-cart', moradia: 'house', 'contas-da-casa': 'zap', saude: 'heart-pulse', transporte: 'car', restaurante: 'utensils', compras: 'shopping-bag',
  lazer: 'ticket', 'outras-despesas': 'shapes', salario: 'briefcase', aposentadoria: 'umbrella', vendas: 'tag', 'outras-receitas': 'circle-plus',
};
export const iconeCategoria = (id: string | null): NomeIcone => DAS_CATEGORIAS[id ?? ''] ?? 'tag';
export const iconeConta = (c: Pick<Conta, 'tipo' | 'nome'>): NomeIcone => c.tipo === 'cofrinho' ? 'piggy-bank' : c.tipo === 'dinheiro' ? 'wallet' : /poup/i.test(c.nome) ? 'piggy-bank' : 'landmark';

export const IconeMov = ({ m }: { m: Movimentacao }) => ehCredito(m) ? <Ponto icone="undo-2" cor="in" /> : m.tipo === 'transferencia'
  ? <Ponto icone={m.cofrinho ? 'piggy-bank' : 'arrow-left-right'} /> : <Ponto icone={iconeCategoria(m.categoriaId)} cor={m.tipo === 'receita' ? 'in' : ''} />;

/** Valor que respeita o botão de esconder. */
export function Valor({ centavos }: { centavos: number }) {
  return <>{useTextoValor()(centavos)}</>;
}
export const useTextoValor = () => {
  const { oculto } = useDados();
  return (centavos: number) => oculto ? 'R$ ••••' : reais(centavos);
};
export const useNomeConta = () => {
  const { contas, cofrinhos } = useDados();
  return (id: string | null) => [...contas, ...cofrinhos].find(c => c.id === id)?.nome ?? 'Conta';
};

export const useNomeCartao = () => {
  const { cartoes } = useDados();
  return (id: string | null) => cartoes.find(c => c.id === id)?.nome ?? 'Cartão';
};

/** Compra parcelada vista como um lançamento só. */
export function LinhaCompra({ c }: { c: CompraParcelada }) {
  const cartao = useNomeCartao(), p = c.parcelamento;
  return <button type="button" className="row" onClick={() => ir(`/compra/${p.id}`)}>
    <Ponto icone={iconeCategoria(c.categoriaId)} />
    <span><b>{c.descricao}</b><small>{cartao(p.cartaoId)}, em {p.parcelasTotal} vezes</small>{p.situacao === 'cancelado' && <span className="tag">Cancelada</span>}</span>
    <span className="num">− <Valor centavos={p.valorTotalCentavos} /></span>
  </button>;
}
export const LinhaGeral = ({ l }: { l: Linha }) => 'parcelamento' in l ? <LinhaCompra c={l} /> : <LinhaMov m={l} />;

export function LinhaMov({ m, comData }: { m: Movimentacao; /** Na fatura, a data importa mais que o cartão. */ comData?: boolean }) {
  const nome = useNomeConta(), cartao = useNomeCartao();
  const credito = ehCredito(m), devolvida = m.situacao === 'cancelada';
  const detalhe = credito ? `${m.tipo === 'despesa' ? 'Devolução' : 'Crédito que sobrou'}, ${comData ? dataBR(m.data) : cartao(m.cartaoId)}`
    : m.tipo === 'transferencia' ? `${nome(m.contaId)} para ${nome(m.contaDestinoId)}`
    : m.tipo === 'receita' ? `Entrou em ${nome(m.contaId)}` 
    : m.cartaoId ? `${comData ? dataBR(m.data) : cartao(m.cartaoId)}${m.parcelaNumero ? `, parcela ${m.parcelaNumero} de ${m.parcelasTotal}` : ''}` : m.formaPagamento && NOME_FORMA[m.formaPagamento];
  return <button type="button" className="row" onClick={() => ir(`/lancamento/${m.id}`)}>
    <IconeMov m={m} />
    <span><b>{m.descricao}</b><small>{detalhe}</small>{m.status === 'prevista' && <span className="tag warn">Prevista</span>}{devolvida && <span className="tag">Devolvida</span>}</span>
    <span className={`num ${m.tipo === 'receita' || credito ? 'in' : devolvida ? 'riscado' : ''}`}>{m.tipo === 'receita' || credito ? '+ ' : devolvida ? '' : m.tipo === 'despesa' ? '− ' : ''}<Valor centavos={m.valorCentavos} /></span>
  </button>;
}
