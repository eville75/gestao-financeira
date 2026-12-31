import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { hoje } from '../dominio/datas';
import type { Categoria, Conta, Movimentacao } from '../dominio/tipos';
import { observarCategorias } from '../servicos/categorias';
import { observarContas } from '../servicos/contas';
import { tipoDeFalha, type Falha } from '../servicos/erros';
import { observarMovimentacoes, type Consulta } from '../servicos/movimentacoes';
import { useDentro } from './sessao';

interface Dados { uid: string; /** Banco e dinheiro, sem os cofrinhos. */ contas: Conta[]; cofrinhos: Conta[]; categorias: Categoria[]; pronto: boolean; falha: Falha | null; hoje: string; oculto: boolean; alternarOculto(): void }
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
  const [falha, setFalha] = useState<Falha | null>(null);
  const [dia, setDia] = useState(hoje);
  const [oculto, setOculto] = useState(() => localStorage.getItem('gf-oculto') === '1');

  useEffect(() => {
    const erro = (e: unknown) => setFalha(tipoDeFalha(e));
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
    uid, contas: contas?.filter(c => c.tipo !== 'cofrinho') ?? [], cofrinhos: contas?.filter(c => c.tipo === 'cofrinho') ?? [], categorias: categorias ?? [], pronto: Boolean(contas && categorias), falha, hoje: dia, oculto,
    alternarOculto: () => setOculto(o => { localStorage.setItem('gf-oculto', o ? '0' : '1'); return !o; }),
  }), [uid, contas, categorias, falha, dia, oculto]);
  return <Contexto value={valor}>{children}</Contexto>;
}

/** O banco encerra a escuta quando falha; enquanto ele prepara as buscas, é preciso pedir de novo. */
const REPETIR_EM = 15_000;
/** Última resposta de cada consulta, para a tela aparecer cheia ao voltar para ela. */
const lembradas = new Map<string, Movimentacao[]>();

export function useMovimentacoes({ mes, ateData, limite, saiuDe, foiPara }: Consulta) {
  const { uid } = useDados();
  const chave = [uid, mes, ateData, limite, saiuDe, foiPara].join('|');
  const [resposta, setResposta] = useState<{ chave: string; lista?: Movimentacao[]; falha?: Falha }>({ chave });
  useEffect(() => {
    let parar = () => {}, espera: ReturnType<typeof setTimeout> | undefined;
    const ouvir = () => {
      parar = observarMovimentacoes(uid, { mes, ateData, limite, saiuDe, foiPara },
        lista => { lembradas.set(chave, lista); setResposta({ chave, lista }); },
        e => {
          const falha = tipoDeFalha(e);
          setResposta({ chave, falha });
          if (falha === 'preparando') espera = setTimeout(ouvir, REPETIR_EM);
        });
    };
    ouvir();
    return () => { parar(); clearTimeout(espera); };
  }, [uid, chave, mes, ateData, limite, saiuDe, foiPara]);
  const atual: typeof resposta = resposta.chave === chave ? resposta : { chave };
  const lista = atual.lista ?? lembradas.get(chave);
  return { lista, falha: lista ? null : atual.falha ?? null };
}
