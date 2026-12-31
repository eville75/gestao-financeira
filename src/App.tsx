import { useEffect, useState } from 'react';
import { Botao, Carregando, Icone, Vazio } from './componentes/base';
import { Menu } from './componentes/Menu';
import type { Passo } from './dominio/movimentacoes';
import { ProvedorAvisos } from './estado/avisos';
import { ProvedorDados } from './estado/dados';
import { ProvedorRascunho } from './estado/rascunho';
import { Redirecionar, useCaminho } from './estado/rotas';
import { useSessao } from './estado/sessao';
import { Ajustes, Pessoas, Privacidade } from './telas/Ajustes';
import { Cartoes, EditarCartao, MeusCartoes } from './telas/Cartoes';
import { Categorias, EditarCategoria } from './telas/Categorias';
import { Cofrinho, Cofrinhos } from './telas/Cofrinho';
import { Compra, Parcelas } from './telas/Compra';
import { Contas, EditarConta } from './telas/Contas';
import { Entrar, Negado, PrimeiroAcesso } from './telas/Entrada';
import { Fatura } from './telas/Fatura';
import { esquecerFiltro, Historico } from './telas/Historico';
import { Inicio } from './telas/Inicio';
import { Lancamento, Salvo } from './telas/Lancamento';
import { Novo } from './telas/Novo';
import { Ajuda, Atender } from './telas/Suporte';

function Interna({ caminho, admin }: { caminho: string; admin: boolean }) {
  const [, tela, id = '', acao = '', sub = ''] = caminho.split('/');
  switch (tela) {
    case '': return <Inicio />;
    case 'historico': return <Historico />;
    case 'cartoes': return <Cartoes />;
    case 'ajustes': return <Ajustes />;
    case 'novo': return /^[123]$/.test(id) ? <Novo passo={Number(id) as Passo} /> : <Redirecionar para="/" />;
    case 'salvo': return <Salvo />;
    case 'lancamento': return <Lancamento key={id} id={id} acao={acao} />;
    case 'meus-cartoes': return <MeusCartoes />;
    case 'cartao': return <EditarCartao key={id} id={id} />;
    case 'fatura': return <Fatura key={id + acao + sub} cartaoId={id} mes={acao} acao={sub} />;
    case 'parcelas': return <Parcelas />;
    case 'compra': return <Compra key={id + acao} id={id} acao={acao} />;
    case 'contas': return <Contas />;
    case 'conta': return <EditarConta key={id} id={id} />;
    case 'cofrinhos': return <Cofrinhos />;
    case 'cofrinho': return <Cofrinho key={id + acao} id={id} acao={acao} />;
    case 'categorias': return <Categorias />;
    case 'categoria': return <EditarCategoria key={id} id={id} />;
    case 'privacidade': return <Privacidade />;
    case 'ajuda': return <Ajuda />;
    case 'pessoas': return admin ? <Pessoas /> : <Redirecionar para="/" />;
    case 'atender': return admin ? <Atender /> : <Redirecionar para="/" />;
    default: return <Redirecionar para="/" />;
  }
}

function SemInternet() {
  const [fora, setFora] = useState(!navigator.onLine);
  useEffect(() => {
    const ver = () => setFora(!navigator.onLine);
    addEventListener('online', ver); addEventListener('offline', ver);
    return () => { removeEventListener('online', ver); removeEventListener('offline', ver); };
  }, []);
  return fora && <p className="sem-internet" role="status"><Icone nome="wifi-off" />Sem internet. Dá para olhar, mas não para salvar.</p>;
}

export function App() {
  const sessao = useSessao();
  const caminho = useCaminho();
  useEffect(() => { if (sessao.fase === 'fora') esquecerFiltro(); }, [sessao.fase]);
  let tela;
  switch (sessao.fase) {
    case 'carregando': tela = <main className="scr"><div className="body centro"><Carregando /></div></main>; break;
    case 'semConexao': tela = <main className="scr"><div className="body centro"><Vazio icone="wifi-off" titulo="Sem conexão"><p className="mut espaco">Não deu para conferir o seu acesso. Veja se a internet está funcionando.</p><Botao onClick={() => location.reload()}>Tentar de novo</Botao></Vazio></div></main>; break;
    case 'fora': tela = <Entrar key={sessao.erro} erroInicial={sessao.erro} />; break;
    case 'negado': tela = <Negado email={sessao.email} />; break;
    case 'primeiroAcesso': tela = <PrimeiroAcesso usuario={sessao.usuario} />; break;
    // A chave recomeça tudo quando muda a pessoa: nada de uma conta aparece para outra.
    case 'dentro': tela = <ProvedorDados key={sessao.usuario.uid}><Interna caminho={caminho} admin={sessao.admin} />{!/^\/(novo|salvo)/.test(caminho) && <Menu caminho={caminho} />}</ProvedorDados>;
  }
  return <ProvedorRascunho><ProvedorAvisos><SemInternet />{tela}</ProvedorAvisos></ProvedorRascunho>;
}
