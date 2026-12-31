import { useEffect, useState, type ReactNode } from 'react';
import { Botao, Icone, Info } from '../componentes/base';
import { Campo, Chave, Erro, Escolha, Grupo, Selecao, type Opcao } from '../componentes/campos';
import { MiniCartao } from '../componentes/cartao';
import { iconeCategoria, iconeConta, useTextoValor } from '../componentes/financas';
import type { NomeIcone } from '../componentes/icones';
import { dataBR, dataExiste, somarMeses } from '../dominio/datas';
import { digitar, reais } from '../dominio/dinheiro';
import { categoriasPara, contaServeParaForma, dadosDoRascunho, errosDoPasso, FORMAS, noCredito, NOME_FORMA, type Forma, type Passo, type Rascunho } from '../dominio/movimentacoes';
import { cicloDaData, cicloDoMes, statusDaFatura } from '../dominio/faturas';
import { gerarParcelas, MAXIMO_PARCELAS, valorDaParcela, type DadosParcelamento } from '../dominio/parcelas';
import type { TipoMovimentacao } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados } from '../estado/dados';
import { dataDoRascunho, useRascunho } from '../estado/rascunho';
import { ir, recuar, Redirecionar, voltar } from '../estado/rotas';
import { criarMovimentacao, editarMovimentacao } from '../servicos/movimentacoes';
import { criarParcelamento } from '../servicos/parcelamentos';
import { mensagemDeErro } from '../servicos/erros';

const ICONE_FORMA: Record<Forma, NomeIcone> = { credito: 'credit-card', pix: 'smartphone-nfc', debito: 'landmark', dinheiro: 'banknote', boleto: 'barcode' };
const PERGUNTA_VALOR: Record<TipoMovimentacao, string> = { despesa: 'Quanto você gastou?', receita: 'Quanto você recebeu?', transferencia: 'Quanto vai passar de uma conta para outra?' };
export const JA: Record<TipoMovimentacao, string> = { despesa: 'Já paguei', receita: 'Já recebi', transferencia: 'Já transferi' };
const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'apagar'];

export function Novo({ passo }: { passo: Passo }) {
  const { rascunho } = useRascunho();
  return rascunho ? <Formulario r={rascunho} passo={passo} /> : <Redirecionar para="/" />;
}

function Formulario({ r, passo }: { r: Rascunho; passo: Passo }) {
  const { uid, contas, cartoes, categorias, hoje } = useDados();
  const { base, mudar, limpar, setSalvo } = useRascunho();
  const { perguntar } = useAvisos();
  const textoValor = useTextoValor();
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState('');

  const data = dataDoRascunho(r, hoje);
  const futuro = data > hoje, credito = noCredito(r);
  const cartao = credito ? cartoes.find(c => c.id === r.cartaoId) : undefined;
  // Trocar entre à vista e parcelada muda todas as faturas: ao editar, é excluir e registrar de novo.
  const parcelada = credito && !r.original && r.parcelas > 1, andamento = parcelada && r.emAndamento;
  const aberta = cartao && cicloDaData(cartao, hoje), fechada = cartao && aberta && cicloDoMes(cartao, somarMeses(aberta.mes, -1));
  const podeFechada = Boolean(cartao && fechada && !cartao.faturasPagas.includes(fechada.mes) && statusDaFatura({ ...fechada, pagamentoId: null }, hoje) === 'fechada');
  const primeira = !cartao || !dataExiste(data) || futuro ? undefined : andamento ? (r.naFechada && podeFechada ? fechada : aberta) : cicloDaData(cartao, data);
  const compra: DadosParcelamento | null = parcelada && primeira && (!andamento || r.proximaParcela)
    ? { descricao: r.descricao, categoriaId: r.categoriaId, cartaoId: r.cartaoId, data, valorTotalCentavos: r.valorCentavos, parcelasTotal: r.parcelas, parcelaInicial: andamento ? r.proximaParcela : 1, primeiroMes: primeira.mes } : null;
  const mesPago = cartao && (compra ? gerarParcelas(compra).map(p => p.mes) : primeira ? [primeira.mes] : []).find(m => cartao.faturasPagas.includes(m));
  const pendencia = Object.values(errosDoPasso(r, data, passo, hoje))[0] ?? (passo === 3 && mesPago ? 'A fatura dessa data já foi paga.' : undefined);

  // No computador, o valor também pode ser digitado no teclado.
  useEffect(() => {
    if (passo !== 1) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (/^\d$/.test(e.key)) mudar({ valorCentavos: digitar(r.valorCentavos, e.key) });
      if (e.key === 'Enter' && r.valorCentavos && !(e.target as HTMLElement).closest('button')) ir('/novo/2');
      if (e.key === 'Backspace') mudar({ valorCentavos: digitar(r.valorCentavos, 'apagar') });
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [passo, r.valorCentavos, mudar]);

  const sairDaqui = () => {
    const fim = () => recuar(base, { como: 'volta', depois: limpar });
    if (!r.valorCentavos && !r.original) return fim();
    perguntar({ titulo: r.original ? 'Descartar as mudanças?' : 'Descartar este lançamento?', texto: <p>O que você preencheu será perdido.</p>, sim: 'Descartar', nao: 'Continuar preenchendo', perigo: true, acao: fim });
  };

  async function salvar() {
    const primeiro = ([1, 2, 3] as Passo[]).find(p => Object.keys(errosDoPasso(r, data, p, hoje)).length);
    if (primeiro) return ir(`/novo/${primeiro}`, { como: 'volta' });
    const dados = dadosDoRascunho(r, data, hoje);
    const saldosAntes = Object.fromEntries(contas.map(c => [c.id, c.saldoAtualCentavos]));
    setFalha(''); setOcupado(true);
    try {
      if (compra) await criarParcelamento(uid, r.id, r.operacaoId, compra);
      else await (r.original ? editarMovimentacao : criarMovimentacao)(uid, r.id, r.operacaoId, dados);
      setSalvo({ id: r.id, dados, original: r.original, saldosAntes, vencimento: primeira?.dataVencimento, parcelas: compra ? { quantas: compra.parcelasTotal - compra.parcelaInicial + 1, valorCentavos: valorDaParcela(r.valorCentavos, r.parcelas, compra.parcelaInicial) } : undefined });
      recuar(base + 1, { caminho: '/salvo', como: 'sobe', depois: limpar });
    } catch (e) { setFalha(mensagemDeErro(e)); setOcupado(false); }
  }

  const contasPara = (jaEstava: string): Opcao[] => contas
    .filter(c => (c.ativa || c.id === jaEstava) && (r.tipo !== 'despesa' || contaServeParaForma(c, r.formaPagamento || null)))
    .map(c => ({ id: c.id, nome: c.nome, detalhe: textoValor(c.saldoAtualCentavos), icone: iconeConta(c) }));

  function escolherForma(forma: Forma) {
    if (forma === 'credito') {
      const ativos = cartoes.filter(c => c.ativo);
      return mudar({ formaPagamento: forma, contaId: '', cartaoId: r.cartaoId || (ativos.length === 1 ? ativos[0].id : '') });
    }
    const servem = contas.filter(c => c.ativa && contaServeParaForma(c, forma));
    mudar({ formaPagamento: forma, contaId: servem.some(c => c.id === r.contaId) ? r.contaId : servem.length === 1 ? servem[0].id : '' });
  }
  function escolherCategoria(id: string) {
    const nome = categorias.find(c => c.id === id)?.nome ?? '';
    mudar({ categoriaId: id, ...(!r.descricao || r.descricao === r.descricaoAutomatica ? { descricao: nome, descricaoAutomatica: nome } : {}) });
  }

  function camposDoCartao() {
    const opcoes = cartoes.filter(c => c.ativo || c.id === r.original?.cartaoId);
    if (!opcoes.length) return <Grupo titulo="Qual cartão?"><p className="mut espaco">Você ainda não tem um cartão cadastrado.</p><Botao estilo="sec2" icone="plus" onClick={() => ir('/cartao/novo')}>Adicionar cartão</Botao></Grupo>;
    return <>
      <Grupo titulo="Qual cartão?"><Escolha nome="cartao" valor={r.cartaoId} aoMudar={id => mudar({ cartaoId: id })} opcoes={opcoes.map(c => ({ id: c.id, nome: c.nome, detalhe: `Vence dia ${c.diaVencimento}`, arte: <MiniCartao cor={c.cor} /> }))} /></Grupo>
      {!r.original && <Selecao id="parcelas" titulo="Em quantas vezes?" value={r.parcelas} onChange={e => { const n = Number(e.target.value); mudar({ parcelas: n, ...(r.proximaParcela > n ? { proximaParcela: 0 } : {}) }); }}
        opcoes={Array.from({ length: Math.min(MAXIMO_PARCELAS, r.valorCentavos) }, (_, i) => [i + 1, i ? `${i + 1}x de ${reais(valorDaParcela(r.valorCentavos, i + 1, 1))}` : 'À vista, 1 vez'])} />}
      {parcelada && <Chave titulo="Já paguei algumas parcelas" detalhe="Para compras antigas" ligada={r.emAndamento} aoMudar={v => mudar({ emAndamento: v })} />}
      {andamento && <Selecao id="proxima" titulo="Qual é a próxima a pagar?" dica="O valor digitado é o total da compra, com as parcelas já pagas." value={r.proximaParcela || ''} onChange={e => mudar({ proximaParcela: Number(e.target.value) })}
        opcoes={[['', 'Escolha'], ...Array.from({ length: r.parcelas - 1 }, (_, i) => [i + 2, `${i + 2}ª parcela`] as const)]} />}
      {andamento && podeFechada && aberta && fechada && <Grupo titulo="Em qual fatura ela está?"><Escolha nome="fatura" valor={r.naFechada ? 'fechada' : 'aberta'} aoMudar={v => mudar({ naFechada: v === 'fechada' })}
        opcoes={[{ id: 'fechada', nome: `Na que vence em ${dataBR(fechada.dataVencimento)}`, detalhe: 'Já fechou' }, { id: 'aberta', nome: `Na que vence em ${dataBR(aberta.dataVencimento)}`, detalhe: 'Ainda aberta' }]} /></Grupo>}</>;
  }
  function previa() {
    if (!cartao || !primeira || (parcelada && !compra)) return null;
    if (mesPago) return <Info icone="lock" alerta><p>{compra ? 'Uma das faturas desta compra já foi paga.' : 'A fatura dessa data já foi paga.'} Para incluir a compra, desfaça antes o pagamento.</p><button type="button" className="lnk" onClick={() => ir(`/fatura/${cartao.id}/${mesPago}`)}>Ver fatura</button></Info>;
    const parcelas = compra && gerarParcelas(compra), um = parcelas?.[0].valorCentavos ?? 0, fim = parcelas?.at(-1)!.valorCentavos ?? 0;
    const fechou = hoje > primeira.fimCiclo;
    return <Info icone="calendar-check"><p>{compra && parcelas ? <>{compra.parcelaInicial > 1 ? parcelas.length === 1 ? 'Falta 1 parcela' : `Faltam ${parcelas.length} de ${r.parcelas} parcelas` : `${r.parcelas} parcelas`} de <b className="num">{reais(um)}</b>{fim !== um && ` (a última, ${reais(fim)})`}. A {compra.parcelaInicial > 1 ? 'próxima' : 'primeira'} entra</> : 'Entra'} na fatura que vence em <b>{dataBR(primeira.dataVencimento)}</b>.{fechou && ' Ela já fechou, então o total vai aumentar.'}</p></Info>;
  }

  let titulo: string, corpo: ReactNode;
  if (passo === 1) {
    titulo = r.original ? 'Qual é o valor certo?' : 'O que você quer registrar?';
    corpo = <>
      {!r.original && <Escolha nome="tipo" rotulo="Tipo" estilo="seg" valor={r.tipo} opcoes={[{ id: 'despesa', nome: 'Despesa' }, { id: 'receita', nome: 'Receita' }, { id: 'transferencia', nome: 'Transferir' }]}
        aoMudar={t => mudar({ tipo: t as TipoMovimentacao, categoriaId: '', contaId: '', contaDestinoId: '', formaPagamento: '', ...(r.descricao === r.descricaoAutomatica ? { descricao: '', descricaoAutomatica: '' } : {}) })} />}
      <div className="amt"><p className="mut">{PERGUNTA_VALOR[r.tipo]}</p>
        <strong className={`num ${r.valorCentavos >= 1e7 ? 'comprido' : ''} ${!r.valorCentavos ? 'zero' : r.tipo === 'despesa' ? 'out' : r.tipo === 'receita' ? 'in' : ''}`} aria-live="polite" data-teste="valor">{reais(r.valorCentavos)}</strong></div>
      <div className="keys">{TECLAS.map(t => <button type="button" key={t} className={`key ${t === 'apagar' ? 'alt' : ''}`} aria-label={t === 'apagar' ? 'Apagar' : undefined}
        onClick={() => mudar({ valorCentavos: digitar(r.valorCentavos, t) })}>{t === 'apagar' ? <Icone nome="delete" /> : t}</button>)}</div></>;
  } else if (passo === 2 && r.tipo === 'transferencia') {
    titulo = 'De onde para onde?';
    const origem = contasPara(r.original?.contaId ?? ''), destino = contasPara(r.original?.contaDestinoId ?? '').filter(c => c.id !== r.contaId);
    corpo = contas.filter(c => c.ativa).length < 2 && !r.original
      ? <SemConta texto="Para transferir, você precisa de duas contas cadastradas." />
      : <><Grupo titulo="Sai de"><Escolha nome="conta" valor={r.contaId} opcoes={origem} aoMudar={id => mudar({ contaId: id, ...(id === r.contaDestinoId ? { contaDestinoId: '' } : {}) })} /></Grupo>
        {r.contaId && <Grupo titulo="Vai para"><Escolha nome="destino" valor={r.contaDestinoId} opcoes={destino} aoMudar={id => mudar({ contaDestinoId: id })} /></Grupo>}</>;
  } else if (passo === 2) {
    titulo = r.tipo === 'despesa' ? 'Com o que você gastou?' : 'De onde veio?';
    corpo = <>
      <Escolha nome="categoria" rotulo="Categoria" estilo="tiles" valor={r.categoriaId} aoMudar={escolherCategoria}
        opcoes={categoriasPara(categorias, r.tipo, r.original?.categoriaId ?? undefined).map(c => ({ id: c.id, nome: c.nome, icone: iconeCategoria(c.id) }))} />
      <Campo id="descricao" titulo="Descrição" maxLength={60} value={r.descricao} placeholder={r.tipo === 'despesa' ? 'Exemplo: feira da semana' : 'Exemplo: salário'} onChange={e => mudar({ descricao: e.target.value })} /></>;
  } else {
    titulo = r.tipo === 'despesa' ? 'Como você pagou?' : r.tipo === 'receita' ? 'Onde e quando entrou?' : 'Quando foi?';
    const opcoes = contasPara(r.original?.contaId ?? '');
    corpo = <>
      {r.tipo === 'despesa' && <Escolha nome="forma" rotulo="Forma de pagamento" estilo="tiles" valor={r.formaPagamento} aoMudar={f => escolherForma(f as Forma)}
        opcoes={FORMAS.map(f => ({ id: f, nome: NOME_FORMA[f], icone: ICONE_FORMA[f] }))} />}
      {credito && camposDoCartao()}
      {(r.tipo === 'receita' || (r.tipo === 'despesa' && r.formaPagamento && !credito)) &&
        <Grupo titulo={r.tipo === 'receita' ? 'Em qual conta entrou?' : r.formaPagamento === 'dinheiro' ? 'De onde saiu?' : 'De qual conta saiu?'}>
          {opcoes.length ? <Escolha nome="conta" valor={r.contaId} opcoes={opcoes} aoMudar={id => mudar({ contaId: id })} />
            : <SemConta texto={r.formaPagamento === 'dinheiro' ? 'Você ainda não tem uma conta de dinheiro em espécie.' : 'Você ainda não tem uma conta bancária.'} />}</Grupo>}
      {(r.tipo !== 'despesa' || r.formaPagamento) && <>
        <Grupo titulo={credito ? 'Quando foi a compra?' : 'Quando?'}><Escolha nome="quando" estilo="pills" valor={r.quando} opcoes={[{ id: 'hoje', nome: 'Hoje' }, { id: 'ontem', nome: 'Ontem' }, { id: 'outra', nome: 'Outra data' }]} aoMudar={q => mudar({ quando: q as Rascunho['quando'] })} />
          {r.quando === 'outra' && <input className="inp junto" type="date" aria-label="Data" value={r.outraData} onChange={e => mudar({ outraData: e.target.value })} />}</Grupo>
        {credito ? previa() : futuro ? <Info icone="calendar"><p>A data ainda não chegou. O lançamento fica como <b>previsto</b> e o saldo só muda quando você confirmar.</p></Info>
          : <Chave titulo={JA[r.tipo]} detalhe={r.jaAconteceu ? 'O saldo muda agora' : 'Fica como previsto, sem mudar o saldo'} ligada={r.jaAconteceu} aoMudar={v => mudar({ jaAconteceu: v })} />}</>}</>;
  }

  return <main className={`scr estreita ${passo === 1 ? 'w1' : ''}`}>
    <header className="head"><button type="button" className="rnd tap" aria-label="Voltar" disabled={ocupado} onClick={() => passo === 1 ? sairDaqui() : voltar(`/novo/${passo - 1}`)}><Icone nome="chevron-left" /></button>
      <div className="prog" role="img" aria-label={`Passo ${passo} de 3`}>{[1, 2, 3].map(i => <i key={i} className={i <= passo ? 'on' : ''} />)}</div>
      <button type="button" className="rnd tap" aria-label="Fechar" disabled={ocupado} onClick={sairDaqui}><Icone nome="x" /></button></header>
    <div className="body"><h1 tabIndex={-1} className="titulo-passo">{titulo}</h1>{corpo}</div>
    <div className="foot"><Erro texto={falha} />{pendencia && <p className="falta">{pendencia}</p>}
      {passo < 3 ? <Botao disabled={Boolean(pendencia)} onClick={() => ir(`/novo/${passo + 1}`)}>Continuar</Botao>
        : <Botao disabled={Boolean(pendencia)} ocupado={ocupado} onClick={salvar}>Salvar {reais(r.valorCentavos)}</Botao>}</div>
  </main>;
}

const SemConta = ({ texto }: { texto: string }) => <><p className="mut espaco">{texto}</p><Botao estilo="sec2" icone="plus" onClick={() => ir('/conta/nova')}>Adicionar conta</Botao></>;
