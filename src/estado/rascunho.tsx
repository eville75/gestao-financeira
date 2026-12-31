import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { hoje, somarDias } from '../dominio/datas';
import type { DadosLancamento, Rascunho } from '../dominio/movimentacoes';
import type { Movimentacao } from '../dominio/tipos';
import { novoId } from '../servicos/caminhos';
import { indice, ir } from './rotas';

/** O que a tela de sucesso mostra e o que "Desfazer" precisa. */
export interface Salvo { id: string; dados: DadosLancamento; original: Movimentacao | null; saldosAntes: Record<string, number>;
  /** Compra no crédito: vencimento da primeira fatura e, se parcelada, quantas e de quanto. */ vencimento?: string; parcelas?: { quantas: number; valorCentavos: number } }
interface Valor {
  rascunho: Rascunho | null;
  /** Posição da tela de onde o formulário foi aberto. */
  base: number;
  mudar(m: Partial<Rascunho>): void; limpar(): void;
  salvo: Salvo | null; setSalvo(s: Salvo | null): void;
  comecar(substituir?: boolean): void; editar(m: Movimentacao): void;
}
const Contexto = createContext<Valor | null>(null);
export const useRascunho = () => useContext(Contexto)!;

export const dataDoRascunho = (r: Rascunho, ref = hoje()) => r.quando === 'hoje' ? ref : r.quando === 'ontem' ? somarDias(ref, -1) : r.outraData;

const vazio = (): Rascunho => ({
  id: novoId(), operacaoId: novoId(), original: null, tipo: 'despesa', valorCentavos: 0, categoriaId: '', descricao: '', descricaoAutomatica: '',
  formaPagamento: '', contaId: '', contaDestinoId: '', quando: 'hoje', outraData: '', jaAconteceu: true,
  cartaoId: '', parcelas: 1, emAndamento: false, proximaParcela: 0, naFechada: false,
});

export function ProvedorRascunho({ children }: { children: ReactNode }) {
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [base, setBase] = useState(0);
  const [salvo, setSalvo] = useState<Salvo | null>(null);
  const valor = useMemo<Valor>(() => ({
    rascunho, base, salvo, setSalvo,
    mudar: m => setRascunho(r => r && { ...r, ...m }),
    limpar: () => setRascunho(null),
    comecar(substituir = false) { setBase(indice() - (substituir ? 1 : 0)); setRascunho(vazio()); ir('/novo/1', { como: 'sobe', substituir }); },
    editar(m) {
      const ref = hoje();
      setBase(indice());
      setRascunho({ ...vazio(), id: m.id, original: m, tipo: m.tipo, valorCentavos: m.valorCentavos, categoriaId: m.categoriaId ?? '', descricao: m.descricao,
        formaPagamento: m.formaPagamento ?? '', cartaoId: m.cartaoId ?? '', contaId: m.contaId ?? '', contaDestinoId: m.contaDestinoId ?? '',
        quando: m.data === ref ? 'hoje' : m.data === somarDias(ref, -1) ? 'ontem' : 'outra', outraData: m.data, jaAconteceu: m.status === 'efetivada' });
      ir('/novo/1');
    },
  }), [rascunho, base, salvo]);
  return <Contexto value={valor}>{children}</Contexto>;
}
