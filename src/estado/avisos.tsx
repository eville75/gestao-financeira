import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Botao } from '../componentes/base';
import { mensagemDeErro } from '../servicos/erros';
import { useCaminho } from './rotas';

interface Pergunta { titulo: string; texto: ReactNode; sim: string; nao?: string; perigo?: boolean; acao: () => Promise<unknown> | void }
interface Avisos { avisar(texto: string): void; perguntar(p: Pergunta): void; mostrar(titulo: string, corpo: ReactNode): void; fechar(): void }
const Contexto = createContext<Avisos | null>(null);
export const useAvisos = () => useContext(Contexto)!;

type Painel = { titulo: string; corpo: ReactNode; pergunta?: Pergunta };

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [texto, setTexto] = useState('');
  const [painel, setPainel] = useState<Painel | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const dialogo = useRef<HTMLDialogElement>(null);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mostradoEm = useRef(0);
  const caminho = useCaminho();

  const avisar = useCallback((t: string) => {
    setTexto(t);
    mostradoEm.current = Date.now();
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => setTexto(''), 3800);
  }, []);
  const abrir = useCallback((p: Painel) => { setErro(''); setOcupado(false); setPainel(p); }, []);
  const fechar = useCallback(() => setPainel(null), []);
  useEffect(() => {
    fechar();
    // O aviso acompanha a troca de tela que ele anuncia, mas não cobre a seguinte.
    if (Date.now() - mostradoEm.current > 700) setTexto('');
  }, [caminho, fechar]);
  useEffect(() => {
    const d = dialogo.current!;
    if (painel && !d.open) d.showModal();
    if (!painel && d.open) d.close();
  }, [painel]);

  const valor = useMemo<Avisos>(() => ({
    avisar, fechar,
    perguntar: p => abrir({ titulo: p.titulo, corpo: p.texto, pergunta: p }),
    mostrar: (titulo, corpo) => abrir({ titulo, corpo }),
  }), [avisar, abrir, fechar]);

  async function confirmar(p: Pergunta) {
    setErro(''); setOcupado(true);
    try { await p.acao(); fechar(); } catch (e) { setErro(mensagemDeErro(e)); }
    setOcupado(false);
  }

  const p = painel?.pergunta;
  return <Contexto value={valor}>
    {children}
    <dialog ref={dialogo} className="painel" aria-labelledby="painel-titulo"
      onCancel={e => { e.preventDefault(); if (!ocupado) fechar(); }} onClick={e => { if (e.target === e.currentTarget && !ocupado) fechar(); }}>
      {painel && <div className="painel-corpo">
        <h2 id="painel-titulo" tabIndex={-1}>{painel.titulo}</h2>
        {painel.corpo}
        <p className="err" role="alert">{erro}</p>
        <div className="stack">
          {p && <Botao estilo={p.perigo ? 'red' : ''} ocupado={ocupado} onClick={() => confirmar(p)}>{p.sim}</Botao>}
          <Botao estilo={p ? 'gho' : ''} disabled={ocupado} onClick={fechar}>{p ? p.nao ?? 'Voltar' : 'Entendi'}</Botao>
        </div>
      </div>}
    </dialog>
    <div id="toast" role="status" className={texto ? 'on' : ''}>{texto}</div>
  </Contexto>;
}
