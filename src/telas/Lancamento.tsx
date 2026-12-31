import { useEffect, useState } from 'react';
import { Botao, Carregando, Detalhes, Falhou, Icone, Info, ItemMenu, Ponto, Tela, Vazio } from '../componentes/base';
import { TagFatura } from '../componentes/cartao';
import { IconeMov, useNomeConta, Valor } from '../componentes/financas';
import { dataBR, diaPorExtenso, mesPorExtenso } from '../dominio/datas';
import { NOME_MODO, modoDe } from '../dominio/cofrinho';
import { reais } from '../dominio/dinheiro';
import { ehCredito } from '../dominio/faturas';
import { NOME_FORMA, NOME_TIPO } from '../dominio/movimentacoes';
import type { Movimentacao } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados } from '../estado/dados';
import { useRascunho } from '../estado/rascunho';
import { ir, irInicio, Redirecionar, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { tipoDeFalha, type Falha } from '../servicos/erros';
import { dadosDaMovimentacao, devolverCompra, editarMovimentacao, excluirMovimentacao, observarMovimentacao } from '../servicos/movimentacoes';
import { excluirParcelamento } from '../servicos/parcelamentos';
import { CorrigirParcela, faturaDaParcela } from './Compra';
import { Creditos, Devolver, useCreditos } from './Devolucao';
import { JA } from './Novo';

export function Lancamento({ id, acao }: { id: string; acao: string }) {
  const { uid, categorias, cartoes, hoje } = useDados();
  const [m, setM] = useState<Movimentacao | null>();
  const [falha, setFalha] = useState<Falha | null>(null);
  const { editar } = useRascunho();
  const { avisar, perguntar } = useAvisos();
  const nomeConta = useNomeConta();
  const creditos = useCreditos(id);
  useEffect(() => { setM(undefined); return observarMovimentacao(uid, id, setM, e => setFalha(tipoDeFalha(e))); }, [uid, id]);

  if (falha || m === undefined) return <Tela titulo="Lançamento">{falha ? <Falhou tipo={falha} /> : <Carregando />}</Tela>;
  const devolvida = m?.situacao === 'cancelada' && !m.parcelamentoId;
  if (!m || (m.situacao !== 'ativa' && !devolvida)) return <Tela titulo="Lançamento"><Vazio icone="search" titulo="Este lançamento não existe mais" /></Tela>;

  const modo = modoDe(m), cartao = cartoes.find(c => c.id === m.cartaoId);
  const fatura = cartao && faturaDaParcela(cartao, m, hoje), paga = fatura?.status === 'paga', parcela = m.parcelamentoId !== null;
  if (acao === 'corrigir') return parcela && !paga ? <CorrigirParcela m={m} /> : <Redirecionar para={`/lancamento/${id}`} />;
  const credito = ehCredito(m), compraId = m.tipo === 'despesa' && 'compraId' in m ? m.compraId : undefined, parcelada = 'compraParcelada' in m && m.compraParcelada;
  const comum = cartao && !parcela && !credito && !devolvida, resta = m.valorCentavos - creditos.total, temCredito = creditos.total > 0;
  if (acao === 'devolver' && !creditos.lista) return <Tela titulo="Devolver compra"><Carregando /></Tela>;
  if (acao === 'devolver') return comum && paga && m.categoriaId ? <Devolver compra={{ id, parcelada: false, descricao: m.descricao, categoriaId: m.categoriaId }} cartao={cartao} pago={resta} faltam={{ quantas: 0, valor: 0 }} reserva={`/lancamento/${id}`} /> : <Redirecionar para={`/lancamento/${id}`} />;
  const devolver = () => {
    if (paga) return ir(`/lancamento/${id}/devolver`);
    const operacaoId = novoId();
    perguntar({ titulo: 'Devolveu esta compra?', texto: <p>A fatura ainda não foi paga, então a compra é cancelada e {reais(m.valorCentavos)} saem do total. Se foi só uma parte, use Editar e mude o valor.</p>, sim: 'Cancelar a compra', nao: 'Voltar', perigo: true,
      acao: async () => { await devolverCompra(uid, id, operacaoId); avisar('Compra cancelada. O valor saiu da fatura.'); } });
  };
  const confirmar = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Confirmar?', texto: <p>{m.descricao}, {reais(m.valorCentavos)}. O saldo da conta vai mudar agora{m.data > hoje ? ' e a data passa a ser hoje' : ''}.</p>, sim: 'Confirmar',
      acao: async () => { await editarMovimentacao(uid, id, operacaoId, { ...dadosDaMovimentacao(m), status: 'efetivada', data: m.data > hoje ? hoje : m.data }); avisar('Confirmado. Saldo atualizado.'); } });
  };
  const excluir = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Excluir este lançamento?', texto: <p>{m.descricao}, {reais(m.valorCentavos)}.{m.status === 'efetivada' && (modo && modo !== 'guardar' ? ' O saldo e o que falta devolver voltam a ser os de antes.' : m.tipo === 'transferencia' && m.sobraDe ? ' O valor volta para a fatura de onde saiu.' : credito ? ' O crédito sai da fatura, e o total dela aumenta.' : m.cartaoId ? ' O valor sai da fatura.' : ' O saldo volta a ser o de antes.')}</p>, sim: 'Excluir', nao: 'Não excluir', perigo: true,
      acao: async () => { await excluirMovimentacao(uid, id, operacaoId); voltar(); avisar('Lançamento excluído.'); } });
  };
  return <Tela titulo={credito ? 'Crédito na fatura' : modo ? 'Cofrinho' : parcela ? 'Parcela' : NOME_TIPO[m.tipo]}>
    <div className="ttl"><IconeMov m={m} /><p>{m.descricao}</p><strong className={`num ${m.tipo === 'receita' || credito ? 'in' : devolvida ? 'riscado' : ''}`}><Valor centavos={m.valorCentavos} /></strong>{devolvida && <span className="tag">Devolvida</span>}{m.status === 'prevista' && <span className="tag warn">Prevista</span>}</div>
    <div className="card fino"><Detalhes itens={[
      [m.cartaoId && !credito ? 'Data da compra' : 'Data', dataBR(m.data)],
      parcela && ['Parcela', `${m.parcelaNumero} de ${m.parcelasTotal}`],
      modo && ['Movimento', NOME_MODO[modo]],
      m.categoriaId !== null && ['Categoria', categorias.find(c => c.id === m.categoriaId)?.nome],
      m.formaPagamento && !credito && ['Pagamento', NOME_FORMA[m.formaPagamento]],
      cartao ? ['Cartão', cartao.nome] : [m.tipo === 'transferencia' ? 'Saiu de' : 'Conta', nomeConta(m.contaId)],
      m.tipo === 'transferencia' && m.contaDestinoId !== null && ['Foi para', nomeConta(m.contaDestinoId)],
      !cartao && ['Situação', m.status === 'prevista' ? 'Prevista' : 'Efetivada'],
    ]} /></div>
    {cartao && fatura && <div className="rows solto"><button type="button" className="row" onClick={() => ir(`/fatura/${cartao.id}/${fatura.mes}`)}><Ponto icone="credit-card" /><span><b>Fatura de {mesPorExtenso(fatura.competencia)}</b><small>Vence em {dataBR(fatura.dataVencimento)}</small><TagFatura status={fatura.status} vazia={false} /></span><Icone nome="chevron-right" /></button>
      {parcela && <ItemMenu para={`/compra/${m.parcelamentoId}`} icone="layers" titulo="Ver a compra inteira" texto="Todas as parcelas" />}
      {compraId && <ItemMenu para={parcelada ? `/compra/${compraId}` : `/lancamento/${compraId}`} icone="undo-2" titulo="Ver a compra devolvida" texto="De onde veio o crédito" />}</div>}
    {temCredito && <Creditos lista={creditos.lista!} />}
    {devolvida ? <Info icone="undo-2"><p>Compra devolvida. O valor não conta mais na fatura.</p></Info>
    : temCredito && resta <= 0 ? <Info icone="check"><p>Compra devolvida por inteiro. Para desfazer, exclua o crédito.</p></Info>
    : paga && comum ? <div className="stack depois"><Botao estilo="sec2" icone="undo-2" onClick={devolver}>{temCredito ? 'Devolver mais uma parte' : 'Devolvi esta compra'}</Botao><p className="mut centro-texto">A fatura já foi paga. Para corrigir ou excluir a compra, desfaça antes o pagamento.</p></div>
    : temCredito ? <Info icone="lock"><p>Esta compra tem crédito de devolução. Para corrigir ou excluir, exclua antes o crédito.</p></Info>
    : paga ? <Info icone="lock"><p>Faz parte de uma fatura já paga. Para corrigir ou excluir, desfaça antes o pagamento da fatura.</p></Info>
    : parcela ? <div className="stack depois"><Botao estilo="sec2" icone="pencil" onClick={() => ir(`/lancamento/${id}/corrigir`)}>Corrigir o valor</Botao></div>
    : <div className="stack depois">
      {m.status === 'prevista' && <Botao icone="check" onClick={confirmar}>{JA[m.tipo]}</Botao>}
      {modo || credito ? <p className="mut centro-texto">Para corrigir, exclua e registre de novo.</p> : <Botao estilo="sec2" icone="pencil" onClick={() => editar(m)}>Editar</Botao>}
      {comum && <Botao estilo="sec2" icone="undo-2" onClick={devolver}>Devolvi esta compra</Botao>}
      <Botao estilo="red" icone="trash-2" onClick={excluir}>Excluir</Botao></div>}
  </Tela>;
}

export function Salvo() {
  const { salvo, setSalvo, comecar } = useRascunho();
  const { uid, contas, hoje } = useDados();
  const { avisar, perguntar } = useAvisos();
  if (!salvo) return <Redirecionar para="/" />;
  const { dados, original, vencimento, parcelas } = salvo;
  const mudaram = contas.filter(c => c.id in salvo.saldosAntes && c.saldoAtualCentavos !== salvo.saldosAntes[c.id]);
  const desfazer = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Desfazer?', texto: <p>{original ? 'O lançamento volta a ser como era antes.' : 'O lançamento será excluído.'}</p>, sim: 'Desfazer', perigo: true, acao: async () => {
      await (original ? editarMovimentacao(uid, salvo.id, operacaoId, dadosDaMovimentacao(original)) : parcelas ? excluirParcelamento(uid, salvo.id, operacaoId) : excluirMovimentacao(uid, salvo.id, operacaoId));
      irInicio(() => setSalvo(null)); avisar('Pronto, foi desfeito.');
    } });
  };
  return <main className="scr win"><div className="body"><div className="chk"><Icone nome="check" /></div>
    <h1 tabIndex={-1}>{NOME_TIPO[dados.tipo]} {original ? 'atualizada' : 'registrada'}</h1>
    <div className="card"><Detalhes itens={[
      [dados.descricao.trim() || NOME_TIPO[dados.tipo], <span className="num">{reais(dados.valorCentavos)}</span>],
      ['Data', diaPorExtenso(dados.data, hoje)],
      parcelas && ['Parcelas', `${parcelas.quantas} de ${reais(parcelas.valorCentavos)}`],
      vencimento !== undefined && [parcelas ? 'Primeira fatura vence em' : 'Fatura vence em', dataBR(vencimento)],
      dados.status === 'prevista' && ['Situação', 'Prevista'],
      ...mudaram.map(c => [`Saldo de ${c.nome}`, <span className="num"><Valor centavos={c.saldoAtualCentavos} /></span>] as const),
    ]} /></div>{vencimento && <p className="centro-texto depois">O saldo só muda quando você pagar a fatura.</p>}</div>
    <div className="foot"><Botao onClick={() => irInicio()}>Ir para o início</Botao><Botao estilo="gho" onClick={() => comecar(true)}>Registrar outro</Botao><Botao estilo="gho" onClick={desfazer}>Desfazer</Botao></div></main>;
}
