import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { hoje } from '../dominio/datas';
import type { Categoria, Conta, Movimentacao } from '../dominio/tipos';
import { observarCategorias } from '../servicos/categorias';
import { observarContas } from '../servicos/contas';
import { observarMovimentacoes, type Consulta } from '../servicos/movimentacoes';
import { useDentro } from './sessao';

interface Dados { uid: string; contas: Conta[]; categorias: Categoria[]; pronto: boolean; falhou: boolean; hoje: string; oculto: boolean; alternarOculto(): void }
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
  const [falhou, setFalhou] = useState(false);
  const [dia, setDia] = useState(hoje);
  const [oculto, setOculto] = useState(() => localStorage.getItem('gf-oculto') === '1');

  useEffect(() => {
    const erro = () => setFalhou(true);
    const parar = [observarContas(uid, setContas, erro), observarCategorias(uid, c => setCategorias(ordenar(c)), erro)];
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
    uid, contas: contas ?? [], categorias: categorias ?? [], pronto: Boolean(contas && categorias), falhou, hoje: dia, oculto,
    alternarOculto: () => setOculto(o => { localStorage.setItem('gf-oculto', o ? '0' : '1'); return !o; }),
  }), [uid, contas, categorias, falhou, dia, oculto]);
  return <Contexto value={valor}>{children}</Contexto>;
}

/** Última resposta de cada consulta, para a tela aparecer cheia ao voltar para ela. */
const lembradas = new Map<string, Movimentacao[]>();

export function useMovimentacoes({ mes, ateData, limite }: Consulta) {
  const { uid } = useDados();
  const chave = [uid, mes, ateData, limite].join('|');
  const [resposta, setResposta] = useState<{ chave: string; lista?: Movimentacao[]; falhou?: boolean }>({ chave });
  useEffect(() => observarMovimentacoes(uid, { mes, ateData, limite },
    lista => { lembradas.set(chave, lista); setResposta({ chave, lista }); },
    () => setResposta({ chave, falhou: true })), [uid, chave, mes, ateData, limite]);
  const atual = resposta.chave === chave ? resposta : { chave };
  return { lista: atual.lista ?? lembradas.get(chave), falhou: Boolean((atual as typeof resposta).falhou) };
}
