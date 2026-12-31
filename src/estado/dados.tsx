import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { hoje } from '../dominio/datas';
import { juntarLinhas } from '../dominio/parcelas';
import type { Cartao, Categoria, Conta, Fatura, Movimentacao, Parcelamento } from '../dominio/tipos';
import { observarCartoes } from '../servicos/cartoes';
import { observarCategorias } from '../servicos/categorias';
import { observarContas } from '../servicos/contas';
import { tipoDeFalha, type Falha } from '../servicos/erros';
import { observarMovimentacoes, type Consulta } from '../servicos/movimentacoes';
import { limiteDasFaturas } from '../servicos/adiantar';
import { observarFaturasSemPagamento } from '../servicos/faturas';
import { observarParcelamentos } from '../servicos/parcelamentos';
import { useDentro } from './sessao';

interface Dados { uid: string; /** Banco e dinheiro, sem os cofrinhos. */ contas: Conta[]; cofrinhos: Conta[]; cartoes: Cartao[]; categorias: Categoria[]; pronto: boolean; falha: Falha | null; hoje: string; oculto: boolean; alternarOculto(): void }
const Contexto = createContext<Dados | null>(null);
export const useDados = () => useContext(Contexto)!;

const nomes = new Intl.Collator('pt-BR');
/** Ordem alfabética, com "Outras…" no fim. */
const ordenar = (l: Categoria[]) => l.sort((a, b) => Number(/^outr[ao]s /i.test(a.nome)) - Number(/^outr[ao]s /i.test(b.nome)) || nomes.compare(a.nome, b.nome));

/** Contas e categorias ficam abertas enquanto a pessoa usa; quase toda tela precisa delas. */
export function ProvedorDados({ children }: { children: ReactNode }) {
  const { usuario: { uid } } = useDentro();
  const [contas, setContas] = useState<Conta[]>();
  const [categorias, setCategorias] = useState<Categoria[]>();
  const [cartoes, setCartoes] = useState<Cartao[]>();
  const [falha, setFalha] = useState<Falha | null>(null);
  const [dia, setDia] = useState(hoje);
  const [oculto, setOculto] = useState(() => localStorage.getItem('gf-oculto') === '1');

  useEffect(() => {
    const erro = (e: unknown) => setFalha(tipoDeFalha(e));
    const parar = [observarContas(uid, setContas, erro), observarCategorias(uid, c => setCategorias(ordenar(c)), erro), observarCartoes(uid, setCartoes, erro)];
    return () => { parar.forEach(f => f()); lembradas.clear(); };
  }, [uid]);
  useEffect(() => {
    // O aplicativo pode passar a noite aberto: o "hoje" acompanha.
    const conferir = () => setDia(hoje());
    const t = setInterval(conferir, 60_000);
    document.addEventListener('visibilitychange', conferir);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', conferir); };
  }, []);

  const valor = useMemo<Dados>(() => ({
    uid, contas: contas?.filter(c => c.tipo !== 'cofrinho') ?? [], cofrinhos: contas?.filter(c => c.tipo === 'cofrinho') ?? [], categorias: categorias ?? [], cartoes: cartoes ?? [], pronto: Boolean(contas && categorias && cartoes), falha, hoje: dia, oculto,
    alternarOculto: () => setOculto(o => { localStorage.setItem('gf-oculto', o ? '0' : '1'); return !o; }),
  }), [uid, contas, categorias, cartoes, falha, dia, oculto]);
  return <Contexto value={valor}>{children}</Contexto>;
}

/** O banco encerra a escuta quando falha; enquanto ele prepara as buscas, é preciso pedir de novo. */
const REPETIR_EM = 15_000;
/** Última resposta de cada consulta, para a tela aparecer cheia ao voltar para ela. */
const lembradas = new Map<string, unknown>();
type Ouvir<T> = (cb: (v: T) => void, erro: (e: unknown) => void) => () => void;

/** Acompanha uma consulta. `chave` precisa mudar quando a consulta muda; `undefined` em `valor` é "ainda carregando". */
export function useEscuta<T>(consulta: string, ouvir: Ouvir<T>): { valor: T | undefined; falha: Falha | null } {
  const { uid } = useDados();
  const chave = `${uid}|${consulta}`;
  const [resposta, setResposta] = useState<{ chave: string; valor?: T; falha?: Falha }>({ chave });
  const ultima = useRef(ouvir);
  useEffect(() => { ultima.current = ouvir; });
  useEffect(() => {
    let parar = () => {}, espera: ReturnType<typeof setTimeout> | undefined;
    const comecar = () => {
      parar = ultima.current(
        valor => { lembradas.set(chave, valor); setResposta({ chave, valor }); },
        e => {
          const falha = tipoDeFalha(e);
          setResposta({ chave, falha });
          if (falha === 'preparando') espera = setTimeout(comecar, REPETIR_EM);
        });
    };
    comecar();
    return () => { parar(); clearTimeout(espera); };
  }, [chave]);
  const atual: typeof resposta = resposta.chave === chave ? resposta : { chave };
  const valor = atual.valor !== undefined ? atual.valor : lembradas.get(chave) as T | undefined;
  return { valor, falha: valor !== undefined ? null : atual.falha ?? null };
}

export function useMovimentacoes(c: Consulta) {
  const { uid } = useDados();
  const { valor, falha } = useEscuta<Movimentacao[]>(['movs', c.mes, c.ateData, c.limite, c.saiuDe, c.foiPara, c.faturaId, c.semParcelas, c.comDevolvidas].join('|'), (cb, erro) => observarMovimentacoes(uid, c, cb, erro));
  return { lista: valor, falha };
}
/** Num mês, cada parcela é um lançamento. Sem mês, cada compra parcelada vira uma linha só. */
export function useLinhas({ mes, limite, ateData }: { mes?: string; limite?: number; ateData?: string }) {
  const { uid } = useDados();
  const movs = useMovimentacoes({ mes, ateData, limite, semParcelas: !mes });
  const compras = useEscuta<Parcelamento[]>(mes ? 'sem-compras' : `compras|${limite ?? ''}`, (cb, erro) => {
    if (!mes) return observarParcelamentos(uid, limite, cb, erro);
    cb([]);
    return () => {};
  });
  return { lista: movs.lista && compras.valor && juntarLinhas(movs.lista, compras.valor, limite), falha: movs.falha ?? compras.falha };
}
/** Faturas sem pagamento que já fecharam ou estão abertas. Um ciclo e o prazo de vencimento somam no máximo uns dois meses. */
export function useFaturasSemPagamento() {
  const { uid, hoje: dia } = useDados();
  const ate = limiteDasFaturas(dia);
  return useEscuta<Fatura[]>(`faturas|${ate}`, (cb, erro) => observarFaturasSemPagamento(uid, ate, cb, erro));
}
