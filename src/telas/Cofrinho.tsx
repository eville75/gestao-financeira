import { useState } from 'react';
import { Botao, Carregando, Falhou, Info, Ponto, Tela, Vazio } from '../componentes/base';
import { Campo, Erro, Escolha, Grupo } from '../componentes/campos';
import { iconeConta, LinhaMov, useTextoValor, Valor } from '../componentes/financas';
import { erroDoValor, NOME_MODO, resumoDevolucao } from '../dominio/cofrinho';
import { dataExiste } from '../dominio/datas';
import { lerValor, paraCampo } from '../dominio/dinheiro';
import type { Conta, ModoCofrinho } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados, useMovimentacoes } from '../estado/dados';
import { ir, Redirecionar, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { ativarConta, criarConta, editarConta, excluirConta } from '../servicos/contas';
import { mensagemDeErro } from '../servicos/erros';
import { criarMovimentacao } from '../servicos/movimentacoes';

const falta = (c: Conta) => c.aDevolverCentavos ?? 0;

export const LinhaCofrinho = ({ c }: { c: Conta }) => <button type="button" className="row" onClick={() => ir(`/cofrinho/${c.id}`)}><Ponto icone="piggy-bank" />
  <span><b>{c.nome}</b>{!c.ativa ? <span className="tag">Encerrado</span> : falta(c) > 0 ? <span className="tag warn">Falta devolver <Valor centavos={falta(c)} /></span> : <small>Guardado, fora do saldo</small>}</span>
  <span className="num"><Valor centavos={c.saldoAtualCentavos} /></span></button>;

export function Cofrinhos() {
  const { cofrinhos, pronto, falha } = useDados();
  const devolver = cofrinhos.filter(c => c.ativa).reduce((s, c) => s + falta(c), 0);
  return <Tela titulo="Cofrinho" reserva="/ajustes" rodape={pronto && <Botao estilo="sec2" icone="plus" onClick={() => ir('/cofrinho/novo')}>Criar cofrinho</Botao>}>
    {falha ? <Falhou tipo={falha} /> : !pronto ? <Carregando /> : !cofrinhos.length ? <Vazio icone="piggy-bank" titulo="Nenhum cofrinho ainda"><p className="mut espaco">Separe um dinheiro que não é para gastar. Se precisar tirar, o aplicativo lembra quanto falta devolver.</p></Vazio> : <>
      <div className="hero"><p>Total guardado</p><p className="big num sozinho"><Valor centavos={cofrinhos.reduce((s, c) => s + c.saldoAtualCentavos, 0)} /></p>{devolver > 0 && <p><b>Falta devolver <Valor centavos={devolver} /></b></p>}</div>
      <div className="rows solto">{cofrinhos.map(c => <LinhaCofrinho key={c.id} c={c} />)}</div></>}
  </Tela>;
}

export function Cofrinho({ id, acao }: { id: string; acao: string }) {
  const { cofrinhos, pronto, falha } = useDados();
  if (id === 'novo') return <Formulario />;
  const c = cofrinhos.find(x => x.id === id);
  if (!c) return <Tela titulo="Cofrinho" reserva="/cofrinhos">{falha ? <Falhou tipo={falha} /> : pronto ? <Vazio icone="search" titulo="Este cofrinho não existe mais" /> : <Carregando />}</Tela>;
  if (acao === 'editar') return <Formulario cofrinho={c} />;
  if (acao === 'guardar' || acao === 'tirar' || acao === 'devolver') return c.ativa ? <Mover c={c} modo={acao} /> : <Redirecionar para={`/cofrinho/${id}`} />;
  return acao ? <Redirecionar para={`/cofrinho/${id}`} /> : <Detalhe c={c} />;
}

function Detalhe({ c }: { c: Conta }) {
  const { uid } = useDados();
  const { avisar } = useAvisos();
  const saidas = useMovimentacoes({ saiuDe: c.id }), entradas = useMovimentacoes({ foiPara: c.id });
  const falha = saidas.falha ?? entradas.falha;
  const movs = saidas.lista && entradas.lista && [...saidas.lista, ...entradas.lista].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.toMillis() - a.criadoEm.toMillis());
  const { tirado, devolvido } = resumoDevolucao(movs ?? []);
  const abrir = (modo: ModoCofrinho) => ir(`/cofrinho/${c.id}/${modo}`);
  return <Tela titulo={c.nome} reserva="/cofrinhos">
    <div className="hero"><p>Guardado</p><p className="big num" data-teste="guardado"><Valor centavos={c.saldoAtualCentavos} /></p>
      {c.ativa && <div className="stack"><Botao icone="plus" onClick={() => abrir('guardar')}>Guardar dinheiro</Botao>
        <Botao estilo="sec2" icone="arrow-up-right" disabled={!c.saldoAtualCentavos} onClick={() => abrir('tirar')}>Tirar dinheiro</Botao></div>}</div>
    {falta(c) > 0 ? <div className="card solto devolver"><p className="mut">Falta devolver</p><p className="quanto num" data-teste="devolver"><Valor centavos={falta(c)} /></p>
      {movs && <><div className="meter" role="img" aria-label={`Devolvido ${Math.round(devolvido / tirado * 100)}% do que foi tirado`}><i style={{ width: `${devolvido / tirado * 100}%` }} /></div>
        <p className="sm mut">Você já tirou <Valor centavos={tirado} /> e devolveu <Valor centavos={devolvido} />.</p></>}
      {c.ativa && <div className="junto"><Botao onClick={() => abrir('devolver')}>Devolver ao cofrinho</Botao></div>}</div>
      : tirado > 0 && <Info icone="check"><p>Tudo devolvido. Você já tirou <Valor centavos={tirado} /> e pôs de volta.</p></Info>}
    {!c.ativa && <Info icone="eye-off"><p>Este cofrinho está encerrado.</p></Info>}
    <section className="sec"><h2>Movimentos</h2>{falha ? <Falhou tipo={falha} /> : !movs ? <Carregando /> : movs.length ? <div className="rows">{movs.map(m => <LinhaMov key={m.id} m={m} />)}</div>
      : <Info icone="list"><p>O que você guardar ou tirar aparece aqui.</p></Info>}</section>
    <div className="depois">{c.ativa ? <Botao estilo="sec2" icone="pencil" onClick={() => ir(`/cofrinho/${c.id}/editar`)}>Editar cofrinho</Botao>
      : <Botao estilo="sec2" onClick={() => ativarConta(uid, c.id, true).then(() => avisar('Pronto, o cofrinho voltou.'), e => avisar(mensagemDeErro(e)))}>Voltar a usar</Botao>}</div>
  </Tela>;
}

const TEXTOS: Record<ModoCofrinho, { titulo: string; valor: string; conta: string; feito: string }> = {
  guardar: { titulo: 'Guardar dinheiro', valor: 'Quanto vai guardar?', conta: 'Sai de qual conta?', feito: 'Dinheiro guardado.' },
  tirar: { titulo: 'Tirar dinheiro', valor: 'Quanto vai tirar?', conta: 'Vai para qual conta?', feito: 'Pronto. Este valor ficou para devolver.' },
  devolver: { titulo: 'Devolver ao cofrinho', valor: 'Quanto vai devolver?', conta: 'Sai de qual conta?', feito: 'Dinheiro devolvido.' },
};

function Mover({ c, modo }: { c: Conta; modo: ModoCofrinho }) {
  const { uid, contas, hoje } = useDados();
  const { avisar } = useAvisos();
  const textoValor = useTextoValor();
  const ativas = contas.filter(x => x.ativa), t = TEXTOS[modo];
  const [ids] = useState(() => ({ mov: novoId(), operacao: novoId() }));
  const [valor, setValor] = useState(modo === 'devolver' ? paraCampo(falta(c)) : '');
  const [contaId, setContaId] = useState(ativas.length === 1 ? ativas[0].id : '');
  const [motivo, setMotivo] = useState('');
  const [data, setData] = useState(hoje);
  const [erros, setErros] = useState<{ valor?: string; conta?: string; data?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);

  async function salvar() {
    const centavos = lerValor(valor);
    const e: typeof erros = { valor: erroDoValor(modo, centavos, c), conta: contaId ? undefined : 'Escolha a conta.',
      data: !dataExiste(data) ? 'Escolha a data.' : data > hoje ? 'A data não pode ser no futuro.' : undefined };
    setErros(e);
    if (e.valor || e.conta || e.data) return;
    setOcupado(true);
    try {
      await criarMovimentacao(uid, ids.mov, ids.operacao, { tipo: 'transferencia', cofrinho: modo, descricao: motivo.trim() || NOME_MODO[modo], valorCentavos: centavos!, data, status: 'efetivada', categoriaId: null, formaPagamento: null,
        contaId: modo === 'tirar' ? c.id : contaId, contaDestinoId: modo === 'tirar' ? contaId : c.id });
      voltar(`/cofrinho/${c.id}`); avisar(t.feito);
    } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  return <Tela titulo={t.titulo} reserva={`/cofrinho/${c.id}`} rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} disabled={!ativas.length} onClick={salvar}>{t.titulo}</Botao></>}>
    {modo === 'tirar' ? <Info icone="piggy-bank"><p>Há <b><Valor centavos={c.saldoAtualCentavos} /></b> guardados. O que você tirar fica anotado para devolver depois. Não conta como receita.</p></Info>
      : modo === 'guardar' ? falta(c) > 0 && <Info icone="circle-help"><p>Você ainda tem <Valor centavos={falta(c)} /> para devolver. Guardar aqui não diminui esse valor.</p><button type="button" className="lnk" onClick={() => ir(`/cofrinho/${c.id}/devolver`, { substituir: true })}>Quero devolver</button></Info>
      : falta(c) === 0 && <Info icone="check"><p>Não há nada para devolver.</p></Info>}
    <Campo id="valor" titulo={t.valor} inputMode="decimal" placeholder="0,00" value={valor} erro={erros.valor} onChange={e => { setValor(e.target.value); setErros({}); }} />
    <Grupo titulo={t.conta} erro={erros.conta}>{ativas.length ? <Escolha nome="conta" valor={contaId} aoMudar={setContaId} opcoes={ativas.map(x => ({ id: x.id, nome: x.nome, detalhe: textoValor(x.saldoAtualCentavos), icone: iconeConta(x) }))} />
      : <><p className="mut espaco">Você precisa de uma conta cadastrada.</p><Botao estilo="sec2" icone="plus" onClick={() => ir('/conta/nova')}>Adicionar conta</Botao></>}</Grupo>
    {modo === 'tirar' && <Campo id="motivo" titulo="Para quê?" dica="Se quiser, anote o motivo." maxLength={60} placeholder="Exemplo: conserto do carro" value={motivo} onChange={e => setMotivo(e.target.value)} />}
    <Campo id="data" titulo="Quando?" type="date" max={hoje} value={data} erro={erros.data} onChange={e => setData(e.target.value)} />
  </Tela>;
}

function Formulario({ cofrinho: c }: { cofrinho?: Conta }) {
  const { uid, contas, cofrinhos } = useDados();
  const { avisar, perguntar } = useAvisos();
  const textoValor = useTextoValor(); // a pergunta abre fora do provedor de dados, então recebe o texto pronto
  const [idNovo] = useState(novoId);
  const [nome, setNome] = useState(c?.nome ?? '');
  const [saldo, setSaldo] = useState(c ? paraCampo(c.saldoInicialCentavos) : '');
  const [erros, setErros] = useState<{ nome?: string; saldo?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);

  async function salvar() {
    const limpo = nome.trim(), valor = lerValor(saldo);
    const repetido = [...contas, ...cofrinhos].some(x => x.id !== c?.id && x.id !== idNovo && x.nome.toLowerCase() === limpo.toLowerCase());
    const e: typeof erros = { nome: !limpo ? 'Escreva um nome para o cofrinho.' : repetido ? 'Você já tem uma conta ou cofrinho com esse nome.' : undefined, saldo: valor === null ? 'Escreva só o valor, como 1.250,00.' : undefined };
    setErros(e);
    if (e.nome || e.saldo) return;
    setOcupado(true);
    const dados = { nome: limpo, tipo: 'cofrinho' as const, saldoInicialCentavos: valor! };
    try {
      await (c ? editarConta(uid, c.id, dados) : criarConta(uid, idNovo, dados));
      if (c) voltar(`/cofrinho/${c.id}`); else ir(`/cofrinho/${idNovo}`, { substituir: true });
      avisar(c ? 'Cofrinho atualizado.' : 'Cofrinho criado.');
    } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  function encerrar(c: Conta) {
    if (!c.emUso) return perguntar({ titulo: `Excluir ${c.nome}?`, texto: <p>Ele ainda não tem nenhum movimento.</p>, sim: 'Excluir', perigo: true, acao: async () => { await excluirConta(uid, c.id); voltar('/cofrinhos'); avisar('Cofrinho excluído.'); } });
    if (c.saldoAtualCentavos > 0) return setErros({ geral: 'Antes de encerrar, tire o dinheiro que ainda está guardado.' });
    perguntar({ titulo: `Encerrar ${c.nome}?`, texto: <p>{falta(c) > 0 && <>Ainda faltam {textoValor(falta(c))} para devolver, e o aplicativo vai parar de lembrar. </>}O histórico continua guardado.</p>, sim: 'Encerrar', perigo: true,
      acao: async () => { await ativarConta(uid, c.id, false); voltar(`/cofrinho/${c.id}`); avisar('Cofrinho encerrado.'); } });
  }
  return <Tela titulo={c ? 'Editar cofrinho' : 'Criar cofrinho'} reserva="/cofrinhos" rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Salvar</Botao></>}>
    {!c && <Info icone="piggy-bank"><p>O dinheiro do cofrinho fica separado: não entra no seu saldo nem conta como receita. Se você tirar, o aplicativo lembra quanto falta devolver.</p></Info>}
    <Campo id="nome" titulo="Nome do cofrinho" placeholder="Exemplo: reserva, viagem" maxLength={40} value={nome} erro={erros.nome} onChange={e => setNome(e.target.value)} />
    <Campo id="saldo" titulo={c ? 'Quanto havia no começo' : 'Já tem dinheiro guardado?'} dica={c ? 'Mudar aqui muda o valor guardado.' : 'Escreva quanto. Este valor não sai de nenhuma conta.'} inputMode="decimal" placeholder="0,00" value={saldo} erro={erros.saldo} onChange={e => setSaldo(e.target.value)} />
    {c && <div className="depois"><Botao estilo="red" onClick={() => encerrar(c)}>{c.emUso ? 'Encerrar cofrinho' : 'Excluir cofrinho'}</Botao></div>}
  </Tela>;
}
