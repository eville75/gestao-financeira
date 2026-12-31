import { useState } from 'react';
import { Botao, Carregando, Detalhes, Falhou, Info, Ponto, Tela, Vazio } from '../componentes/base';
import { Campo, Erro, Escolha } from '../componentes/campos';
import { TagFatura } from '../componentes/cartao';
import { iconeCategoria, useNomeCartao, Valor } from '../componentes/financas';
import { dataBR } from '../dominio/datas';
import { lerValor, paraCampo, reais } from '../dominio/dinheiro';
import { cicloDoMes, statusDaFatura } from '../dominio/faturas';
import { categoriasPara } from '../dominio/movimentacoes';
import { progresso } from '../dominio/parcelas';
import type { Cartao, Movimentacao, Parcelamento } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados, useEscuta } from '../estado/dados';
import { ir, Redirecionar, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { mensagemDeErro } from '../servicos/erros';
import { cancelarParcelamento, corrigirParcela, devolverParcelamento, editarParcelamento, excluirParcelamento, observarParcelamento, observarParcelamentos, observarParcelas, observarTodasAsParcelas } from '../servicos/parcelamentos';
import { Creditos, Devolver, useCreditos } from './Devolucao';

/** Situação da fatura em que a parcela está. As datas saem do cartão, sem ler cada fatura. */
export const faturaDaParcela = (cartao: Cartao, m: Pick<Movimentacao, 'faturaMes'>, hoje: string) => {
  const f = { ...cicloDoMes(cartao, m.faturaMes!), pagamentoId: cartao.faturasPagas.includes(m.faturaMes!) ? 'paga' : null };
  return { ...f, status: statusDaFatura(f, hoje) };
};
const Barra = ({ pagas, total }: { pagas: number; total: number }) => <div className="meter neutro" role="img" aria-label={`${pagas} de ${total} pagas`}><i style={{ width: `${pagas / total * 100}%` }} /></div>;

export function Parcelas() {
  const { uid, cartoes, pronto, falha } = useDados();
  const nomeCartao = useNomeCartao();
  const compras = useEscuta<Parcelamento[]>('compras|', (cb, erro) => observarParcelamentos(uid, undefined, cb, erro));
  const parcelas = useEscuta<Movimentacao[]>('parcelas', (cb, erro) => observarTodasAsParcelas(uid, cb, erro));
  const erro = falha ?? compras.falha ?? parcelas.falha;
  if (erro || !pronto || !compras.valor || !parcelas.valor) return <Tela titulo="Compras parceladas" reserva="/cartoes">{erro ? <Falhou tipo={erro} /> : <Carregando />}</Tela>;
  const linhas = compras.valor.map(p => ({ p, ...progresso(p, parcelas.valor!.filter(m => m.parcelamentoId === p.id), cartoes.find(c => c.id === p.cartaoId)) }))
    .sort((a, b) => Number(!a.faltam) - Number(!b.faltam)); // o que já acabou vai para o fim
  return <Tela titulo="Compras parceladas" reserva="/cartoes">
    {!linhas.length ? <Vazio icone="layers" titulo="Nenhuma compra parcelada"><p className="mut">Quando você parcelar uma compra no cartão, ela aparece aqui.</p></Vazio> : <>
      <div className="hero"><p>Ainda falta pagar</p><p className="big num sozinho" data-teste="falta-pagar"><Valor centavos={linhas.reduce((s, l) => s + l.valorQueFalta, 0)} /></p></div>
      {linhas.map(({ p, pagas, faltam, valorQueFalta }) => <button type="button" className="card tap compra" key={p.id} onClick={() => ir(`/compra/${p.id}`)}>
        <div className="sechead"><b>{p.descricao}</b>{faltam > 0 ? <b className="num"><Valor centavos={valorQueFalta} /></b> : <span className={`tag ${p.situacao === 'cancelado' ? '' : 'ok'}`}>{p.situacao === 'cancelado' ? 'Cancelada' : 'Quitada'}</span>}</div>
        <Barra pagas={pagas} total={p.parcelasTotal} /><p className="sm mut">{nomeCartao(p.cartaoId)}, {pagas} de {p.parcelasTotal} pagas{p.situacao === 'cancelado' && faltam > 0 && ', o resto foi cancelado'}</p></button>)}</>}
  </Tela>;
}

/** Quanto da compra já foi pago: o total menos as parcelas não pagas e as canceladas. Inclui as pagas antes de registrar aqui. */
const valorPago = (p: Parcelamento, parcelas: Movimentacao[], cartao: Cartao) =>
  p.valorTotalCentavos - parcelas.reduce((s, m) => s + (m.situacao === 'ativa' && cartao.faturasPagas.includes(m.faturaMes!) ? 0 : m.valorCentavos), 0);

export function Compra({ id, acao }: { id: string; acao: string }) {
  const { uid, cartoes, pronto, falha } = useDados();
  const compra = useEscuta<Parcelamento | null>(`compra|${id}`, (cb, erro) => observarParcelamento(uid, id, cb, erro));
  const parcelas = useEscuta<Movimentacao[]>(`parcelas|${id}`, (cb, erro) => observarParcelas(uid, id, cb, erro));
  const erro = falha ?? compra.falha ?? parcelas.falha, cartao = cartoes.find(c => c.id === compra.valor?.cartaoId);
  const creditos = useCreditos(id);
  if (erro || !pronto || compra.valor === undefined || !parcelas.valor) return <Tela titulo="Compra parcelada" reserva="/parcelas">{erro ? <Falhou tipo={erro} /> : <Carregando />}</Tela>;
  if (!compra.valor || compra.valor.situacao === 'excluido' || !cartao) return <Tela titulo="Compra parcelada" reserva="/parcelas"><Vazio icone="search" titulo="Esta compra não existe mais" /></Tela>;
  if (acao === 'editar') return compra.valor.situacao === 'ativo' ? <Editar p={compra.valor} temPaga={parcelas.valor.some(m => cartao.faturasPagas.includes(m.faturaMes!))} /> : <Redirecionar para={`/compra/${id}`} />;
  const pago = valorPago(compra.valor, parcelas.valor, cartao) - creditos.total;
  if (acao === 'devolver') {
    const { faltam, valorQueFalta } = progresso(compra.valor, parcelas.valor, cartao);
    return creditos.lista ? <Devolver compra={{ id, parcelada: true, descricao: compra.valor.descricao, categoriaId: compra.valor.categoriaId }} cartao={cartao} pago={pago} faltam={{ quantas: faltam, valor: valorQueFalta }} reserva={`/compra/${id}`} /> : <Tela titulo="Devolver compra" reserva={`/compra/${id}`}><Carregando /></Tela>;
  }
  return <Detalhe p={compra.valor} parcelas={parcelas.valor} cartao={cartao} creditos={creditos.lista ?? []} pago={pago} />;
}

function Detalhe({ p, parcelas, cartao, creditos, pago }: { p: Parcelamento; parcelas: Movimentacao[]; cartao: Cartao; creditos: Movimentacao[]; /** Já pago e ainda não devolvido. */ pago: number }) {
  const { uid, categorias, hoje } = useDados();
  const { avisar, perguntar } = useAvisos();
  const linhas = parcelas.map(m => ({ m, f: faturaDaParcela(cartao, m, hoje) }));
  const ativas = linhas.filter(l => l.m.situacao === 'ativa'), abertas = ativas.filter(l => l.f.status === 'aberta' || l.f.status === 'futura');
  const temPaga = ativas.some(l => l.f.status === 'paga'), { pagas, valorQueFalta, faltam } = progresso(p, parcelas, cartao);
  const cancelar = () => {
    const operacaoId = novoId(), n = abertas.length, valor = reais(abertas.reduce((s, l) => s + l.m.valorCentavos, 0));
    perguntar({ titulo: 'Cancelar o que falta?', texto: <p>{n === 1 ? `1 parcela será cancelada, de ${valor}.` : `${n} parcelas serão canceladas, no total de ${valor}.`} As já pagas e as de faturas fechadas continuam. Não dá para desfazer.</p>, sim: 'Cancelar parcelas', nao: 'Não cancelar', perigo: true,
      acao: async () => { await cancelarParcelamento(uid, p.id, operacaoId, hoje); avisar('Parcelas canceladas.'); } });
  };
  const devolver = () => {
    if (pago > 0) return ir(`/compra/${p.id}/devolver`);
    const operacaoId = novoId();
    perguntar({ titulo: 'Devolveu esta compra?', texto: <p>Nenhuma parcela {faltam === ativas.length && !creditos.length ? 'foi paga' : 'paga falta devolver'}, então {faltam === 1 ? 'a que falta é cancelada' : `as ${faltam} que faltam são canceladas`} e {reais(valorQueFalta)} saem das faturas. Não dá para desfazer.</p>, sim: 'Cancelar a compra', nao: 'Voltar', perigo: true,
      acao: async () => { await devolverParcelamento(uid, p.id, operacaoId); avisar('Compra cancelada. As parcelas saíram das faturas.'); } });
  };
  const excluir = () => {
    const operacaoId = novoId();
    perguntar({ titulo: 'Excluir esta compra?', texto: <p>{p.descricao}, {reais(p.valorTotalCentavos)}. Todas as parcelas saem das faturas.</p>, sim: 'Excluir', nao: 'Não excluir', perigo: true,
      acao: async () => { await excluirParcelamento(uid, p.id, operacaoId); voltar('/parcelas'); avisar('Compra excluída.'); } });
  };
  return <Tela titulo="Compra parcelada" reserva="/parcelas">
    <div className="ttl"><Ponto icone={iconeCategoria(p.categoriaId)} /><p>{p.descricao}</p><strong className="num"><Valor centavos={p.valorTotalCentavos} /></strong>{p.situacao === 'cancelado' && <span className="tag">Cancelada</span>}</div>
    <div className="card fino"><Detalhes itens={[['Data da compra', dataBR(p.dataCompra)], ['Categoria', categorias.find(c => c.id === p.categoriaId)?.nome], ['Cartão', cartao.nome], ['Parcelas', `${p.parcelasTotal} vezes`], ['Já pagas', `${pagas} de ${p.parcelasTotal}`], faltam > 0 && ['Falta pagar', <span className="num"><Valor centavos={valorQueFalta} /></span>]]} /></div>
    {p.parcelaInicial > 1 && <Info icone="check"><p>{p.parcelaInicial === 2 ? 'A primeira parcela foi paga' : `As ${p.parcelaInicial - 1} primeiras parcelas foram pagas`} antes de você registrar aqui.</p></Info>}
    <section className="sec"><h2>Parcelas</h2><div className="rows">{linhas.map(({ m, f }) => <button type="button" className="row" key={m.id} disabled={m.situacao !== 'ativa'} onClick={() => ir(`/lancamento/${m.id}`)}><span className="dot"><b>{m.parcelaNumero}</b></span>
      <span><b>Parcela {m.parcelaNumero} de {m.parcelasTotal}</b><small>Vence em {dataBR(f.dataVencimento)}</small>{m.situacao === 'ativa' ? <TagFatura status={f.status} vazia={false} /> : <span className="tag late">Cancelada</span>}</span><span className="num"><Valor centavos={m.valorCentavos} /></span></button>)}</div></section>
    {creditos.length > 0 && <Creditos lista={creditos} />}
    {temPaga && p.situacao === 'ativo' && <Info icone="lock"><p>Há parcela em fatura paga. Para excluir a compra inteira, desfaça antes o pagamento da fatura.</p></Info>}
    <div className="stack depois">{p.situacao === 'ativo' && <Botao estilo="sec2" icone="pencil" onClick={() => ir(`/compra/${p.id}/editar`)}>Mudar nome ou categoria</Botao>}
      {(pago > 0 || faltam > 0) && <Botao estilo="sec2" icone="undo-2" onClick={devolver}>{creditos.length ? 'Devolver mais uma parte' : 'Devolvi esta compra'}</Botao>}
      {p.situacao === 'ativo' && abertas.length > 0 && <Botao estilo="red" onClick={cancelar}>Cancelar parcelas que faltam</Botao>}
      {p.situacao === 'ativo' && !temPaga && !creditos.length && <Botao estilo="red" icone="trash-2" onClick={excluir}>Excluir compra</Botao>}</div>
  </Tela>;
}

function Editar({ p, temPaga }: { p: Parcelamento; temPaga: boolean }) {
  const { uid, categorias } = useDados();
  const { avisar } = useAvisos();
  const [operacaoId] = useState(novoId);
  const [descricao, setDescricao] = useState(p.descricao);
  const [categoriaId, setCategoriaId] = useState(p.categoriaId);
  const [erros, setErros] = useState<{ descricao?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);
  async function salvar() {
    if (!descricao.trim()) return setErros({ descricao: 'Escreva uma descrição curta.' });
    setErros({}); setOcupado(true);
    try { await editarParcelamento(uid, p.id, operacaoId, { descricao, categoriaId }); voltar(`/compra/${p.id}`); avisar('Compra atualizada.'); } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  return <Tela titulo="Editar compra" reserva={`/compra/${p.id}`} rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Salvar</Botao></>}>
    <Escolha nome="categoria" rotulo="Categoria" estilo="tiles" valor={categoriaId} aoMudar={setCategoriaId} opcoes={categoriasPara(categorias, 'despesa', p.categoriaId).map(c => ({ id: c.id, nome: c.nome, icone: iconeCategoria(c.id) }))} />
    <Campo id="descricao" titulo="Descrição" maxLength={60} value={descricao} erro={erros.descricao} onChange={e => setDescricao(e.target.value)} />
    <Info icone="circle-help"><p>{temPaga ? 'Parcelas de faturas já pagas continuam com o nome e a categoria de antes. ' : ''}Para mudar o cartão, a data ou o número de parcelas, exclua e registre de novo. Para corrigir um valor, toque na parcela.</p></Info>
  </Tela>;
}

/** Aberta a partir da parcela, com a movimentação já carregada. */
export function CorrigirParcela({ m }: { m: Movimentacao }) {
  const { uid } = useDados();
  const compra = useEscuta<Parcelamento | null>(`compra|${m.parcelamentoId}`, (cb, erro) => observarParcelamento(uid, m.parcelamentoId!, cb, erro)).valor;
  const { avisar, perguntar } = useAvisos();
  const [valor, setValor] = useState(paraCampo(m.valorCentavos));
  const [erro, setErro] = useState('');
  function salvar() {
    const centavos = lerValor(valor);
    if (!centavos) return setErro(centavos === null ? 'Escreva só o valor, como 1.250,00.' : 'Digite um valor.');
    if (centavos === m.valorCentavos) return voltar(`/lancamento/${m.id}`);
    const operacaoId = novoId();
    perguntar({ titulo: 'Corrigir a parcela?', texto: <p>A parcela {m.parcelaNumero} passa de {reais(m.valorCentavos)} para {reais(centavos)}. O total da fatura muda junto{compra && <>, e o da compra passa a ser {reais(compra.valorTotalCentavos + centavos - m.valorCentavos)}</>}.</p>, sim: 'Corrigir',
      acao: async () => { await corrigirParcela(uid, m.id, operacaoId, centavos); voltar(`/lancamento/${m.id}`); avisar('Parcela corrigida.'); } });
  }
  return <Tela titulo="Corrigir parcela" reserva={`/lancamento/${m.id}`} rodape={<Botao onClick={salvar}>Salvar</Botao>}>
    <p className="mut">{m.descricao}, parcela {m.parcelaNumero} de {m.parcelasTotal}. As outras parcelas não mudam.</p>
    <Campo id="valor" titulo="Valor certo desta parcela" inputMode="decimal" value={valor} erro={erro} onChange={e => { setValor(e.target.value); setErro(''); }} /></Tela>;
}
