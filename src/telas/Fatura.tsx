import { useState } from 'react';
import { Botao, Carregando, Detalhes, Falhou, Icone, Info, Ponto, Tela, Vazio } from '../componentes/base';
import { TagFatura } from '../componentes/cartao';
import { Campo, Erro, Escolha, Grupo } from '../componentes/campos';
import { iconeConta, LinhaMov, useNomeConta, useTextoValor, Valor } from '../componentes/financas';
import { dataBR, dataExiste, mesPorExtenso, paraDataCivil, somarMeses } from '../dominio/datas';
import { reais } from '../dominio/dinheiro';
import { cicloDaData, cicloDoMes, idDaFatura, prazo, statusDaFatura, temSobra } from '../dominio/faturas';
import type { Cartao, Fatura as TipoFatura, Movimentacao, PagamentoFatura } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados, useEscuta, useMovimentacoes } from '../estado/dados';
import { ir, Redirecionar, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { mensagemDeErro } from '../servicos/erros';
import { estornarPagamento, observarFatura, observarPagamentos, pagarFatura } from '../servicos/faturas';
import { levarSobra, observarSobras } from '../servicos/movimentacoes';

export function Fatura({ cartaoId, mes, acao }: { cartaoId: string; mes: string; acao: string }) {
  const { uid, cartoes, pronto, falha } = useDados();
  const cartao = cartoes.find(c => c.id === cartaoId), valido = /^20\d{2}-(0[1-9]|1[0-2])$/.test(mes), id = idDaFatura(cartaoId, mes);
  const { valor, falha: falhaFatura } = useEscuta<TipoFatura | null>(`fatura|${id}`, (cb, erro) => observarFatura(uid, valido ? id : 'x', cb, erro));
  const erro = falha ?? falhaFatura;
  if (erro || !pronto || valor === undefined) return <Tela titulo="Fatura" reserva="/cartoes">{erro ? <Falhou tipo={erro} /> : <Carregando />}</Tela>;
  if (!cartao || !valido) return <Tela titulo="Fatura" reserva="/cartoes"><Vazio icone="search" titulo="Esta fatura não existe" /></Tela>;
  // Sem nenhuma compra a fatura ainda não foi gravada; as datas saem do cartão.
  const f: Dados = valor ?? { ...cicloDoMes(cartao, mes), totalCentavos: 0, pagamentoId: null };
  return acao === 'pagar' ? <Pagar cartao={cartao} f={f} /> : <Detalhe cartao={cartao} f={f} id={id} />;
}
type Dados = Pick<TipoFatura, 'mes' | 'inicioCiclo' | 'fimCiclo' | 'dataFechamento' | 'dataVencimento' | 'competencia' | 'totalCentavos' | 'pagamentoId'>;

function Detalhe({ cartao, f, id }: { cartao: Cartao; f: Dados; id: string }) {
  const { uid, hoje } = useDados();
  const { avisar, perguntar } = useAvisos();
  const nomeConta = useNomeConta();
  const compras = useMovimentacoes({ faturaId: id, comDevolvidas: true });
  // Parcela cancelada some da fatura; compra devolvida continua à vista, riscada e fora do total.
  const lista = compras.lista?.filter(m => m.situacao === 'ativa' || !m.parcelamentoId);
  const sobras = useEscuta<Movimentacao[]>(`sobras|${id}`, (cb, erro) => observarSobras(uid, cartao.id, f.mes, cb, erro)).valor;
  const aberta = cicloDaData(cartao, hoje);
  const pagamentos = useEscuta<PagamentoFatura[]>(`pagamentos|${id}`, (cb, erro) => observarPagamentos(uid, id, cb, erro));
  const status = statusDaFatura(f, hoje), pago = pagamentos.valor?.find(p => p.id === f.pagamentoId);
  const mudarMes = (n: number) => ir(`/fatura/${cartao.id}/${somarMeses(f.mes, n)}`, { como: 'aba', substituir: true });
  const desfazer = () => {
    if (!pago) return;
    const operacaoId = novoId();
    perguntar({ titulo: 'Desfazer o pagamento?', texto: <p>{reais(pago.valorCentavos)} voltam para {nomeConta(pago.contaId)} e a fatura volta a ficar para pagar.</p>, sim: 'Desfazer', nao: 'Não desfazer', perigo: true,
      acao: async () => { await estornarPagamento(uid, pago.id, operacaoId); avisar('Pagamento desfeito.'); } });
  };
  const usar = () => {
    const ids = [novoId(), novoId()] as const, valor = -f.totalCentavos;
    perguntar({ titulo: 'Usar este crédito?', texto: <p>{reais(valor)} passam para a fatura aberta, que vence em {dataBR(aberta.dataVencimento)}, e diminuem o total dela.</p>, sim: 'Usar crédito', nao: 'Agora não',
      acao: async () => { await levarSobra(uid, ...ids, cartao.id, f.mes, valor, hoje); avisar('Crédito levado para a fatura aberta.'); } });
  };
  const rodape = temSobra(f, hoje) ? <Botao icone="undo-2" onClick={usar}>Usar crédito na fatura aberta</Botao> : (status === 'fechada' || status === 'vencida') && f.totalCentavos > 0 ? <Botao onClick={() => ir(`/fatura/${cartao.id}/${f.mes}/pagar`)}>Registrar pagamento</Botao>
    : pago && <Botao estilo="sec2" icone="undo-2" onClick={desfazer}>Desfazer pagamento</Botao>;
  return <Tela titulo={cartao.nome} reserva="/cartoes" rodape={rodape}>
    <div className="mon meses"><button type="button" aria-label="Fatura anterior" onClick={() => mudarMes(-1)}><Icone nome="chevron-left" /></button><span aria-live="polite">Fatura de {mesPorExtenso(f.competencia)}</span>
      <button type="button" aria-label="Próxima fatura" onClick={() => mudarMes(1)}><Icone nome="chevron-right" /></button></div>
    <div className="ttl depois"><TagFatura status={status} vazia={!f.totalCentavos} credora={f.totalCentavos < 0} /><strong className="num" data-teste="total-fatura"><Valor centavos={f.totalCentavos} /></strong>
      <p className="mut">{status === 'paga' ? pago && `Paga em ${dataBR(pago.data)}` : f.totalCentavos < 0 ? 'Valor a seu favor, nada a pagar' : maiuscula(prazo(f.dataVencimento, hoje))}</p></div>
    <div className="card fino"><Detalhes itens={[['Fecha em', dataBR(f.dataFechamento)], ['Vence em', dataBR(f.dataVencimento)]]} /></div>
    {status === 'aberta' && <Info icone="calendar"><p>Esta fatura ainda recebe compras. Dá para pagar depois que ela fechar.</p></Info>}
    <section className="sec"><h2>Compras</h2>{compras.falha ? <Falhou tipo={compras.falha} /> : !lista ? <Carregando /> : lista.length ? <div className="rows">{lista.map(m => <LinhaMov key={m.id} m={m} comData />)}</div>
      : <p className="mut">Nenhuma compra nesta fatura.</p>}</section>
    {!!sobras?.length && <section className="sec"><h2>Crédito usado</h2><div className="rows">{sobras.map(m => <button type="button" className="row" key={m.id} onClick={() => ir(`/lancamento/${m.id}`)}><Ponto icone="undo-2" />
      <span><b>Foi para a fatura de {mesPorExtenso(m.competencia)}</b><small>{dataBR(m.data)}</small></span><span className="num"><Valor centavos={m.valorCentavos} /></span></button>)}</div></section>}
    {!!pagamentos.valor?.length && <section className="sec"><h2>Pagamentos</h2><div className="rows">{pagamentos.valor.map(p => { const desfeito = p.situacao === 'estornado'; return <div className="row" key={p.id}><Ponto icone={desfeito ? 'undo-2' : 'check'} cor={desfeito ? 'out' : 'in'} />
      <span><b>{desfeito && p.estornadoEm ? `Desfeito em ${dataBR(paraDataCivil(p.estornadoEm.toDate()))}` : `Pago em ${dataBR(p.data)}`}</b><small>{nomeConta(p.contaId)}</small></span><span className="num"><Valor centavos={p.valorCentavos} /></span></div>; })}</div></section>}
  </Tela>;
}
const maiuscula = (t: string) => t[0].toUpperCase() + t.slice(1);

function Pagar({ cartao, f }: { cartao: Cartao; f: Dados }) {
  const { uid, contas, hoje } = useDados();
  const { avisar } = useAvisos();
  const textoValor = useTextoValor();
  const bancarias = contas.filter(c => c.tipo === 'banco' && c.ativa);
  const [ids] = useState(() => ({ pagamento: novoId(), operacao: novoId() }));
  const [contaId, setContaId] = useState(bancarias.some(c => c.id === cartao.contaPagamentoId) ? cartao.contaPagamentoId : '');
  const [data, setData] = useState(hoje);
  const [erros, setErros] = useState<{ conta?: string; data?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);
  const endereco = `/fatura/${cartao.id}/${f.mes}`;
  if (!ocupado && (f.pagamentoId || f.totalCentavos <= 0 || hoje <= f.fimCiclo)) return <Redirecionar para={endereco} />;
  async function salvar() {
    const e: typeof erros = { conta: contaId ? undefined : 'Escolha a conta.',
      data: !dataExiste(data) ? 'Escolha a data.' : data > hoje ? 'A data não pode ser no futuro.' : data <= f.fimCiclo ? `A fatura só fechou depois de ${dataBR(f.fimCiclo)}.` : undefined };
    setErros(e);
    if (e.conta || e.data) return;
    setOcupado(true);
    try {
      await pagarFatura(uid, { cartaoId: cartao.id, mes: f.mes, contaId, data, valorCentavos: f.totalCentavos }, ids.pagamento, ids.operacao);
      voltar(endereco); avisar('Pagamento registrado.');
    } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  return <Tela titulo="Pagar fatura" reserva={endereco} rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Confirmar pagamento</Botao></>}>
    <div className="ttl"><p>{cartao.nome}, fatura de {mesPorExtenso(f.competencia)}</p><strong className="num">{reais(f.totalCentavos)}</strong></div>
    <Info icone="circle-help"><p>Isto só registra aqui. O pagamento de verdade é feito no seu banco.</p></Info>
    <Grupo titulo="De qual conta saiu?" erro={erros.conta}>{bancarias.length ? <Escolha nome="conta" valor={contaId} aoMudar={setContaId} opcoes={bancarias.map(c => ({ id: c.id, nome: c.nome, detalhe: textoValor(c.saldoAtualCentavos), icone: iconeConta(c) }))} />
      : <Botao estilo="sec2" icone="plus" onClick={() => ir('/conta/nova')}>Adicionar conta</Botao>}</Grupo>
    <Campo id="data" titulo="Quando pagou?" type="date" max={hoje} value={data} erro={erros.data} onChange={e => { setData(e.target.value); setErros({}); }} />
  </Tela>;
}
