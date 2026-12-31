import { useState } from 'react';
import { Botao, Carregando, Falhou, Icone, Info, ItemMenu, Tela, TelaDeAba, Vazio } from '../componentes/base';
import { Campo, Erro, Escolha, Grupo, Selecao } from '../componentes/campos';
import { ArteCartao, MiniCartao, TagFatura } from '../componentes/cartao';
import { iconeConta, Valor } from '../componentes/financas';
import { BANCOS, COR_PADRAO, CORES, corDoTexto } from '../dominio/cartoes';
import { cicloDaData, faltaPagar, prazo, statusDaFatura, trocarDias } from '../dominio/faturas';
import type { Cartao, Fatura } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados, useFaturasSemPagamento } from '../estado/dados';
import { ir, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { ativarCartao, criarCartao, editarCartao, excluirCartao } from '../servicos/cartoes';
import { mensagemDeErro } from '../servicos/erros';
import { AvisoDeSobra } from './Devolucao';

/** Aba Cartões: em cada um, a fatura que falta pagar ou, se não houver, a que está aberta. */
export function Cartoes() {
  const { cartoes, pronto, falha } = useDados();
  const faturas = useFaturasSemPagamento();
  const emUso = cartoes.filter(c => c.ativo), erro = falha ?? faturas.falha;
  return <TelaDeAba titulo="Cartões">
    {erro ? <Falhou tipo={erro} /> : !pronto || !faturas.valor ? <Carregando /> : !cartoes.length
      ? <Vazio icone="credit-card" titulo="Nenhum cartão ainda"><p className="mut espaco">Adicione o seu cartão de crédito para acompanhar a fatura e as compras parceladas.</p><Botao icone="plus" onClick={() => ir('/cartao/novo')}>Adicionar cartão</Botao></Vazio>
      : <><AvisoDeSobra /><div className="ccs">{emUso.map(c => <CartaoComFatura key={c.id} c={c} faturas={faturas.valor!} />)}</div>
        {!emUso.length && <p className="mut espaco">Nenhum cartão em uso.</p>}
        <div className="rows"><ItemMenu para="/parcelas" icone="layers" titulo="Compras parceladas" texto="O que ainda falta pagar" />
          <ItemMenu para="/meus-cartoes" icone="settings-2" titulo="Meus cartões" texto="Mudar datas, cor e conta" /></div>
        <div className="depois"><Botao estilo="sec2" icone="plus" onClick={() => ir('/cartao/novo')}>Adicionar cartão</Botao></div></>}
  </TelaDeAba>;
}

function CartaoComFatura({ c, faturas }: { c: Cartao; faturas: Fatura[] }) {
  const { hoje } = useDados();
  const doCartao = faturas.filter(f => f.cartaoId === c.id), aberto = cicloDaData(c, hoje);
  const pagar = doCartao.find(f => faltaPagar(f, hoje));
  const f = pagar ?? doCartao.find(x => x.mes === aberto.mes) ?? { ...aberto, totalCentavos: 0, pagamentoId: null };
  const abrir = () => ir(`/fatura/${c.id}/${f.mes}`);
  return <div>
    <button type="button" className="tap bt" aria-label={`Ver fatura do ${c.nome}`} onClick={abrir}><ArteCartao c={c} /></button>
    <div className="ccinfo"><span className="mut">{pagar ? 'Fatura para pagar' : 'Fatura aberta'}</span><TagFatura status={statusDaFatura(f, hoje)} vazia={!f.totalCentavos} credora={f.totalCentavos < 0} />
      <strong className="num"><Valor centavos={f.totalCentavos} /></strong><span className="sm mut">{prazo(f.dataVencimento, hoje)}</span>
      <Botao estilo={pagar ? '' : 'sec2'} onClick={abrir}>{pagar ? 'Ver e pagar fatura' : 'Ver fatura'}</Botao></div></div>;
}

export function MeusCartoes() {
  const { cartoes, pronto, falha } = useDados();
  return <Tela titulo="Meus cartões" reserva="/cartoes" rodape={<Botao estilo="sec2" icone="plus" onClick={() => ir('/cartao/novo')}>Adicionar cartão</Botao>}>
    {falha ? <Falhou tipo={falha} /> : !pronto ? <Carregando /> : !cartoes.length ? <Vazio icone="credit-card" titulo="Nenhum cartão ainda" />
      : <div className="rows">{cartoes.map(c => <button type="button" className="row" key={c.id} onClick={() => ir(`/cartao/${c.id}`)}><MiniCartao cor={c.cor} />
        <span><b>{c.nome}</b><small>Fecha dia {c.diaFechamento}, vence dia {c.diaVencimento}</small>{!c.ativo && <span className="tag">Fora de uso</span>}</span><Icone nome="chevron-right" /></button>)}</div>}
  </Tela>;
}

export function EditarCartao({ id }: { id: string }) {
  const { cartoes, pronto, falha } = useDados();
  const c = cartoes.find(x => x.id === id);
  if (!pronto || (id !== 'novo' && !c)) return <Tela titulo="Cartão" reserva="/cartoes">{falha ? <Falhou tipo={falha} /> : pronto ? <Vazio icone="search" titulo="Este cartão não existe mais" /> : <Carregando />}</Tela>;
  return <Formulario cartao={c} />;
}

const DIAS = [['', 'Escolha'], ...Array.from({ length: 31 }, (_, i) => [i + 1, `Dia ${i + 1}`] as const)] as (readonly [string | number, string])[];
const OUTRO = 'Outro';
type Erros = Partial<Record<'banco' | 'nome' | 'fecha' | 'vence' | 'regra' | 'conta' | 'geral', string>>;

function Formulario({ cartao }: { cartao?: Cartao }) {
  const { uid, contas, cartoes, hoje } = useDados();
  const { avisar, perguntar } = useAvisos();
  const bancarias = contas.filter(c => c.tipo === 'banco' && (c.ativa || c.id === cartao?.contaPagamentoId));
  const [idNovo] = useState(novoId);
  const listado = !cartao || cartao.instituicao in BANCOS;
  const [banco, setBanco] = useState(cartao ? listado ? cartao.instituicao : OUTRO : '');
  const [outro, setOutro] = useState(listado ? '' : cartao!.instituicao);
  const [nome, setNome] = useState(cartao?.nome ?? '');
  const [cor, setCor] = useState(cartao?.cor.toLowerCase() ?? '');
  const [corEscolhida, setCorEscolhida] = useState(Boolean(cartao));
  const [fecha, setFecha] = useState<number | ''>(cartao?.diaFechamento ?? '');
  const [vence, setVence] = useState<number | ''>(cartao?.diaVencimento ?? '');
  const [regra, setRegra] = useState<string>(cartao?.compraNoDiaDoFechamento ?? '');
  const [contaId, setContaId] = useState(cartao?.contaPagamentoId ?? (bancarias.length === 1 ? bancarias[0].id : ''));
  const [erros, setErros] = useState<Erros>({});
  const [ocupado, setOcupado] = useState(false);
  const instituicao = banco === OUTRO ? outro.trim() : banco;

  function escolherBanco(b: string) {
    if (b in BANCOS) {
      if (!corEscolhida) setCor(BANCOS[b][0]);
      if (!nome || nome === banco) setNome(b);
    }
    setBanco(b);
  }
  async function salvar() {
    const limpo = nome.trim(), e: Erros = {};
    if (!instituicao) e.banco = banco === OUTRO ? 'Escreva o nome do banco ou da loja.' : 'Escolha o banco.';
    if (!limpo) e.nome = 'Escreva um nome para o cartão.';
    else if (cartoes.some(c => c.id !== cartao?.id && c.id !== idNovo && c.nome.toLowerCase() === limpo.toLowerCase())) e.nome = 'Você já tem um cartão com esse nome.';
    if (!fecha) e.fecha = 'Escolha o dia.';
    if (!vence) e.vence = 'Escolha o dia.'; else if (vence === fecha) e.vence = 'Precisa ser diferente do dia do fechamento.';
    if (!regra) e.regra = 'Escolha uma opção.';
    if (!contaId) e.conta = 'Escolha a conta.';
    setErros(e);
    if (Object.keys(e).length) return requestAnimationFrame(() => document.querySelector('.err:not(:empty)')?.closest('.fld')?.scrollIntoView({ block: 'center' }));
    const dados = { nome: limpo, instituicao, cor: cor || COR_PADRAO, diaFechamento: Number(fecha), diaVencimento: Number(vence), compraNoDiaDoFechamento: regra as Cartao['compraNoDiaDoFechamento'], contaPagamentoId: contaId };
    const gravar = async () => {
      await (cartao ? editarCartao(uid, cartao.id, cartao, dados, hoje) : criarCartao(uid, idNovo, dados));
      voltar('/cartoes'); avisar(cartao ? 'Cartão atualizado.' : 'Cartão adicionado.');
    };
    if (cartao?.emUso && trocarDias(cartao, dados, hoje)) return perguntar({ titulo: 'Mudar as datas do cartão?', texto: <p>As novas datas valem a partir da próxima fatura. A fatura aberta hoje e as antigas ficam como estão.</p>, sim: 'Mudar datas', acao: gravar });
    setOcupado(true);
    try { await gravar(); } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  function tirar(c: Cartao) {
    perguntar(c.emUso
      ? { titulo: `Parar de usar ${c.nome}?`, texto: <p>Ele some das novas compras. As faturas e o histórico continuam guardados, e as faturas em aberto ainda precisam ser pagas.</p>, sim: 'Parar de usar', perigo: true, acao: async () => { await ativarCartao(uid, c.id, false); avisar('Pronto, o cartão saiu de uso.'); } }
      : { titulo: `Excluir ${c.nome}?`, texto: <p>Nenhuma compra usa este cartão.</p>, sim: 'Excluir', perigo: true, acao: async () => { await excluirCartao(uid, c.id); voltar('/cartoes'); avisar('Cartão excluído.'); } });
  }

  if (!bancarias.length) return <Tela titulo="Adicionar cartão" reserva="/cartoes"><Vazio icone="landmark" titulo="Primeiro, uma conta bancária"><p className="mut espaco">O cartão precisa de uma conta de banco para pagar a fatura.</p><Botao icone="plus" onClick={() => ir('/conta/nova')}>Adicionar conta</Botao></Vazio></Tela>;
  return <Tela titulo={cartao ? 'Editar cartão' : 'Adicionar cartão'} reserva="/cartoes" rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Salvar</Botao></>}>
    <div className="previa"><ArteCartao c={{ nome, instituicao, cor, diaFechamento: fecha, diaVencimento: vence }} /></div>
    {cartao && !cartao.ativo && <Info icone="eye-off"><p>Este cartão está fora de uso e não aparece em novas compras.</p></Info>}
    <Selecao id="banco" titulo="Qual é o banco?" dica="A cor do cartão muda sozinha." value={banco} erro={erros.banco} onChange={e => escolherBanco(e.target.value)} opcoes={[['', 'Escolha o banco'], ...Object.keys(BANCOS).map(b => [b, b] as const), [OUTRO, 'Outro banco ou loja']]}
      depois={banco === OUTRO && <input className="inp junto" aria-label="Nome do banco ou loja" placeholder="Nome do banco ou loja" maxLength={40} autoComplete="off" value={outro} onChange={e => setOutro(e.target.value)} />} />
    <Campo id="nome" titulo="Nome do cartão" dica="Como você quer chamar este cartão." maxLength={40} value={nome} erro={erros.nome} onChange={e => setNome(e.target.value)} />
    <Grupo titulo="Cor do cartão" dica="Escolha a mais parecida com o seu."><EscolhaDeCor cor={cor} aoMudar={c => { setCor(c); setCorEscolhida(true); }} /></Grupo>
    <Selecao id="fecha" titulo="Dia em que a fatura fecha" value={fecha} erro={erros.fecha} opcoes={DIAS} onChange={e => setFecha(Number(e.target.value) || '')} />
    <Selecao id="vence" titulo="Dia em que a fatura vence" value={vence} erro={erros.vence} opcoes={DIAS} onChange={e => setVence(Number(e.target.value) || '')} />
    {cartao?.emUso && <Info icone="calendar"><p>Mudar as datas vale só para as próximas faturas. A aberta e as antigas ficam como estão.</p></Info>}
    <Grupo titulo="Compra no dia do fechamento entra em qual fatura?" dica="Na dúvida, pergunte ao banco." erro={erros.regra}><Escolha nome="regra" valor={regra} aoMudar={setRegra} opcoes={[{ id: 'fatura_atual', nome: 'Na que está fechando' }, { id: 'proxima_fatura', nome: 'Na próxima' }]} /></Grupo>
    <Grupo titulo="Qual conta paga a fatura?" erro={erros.conta}><Escolha nome="conta" valor={contaId} aoMudar={setContaId} opcoes={bancarias.map(c => ({ id: c.id, nome: c.nome, icone: iconeConta(c) }))} /></Grupo>
    {cartao && <div className="depois">{cartao.ativo ? <Botao estilo="red" onClick={() => tirar(cartao)}>{cartao.emUso ? 'Parar de usar' : 'Excluir cartão'}</Botao>
      : <Botao estilo="sec2" onClick={() => ativarCartao(uid, cartao.id, true).then(() => avisar('Pronto, voltou a aparecer.'), e => avisar(mensagemDeErro(e)))}>Voltar a usar</Botao>}</div>}
  </Tela>;
}

function EscolhaDeCor({ cor, aoMudar }: { cor: string; aoMudar(c: string): void }) {
  const propria = Boolean(cor) && !CORES.some(([c]) => c === cor);
  return <><div className="cores" role="radiogroup" aria-label="Cor do cartão">{CORES.map(([c, nome]) => <label className="pk" key={c}>
    <input type="radio" name="cor" value={c} aria-label={nome} checked={c === cor} onChange={() => aoMudar(c)} /><span style={{ '--c': c, '--t': corDoTexto(c) } as React.CSSProperties}><Icone nome="check" /></span></label>)}</div>
    <label className="outra"><input type="color" value={cor || COR_PADRAO} onChange={e => aoMudar(e.target.value)} />{propria ? 'Cor do seu cartão. Toque para mudar' : 'Escolher outra cor'}</label></>;
}
