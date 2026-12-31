import { useEffect, useState } from 'react';
import { Botao, Carregando, Detalhes, Falhou, Icone, Tela, Vazio } from '../componentes/base';
import { IconeMov, useNomeConta, Valor } from '../componentes/financas';
import { dataBR, diaPorExtenso } from '../dominio/datas';
import { NOME_MODO, modoDe } from '../dominio/cofrinho';
import { reais } from '../dominio/dinheiro';
import { NOME_FORMA, NOME_TIPO } from '../dominio/movimentacoes';
import type { Movimentacao } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados } from '../estado/dados';
import { useRascunho } from '../estado/rascunho';
import { irInicio, Redirecionar, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { tipoDeFalha, type Falha } from '../servicos/erros';
import { dadosDaMovimentacao, editarMovimentacao, excluirMovimentacao, observarMovimentacao } from '../servicos/movimentacoes';
import { JA } from './Novo';

export function Lancamento({ id }: { id: string }) {
  const { uid, categorias, hoje } = useDados();
  const [m, setM] = useState<Movimentacao | null>();
  const [falha, setFalha] = useState<Falha | null>(null);
  const { editar } = useRascunho();
  const { avisar, perguntar } = useAvisos();
  const nomeConta = useNomeConta();
  useEffect(() => { setM(undefined); return observarMovimentacao(uid, id, setM, e => setFalha(tipoDeFalha(e))); }, [uid, id]);

  if (falha || m === undefined) return <Tela titulo="Lançamento">{falha ? <Falhou tipo={falha} /> : <Carregando />}</Tela>;
  if (!m || m.situacao !== 'ativa') return <Tela titulo="Lançamento"><Vazio icone="search" titulo="Este lançamento não existe mais" /></Tela>;

  const modo = modoDe(m);
  const confirmar = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Confirmar?', texto: <p>{m.descricao}, {reais(m.valorCentavos)}. O saldo da conta vai mudar agora{m.data > hoje ? ' e a data passa a ser hoje' : ''}.</p>, sim: 'Confirmar',
      acao: async () => { await editarMovimentacao(uid, id, operacaoId, { ...dadosDaMovimentacao(m), status: 'efetivada', data: m.data > hoje ? hoje : m.data }); avisar('Confirmado. Saldo atualizado.'); } });
  };
  const excluir = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Excluir este lançamento?', texto: <p>{m.descricao}, {reais(m.valorCentavos)}.{m.status === 'efetivada' && (modo && modo !== 'guardar' ? ' O saldo e o que falta devolver voltam a ser os de antes.' : ' O saldo volta a ser o de antes.')}</p>, sim: 'Excluir', nao: 'Não excluir', perigo: true,
      acao: async () => { await excluirMovimentacao(uid, id, operacaoId); voltar(); avisar('Lançamento excluído.'); } });
  };
  return <Tela titulo={modo ? 'Cofrinho' : NOME_TIPO[m.tipo]}>
    <div className="ttl"><IconeMov m={m} /><p>{m.descricao}</p><strong className={`num ${m.tipo === 'receita' ? 'in' : ''}`}><Valor centavos={m.valorCentavos} /></strong>{m.status === 'prevista' && <span className="tag warn">Prevista</span>}</div>
    <div className="card fino"><Detalhes itens={[
      ['Data', dataBR(m.data)],
      modo && ['Movimento', NOME_MODO[modo]],
      m.categoriaId !== null && ['Categoria', categorias.find(c => c.id === m.categoriaId)?.nome],
      m.formaPagamento && ['Pagamento', NOME_FORMA[m.formaPagamento]],
      [m.tipo === 'transferencia' ? 'Saiu de' : 'Conta', nomeConta(m.contaId)],
      m.contaDestinoId !== null && ['Foi para', nomeConta(m.contaDestinoId)],
      ['Situação', m.status === 'prevista' ? 'Prevista' : 'Efetivada'],
    ]} /></div>
    <div className="stack depois">
      {m.status === 'prevista' && <Botao icone="check" onClick={confirmar}>{JA[m.tipo]}</Botao>}
      {modo ? <p className="mut centro-texto">Para corrigir, exclua e registre de novo.</p> : <Botao estilo="sec2" icone="pencil" onClick={() => editar(m)}>Editar</Botao>}
      <Botao estilo="red" icone="trash-2" onClick={excluir}>Excluir</Botao></div>
  </Tela>;
}

export function Salvo() {
  const { salvo, setSalvo, comecar } = useRascunho();
  const { uid, contas, hoje } = useDados();
  const { avisar, perguntar } = useAvisos();
  if (!salvo) return <Redirecionar para="/" />;
  const { dados, original } = salvo;
  const mudaram = contas.filter(c => c.id in salvo.saldosAntes && c.saldoAtualCentavos !== salvo.saldosAntes[c.id]);
  const desfazer = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Desfazer?', texto: <p>{original ? 'O lançamento volta a ser como era antes.' : 'O lançamento será excluído.'}</p>, sim: 'Desfazer', perigo: true, acao: async () => {
      await (original ? editarMovimentacao(uid, salvo.id, operacaoId, dadosDaMovimentacao(original)) : excluirMovimentacao(uid, salvo.id, operacaoId));
      irInicio(() => setSalvo(null)); avisar('Pronto, foi desfeito.');
    } });
  };
  return <main className="scr win"><div className="body"><div className="chk"><Icone nome="check" /></div>
    <h1 tabIndex={-1}>{NOME_TIPO[dados.tipo]} {original ? 'atualizada' : 'registrada'}</h1>
    <div className="card"><Detalhes itens={[
      [dados.descricao.trim() || NOME_TIPO[dados.tipo], <span className="num">{reais(dados.valorCentavos)}</span>],
      ['Data', diaPorExtenso(dados.data, hoje)],
      dados.status === 'prevista' && ['Situação', 'Prevista'],
      ...mudaram.map(c => [`Saldo de ${c.nome}`, <span className="num"><Valor centavos={c.saldoAtualCentavos} /></span>] as const),
    ]} /></div></div>
    <div className="foot"><Botao onClick={() => irInicio()}>Ir para o início</Botao><Botao estilo="gho" onClick={() => comecar(true)}>Registrar outro</Botao><Botao estilo="gho" onClick={desfazer}>Desfazer</Botao></div></main>;
}
