import type { User } from 'firebase/auth';
import { useState } from 'react';
import { ARTE_ENTRADA } from '../componentes/arteEntrada';
import { Botao, Info, Ponto, Vazio } from '../componentes/base';
import { Erro } from '../componentes/campos';
import { BotaoInstalar } from '../componentes/Instalar';
import { LOGO_GOOGLE } from '../componentes/logoGoogle';
import { useAvisos } from '../estado/avisos';
import { useTema } from '../estado/tema';
import { configurado, usandoEmulador } from '../servicos/firebase';
import { mensagemDeErro } from '../servicos/erros';
import { iniciarUso } from '../servicos/perfil';
import { entrarComGoogle, entrarNoEmulador, sair } from '../servicos/sessao';

const COMO_ENTRAR = [
  ['Toque em “Entrar com Google”', 'É a mesma conta que você usa no celular.'],
  ['Escolha o seu e-mail', 'Não precisa criar outra senha.'],
  ['Pronto, é só usar', 'Seus lançamentos aparecem só para você.'],
];

export function Entrar({ erroInicial }: { erroInicial: string }) {
  const [erro, setErro] = useState(erroInicial);
  const [ocupado, setOcupado] = useState(false);
  const { mostrar } = useAvisos();

  async function entrar() {
    setErro(''); setOcupado(true);
    try {
      if (usandoEmulador) await entrarNoEmulador(new URLSearchParams(location.search).get('email') ?? 'chefe@gmail.com');
      else await entrarComGoogle();
    } catch (e) { setErro(mensagemDeErro(e)); }
    setOcupado(false);
  }

  return <main className="scr log">
    <div className="art" dangerouslySetInnerHTML={{ __html: ARTE_ENTRADA }} />
    <div className="txt"><h1 tabIndex={-1}>Saiba para onde vai seu dinheiro</h1><p>Anote um gasto em segundos e veja quanto ainda sobra no mês.</p></div>
    <div className="foot">
      <Erro texto={configurado ? erro : 'O aplicativo ainda não foi ligado ao banco de dados.'} />
      <Botao estilo="wht" ocupado={ocupado} disabled={!configurado} onClick={entrar}>
        {!ocupado && <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: LOGO_GOOGLE }} />}Entrar com Google</Botao>
      <Botao estilo="gho" onClick={() => mostrar('Como entrar', <>
        <ol className="steps">{COMO_ENTRAR.map(([t, x], i) => <li key={t}><span className="nst">{i + 1}</span><span><b>{t}</b><span className="mut">{x}</span></span></li>)}</ol>
        <Info icone="circle-help"><p><b>Não conseguiu entrar?</b> Peça para quem lhe indicou o aplicativo liberar o seu e-mail.</p></Info></>)}>Primeira vez? Veja como entrar</Botao>
      <BotaoInstalar />
      <SemBanco />
    </div>
  </main>;
}

export const Negado = ({ email }: { email: string }) => <main className="scr">
  <div className="body centro"><Vazio icone="lock" cor="out" titulo="Esta conta ainda não tem permissão">
    <p className="mut espaco">O endereço <b className="quebra">{email}</b> não está na lista de pessoas autorizadas.</p>
    <p className="mut">Peça para quem lhe indicou o aplicativo liberar o seu e-mail e tente de novo.</p></Vazio></div>
  <div className="foot"><Botao onClick={() => sair()}>Tentar com outra conta</Botao></div>
</main>;

export function PrimeiroAcesso({ usuario }: { usuario: User }) {
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const tema = useTema();
  const nome = usuario.displayName?.split(' ')[0];

  async function comecar() {
    setErro(''); setOcupado(true);
    try { await iniciarUso(usuario.uid, usuario.displayName ?? '', usuario.email!, tema); }
    catch (e) { setErro(mensagemDeErro(e)); setOcupado(false); }
  }
  return <main className="scr">
    <div className="body boas-vindas"><h1 tabIndex={-1}>{nome ? `Olá, ${nome}!` : 'Olá!'}</h1>
      <p className="mut">Antes de começar, veja quem pode ver os seus dados.</p><AvisoPrivacidade /></div>
    <div className="foot"><Erro texto={erro} /><Botao ocupado={ocupado} onClick={comecar}>Entendi, começar</Botao>
      <Botao estilo="gho" disabled={ocupado} onClick={() => sair()}>Sair</Botao></div>
  </main>;
}

/** Deixa claro que nada vem do banco. */
export const SemBanco = () => <p className="sem-banco">Este aplicativo não acessa nenhum dado bancário. Os valores são só os que você informa, para registro e para saber onde está gastando mais.</p>;

const PRIVACIDADE = [
  ['landmark', 'Nenhum dado bancário é acessado', 'Os valores são só os que você informa, para registro e para saber onde está gastando mais.'],
  ['users', 'No aplicativo, só você vê seu dinheiro', 'As outras pessoas não veem seus lançamentos.'],
  ['shield-check', 'O administrador também não vê', 'Ele só libera quem pode entrar no aplicativo.'],
  ['key-round', 'Ajuda técnica só com seu código', 'Sem o código que você gera, o desenvolvedor não abre seus dados no aplicativo.'],
] as const;
/** Texto do RNF018: diz também o que o código de suporte não impede. */
export const AvisoPrivacidade = () => <>
  <ul className="steps">{PRIVACIDADE.map(([i, t, x]) => <li key={t}><Ponto icone={i} /><span><b>{t}</b><span className="mut">{x}</span></span></li>)}</ul>
  <Info icone="lock"><p>Seus dados ficam guardados no Firebase, do Google. O dono do projeto ainda consegue abrir o banco de dados por fora do aplicativo, sem código.</p></Info></>;
