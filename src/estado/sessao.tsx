import type { User } from 'firebase/auth';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Autorizado, Usuario } from '../dominio/tipos';
import { adiantarInicio } from '../servicos/adiantar';
import { jaEntrou } from '../servicos/firebase';
import { conferirRedirecionamento, observarAutorizacao, observarLogin, observarPerfil, voltandoDoGoogle, type Leitura } from '../servicos/sessao';
import { mensagemDeErro } from '../servicos/erros';
import { temaDoPerfil } from './tema';

export type Sessao =
  | { fase: 'carregando' | 'semConexao' }
  | { fase: 'fora'; erro: string }
  | { fase: 'negado'; email: string }
  | { fase: 'primeiroAcesso'; usuario: User }
  | { fase: 'dentro'; usuario: User; admin: boolean; perfil: Usuario };

const Contexto = createContext<Sessao>({ fase: 'carregando' });
export const useSessao = () => useContext(Contexto);
export function useDentro() {
  const s = useSessao();
  if (s.fase !== 'dentro') throw new Error('Tela interna aberta sem sessão');
  return s;
}

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<User | null>();
  const [autorizacao, setAutorizacao] = useState<Leitura<Autorizado>>();
  const [perfil, setPerfil] = useState<Leitura<Usuario>>();
  const [erro, setErro] = useState('');
  const [demorou, setDemorou] = useState(false);

  useEffect(() => {
    conferirRedirecionamento().catch(e => setErro(mensagemDeErro(e)));
    return observarLogin(u => { setAutorizacao(undefined); setPerfil(undefined); setUsuario(u); });
  }, []);

  const email = usuario?.email ?? '';
  useEffect(() => {
    if (!usuario) return;
    if (!email) return setAutorizacao(null);
    // Fica ouvindo: quem perde a autorização sai na hora (RF002).
    return observarAutorizacao(email, setAutorizacao, () => setAutorizacao(null));
  }, [usuario, email]);

  const liberado = autorizacao?.ativo === true;
  const barrado = autorizacao === null || autorizacao?.ativo === false;
  useEffect(() => usuario ? adiantarInicio(usuario.uid) : undefined, [usuario]);
  useEffect(() => {
    // Não espera a permissão: se ela faltar, o próprio banco recusa.
    if (!usuario || barrado) return;
    return observarPerfil(usuario.uid, p => { temaDoPerfil(p?.tema); setPerfil(p); }, () => setPerfil(undefined));
  }, [usuario, barrado]);

  const esperando = usuario === undefined || (usuario !== null && (autorizacao === undefined || (liberado && perfil === undefined)));
  useEffect(() => {
    setDemorou(false);
    if (!esperando) return;
    const t = setTimeout(() => setDemorou(true), 10_000);
    return () => clearTimeout(t);
  }, [esperando]);

  let sessao: Sessao;
  // Aparelho novo: a tela de entrada não precisa esperar o Firebase terminar de carregar.
  if (usuario === undefined && !jaEntrou && !voltandoDoGoogle()) sessao = { fase: 'fora', erro };
  else if (esperando) sessao = { fase: demorou ? 'semConexao' : 'carregando' };
  else if (!usuario) sessao = { fase: 'fora', erro };
  else if (!autorizacao || !liberado) sessao = { fase: 'negado', email };
  else if (!perfil) sessao = { fase: 'primeiroAcesso', usuario };
  else sessao = { fase: 'dentro', usuario, admin: autorizacao.papel === 'admin', perfil };
  return <Contexto value={sessao}>{children}</Contexto>;
}
