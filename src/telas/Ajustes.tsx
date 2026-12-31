import { useEffect, useState } from 'react';
import { Botao, Carregando, Falhou, Icone, ItemMenu, Tela, TelaDeAba, Vazio } from '../componentes/base';
import { Campo, Escolha } from '../componentes/campos';
import { LinhaInstalar } from '../componentes/Instalar';
import type { Autorizado } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useRascunho } from '../estado/rascunho';
import { ir, irInicio } from '../estado/rotas';
import { useDentro } from '../estado/sessao';
import { mudarTema, useTema, type Tema } from '../estado/tema';
import { mensagemDeErro, tipoDeFalha, type Falha } from '../servicos/erros';
import { guardarTema } from '../servicos/perfil';
import { autorizarPessoa, gmailValido, LIMITE_PESSOAS, observarPessoas, removerPessoa } from '../servicos/pessoas';
import { sair } from '../servicos/sessao';
import { AvisoPrivacidade } from './Entrada';

export function Ajustes() {
  const { perfil, usuario, admin } = useDentro();
  const tema = useTema();
  const { perguntar } = useAvisos();
  const { limpar, setSalvo } = useRascunho();
  const trocarTema = (t: string) => { mudarTema(t as Tema); guardarTema(usuario.uid, t as Tema).catch(() => { /* já vale neste aparelho */ }); };
  return <TelaDeAba titulo="Ajustes">
    <div className="card quem"><span className="ava" aria-hidden="true">{perfil.nome[0]?.toUpperCase()}</span><div><b>{perfil.nome}</b><p className="sm mut quebra">{perfil.email}</p></div></div>
    <div className="rows">
      <ItemMenu para="/contas" icone="landmark" titulo="Contas" texto="Bancos e dinheiro em espécie" />
      <ItemMenu para="/cofrinhos" icone="piggy-bank" titulo="Cofrinho" texto="Dinheiro guardado, fora do saldo" />
      <ItemMenu para="/categorias" icone="shapes" titulo="Categorias" texto="Para organizar os gastos" /></div>
    {admin && <><h2 className="day">Só para o administrador</h2><div className="rows">
      <ItemMenu para="/pessoas" icone="users" titulo="Adicionar pessoas" texto="Quem pode entrar no aplicativo" />
      <ItemMenu para="/atender" icone="headset" titulo="Atender com código" texto="Digitar o código de uma pessoa" /></div></>}
    <h2 className="day">Aparência</h2>
    <Escolha nome="tema" rotulo="Aparência" estilo="seg" valor={tema} aoMudar={trocarTema} opcoes={[{ id: 'claro', nome: 'Claro' }, { id: 'escuro', nome: 'Escuro' }, { id: 'automatico', nome: 'Automático' }]} />
    <LinhaInstalar envolver={l => <><h2 className="day">No seu celular</h2><div className="rows">{l}</div></>} />
    <h2 className="day">Dados e acesso</h2>
    <div className="rows">
      <ItemMenu para="/privacidade" icone="shield-check" titulo="Privacidade" texto="Quem pode ver seus dados" />
      <ItemMenu para="/ajuda" icone="key-round" titulo="Ajuda técnica" texto="Gerar um código de acesso" /></div>
    <div className="depois"><Botao estilo="red" icone="log-out" onClick={() => perguntar({ titulo: 'Sair da conta?', texto: <p>Para voltar, basta entrar com o Google de novo.</p>, sim: 'Sair', acao: async () => { limpar(); setSalvo(null); await sair(); } })}>Sair da conta</Botao></div>
  </TelaDeAba>;
}

export const Cartoes = () => <TelaDeAba titulo="Cartões"><Vazio icone="credit-card" titulo="Os cartões ainda vão chegar">
  <p className="mut espaco">Faturas e compras parceladas entram na próxima etapa do aplicativo.</p><Botao estilo="sec2" onClick={() => irInicio()}>Ir para o início</Botao></Vazio></TelaDeAba>;

export const Privacidade = () => <Tela titulo="Privacidade" reserva="/ajustes"><AvisoPrivacidade />
  <div className="depois"><Botao estilo="sec2" icone="key-round" onClick={() => ir('/ajuda')}>Abrir ajuda técnica</Botao></div></Tela>;

export function Pessoas() {
  const { usuario } = useDentro();
  const { avisar, perguntar } = useAvisos();
  const [pessoas, setPessoas] = useState<Autorizado[]>();
  const [falha, setFalha] = useState<Falha | null>(null);
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => observarPessoas(setPessoas, e => setFalha(tipoDeFalha(e))), []);

  async function autorizar() {
    const e = email.trim().toLowerCase();
    if (!gmailValido(e)) return setErro('Digite um endereço completo do Gmail, como nome@gmail.com.');
    setErro(''); setOcupado(true);
    try { await autorizarPessoa(e, usuario.uid); setEmail(''); avisar('Pessoa autorizada.'); } catch (x) { setErro(mensagemDeErro(x)); }
    setOcupado(false);
  }
  return <Tela titulo="Pessoas autorizadas" reserva="/ajustes">
    <p className="mut espaco">Só estas pessoas entram no aplicativo. Aqui você libera a entrada, mas não vê os dados de ninguém.</p>
    {falha ? <Falhou tipo={falha} /> : !pessoas ? <Carregando /> : <>
      <div className="rows">{pessoas.map(p => <div className="row" key={p.id}><span className="dot">{p.id[0].toUpperCase()}</span><span><b>{p.id}</b><small>{p.papel === 'admin' ? 'Administrador' : p.ativo ? 'Pode entrar' : 'Bloqueada'}</small></span>
        {p.papel === 'usuario' && <button type="button" className="rnd perigo" aria-label={`Remover ${p.id}`} onClick={() => perguntar({ titulo: 'Remover o acesso?', texto: <p className="quebra">{p.id} não poderá mais entrar. Os dados dessa pessoa continuam guardados.</p>, sim: 'Remover', perigo: true, acao: async () => { await removerPessoa(p.id); avisar('Acesso removido.'); } })}><Icone nome="trash-2" /></button>}</div>)}</div>
      <p className="sm mut contagem">{pessoas.length} de {LIMITE_PESSOAS} lugares usados</p>
      {pessoas.length < LIMITE_PESSOAS && <><Campo id="email" type="email" inputMode="email" autoCapitalize="none" titulo="Autorizar outra pessoa" dica="Escreva o Gmail que a pessoa usa no celular. Depois, mande para ela o endereço do aplicativo." placeholder="nome@gmail.com" value={email} erro={erro} onChange={e => setEmail(e.target.value)} />
        <div className="depois"><Botao ocupado={ocupado} onClick={autorizar}>Autorizar</Botao></div></>}</>}
  </Tela>;
}
