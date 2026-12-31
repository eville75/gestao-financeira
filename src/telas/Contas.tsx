import { useState } from 'react';
import { Botao, Carregando, Falhou, Info, Ponto, Tela, Vazio } from '../componentes/base';
import { Campo, Chave, Erro, Escolha, Grupo } from '../componentes/campos';
import { iconeConta, Valor } from '../componentes/financas';
import { lerValor, paraCampo } from '../dominio/dinheiro';
import type { Conta } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados } from '../estado/dados';
import { ir, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { ativarConta, criarConta, editarConta, excluirConta } from '../servicos/contas';
import { mensagemDeErro } from '../servicos/erros';

const NOME_TIPO_CONTA: Record<Conta['tipo'], string> = { cofrinho: 'Cofrinho', banco: 'Conta bancária', dinheiro: 'Dinheiro em espécie' };

export function Contas() {
  const { contas, pronto, falha } = useDados();
  return <Tela titulo="Contas" reserva="/ajustes" rodape={<Botao estilo="sec2" icone="plus" onClick={() => ir('/conta/nova')}>Adicionar conta</Botao>}>
    {falha ? <Falhou tipo={falha} /> : !pronto ? <Carregando /> : !contas.length ? <Vazio icone="landmark" titulo="Nenhuma conta ainda"><p className="mut espaco">Adicione o banco ou a carteira onde está o seu dinheiro.</p></Vazio> : <>
      <div className="hero"><p>Total nas contas</p><p className="big num sozinho"><Valor centavos={contas.reduce((s, c) => s + c.saldoAtualCentavos, 0)} /></p></div>
      <div className="rows solto">{contas.map(c => <button type="button" className="row" key={c.id} onClick={() => ir(`/conta/${c.id}`)}><Ponto icone={iconeConta(c)} />
        <span><b>{c.nome}</b><small>{NOME_TIPO_CONTA[c.tipo]}</small>{!c.ativa && <span className="tag">Fora de uso</span>}</span><span className="num"><Valor centavos={c.saldoAtualCentavos} /></span></button>)}</div></>}
  </Tela>;
}

export function EditarConta({ id }: { id: string }) {
  const { contas, pronto, falha } = useDados();
  if (id === 'nova') return <Formulario />;
  const conta = contas.find(c => c.id === id);
  if (!conta) return <Tela titulo="Conta" reserva="/contas">{falha ? <Falhou tipo={falha} /> : pronto ? <Vazio icone="search" titulo="Esta conta não existe mais" /> : <Carregando />}</Tela>;
  return <Formulario conta={conta} />;
}

function Formulario({ conta }: { conta?: Conta }) {
  const { uid, contas, cofrinhos } = useDados();
  const { avisar, perguntar } = useAvisos();
  const [idNovo] = useState(novoId);
  const [nome, setNome] = useState(conta?.nome ?? '');
  const [tipo, setTipo] = useState<string>(conta?.tipo ?? '');
  const [saldo, setSaldo] = useState(conta ? paraCampo(conta.saldoInicialCentavos) : '');
  const [negativo, setNegativo] = useState((conta?.saldoInicialCentavos ?? 0) < 0);
  const [erros, setErros] = useState<{ nome?: string; tipo?: string; saldo?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);

  async function salvar() {
    const limpo = nome.trim(), valor = lerValor(saldo);
    const e: typeof erros = {};
    if (!limpo) e.nome = 'Escreva um nome para a conta.';
    else if ([...contas, ...cofrinhos].some(c => c.id !== conta?.id && c.id !== idNovo && c.nome.toLowerCase() === limpo.toLowerCase())) e.nome = 'Você já tem uma conta com esse nome.';
    if (!tipo) e.tipo = 'Escolha o tipo.';
    if (valor === null) e.saldo = 'Escreva só o valor, como 1.250,00.';
    setErros(e);
    if (Object.keys(e).length) return;
    const dados = { nome: limpo, tipo: tipo as Conta['tipo'], saldoInicialCentavos: tipo === 'banco' && negativo && valor ? -valor : valor! };
    setOcupado(true);
    try {
      await (conta ? editarConta(uid, conta.id, dados) : criarConta(uid, idNovo, dados));
      voltar('/contas'); avisar(conta ? 'Conta atualizada.' : 'Conta adicionada.');
    } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  function tirar(c: Conta) {
    perguntar(c.emUso
      ? { titulo: `Parar de usar ${c.nome}?`, texto: <p>Ela some dos novos lançamentos. O histórico e o saldo continuam guardados.</p>, sim: 'Parar de usar', perigo: true, acao: async () => { await ativarConta(uid, c.id, false); avisar('Pronto, a conta saiu de uso.'); } }
      : { titulo: `Excluir ${c.nome}?`, texto: <p>Nenhum lançamento usa esta conta.</p>, sim: 'Excluir', perigo: true, acao: async () => { await excluirConta(uid, c.id); voltar('/contas'); avisar('Conta excluída.'); } });
  }

  return <Tela titulo={conta ? 'Editar conta' : 'Adicionar conta'} reserva="/contas" rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Salvar</Botao></>}>
    {conta && <div className="hero"><p>Saldo de hoje</p><p className="big num sozinho"><Valor centavos={conta.saldoAtualCentavos} /></p></div>}
    <Campo id="nome" titulo="Nome da conta" placeholder="Exemplo: conta do banco" maxLength={40} value={nome} erro={erros.nome} onChange={e => setNome(e.target.value)} />
    {conta?.emUso ? null : <Grupo titulo="Tipo" erro={erros.tipo}><Escolha nome="tipo" valor={tipo} aoMudar={setTipo} opcoes={[{ id: 'banco', nome: NOME_TIPO_CONTA.banco, icone: 'landmark' }, { id: 'dinheiro', nome: NOME_TIPO_CONTA.dinheiro, icone: 'wallet' }]} /></Grupo>}
    <Campo id="saldo" titulo={conta ? 'Saldo inicial' : 'Quanto tem nela hoje?'} dica={conta ? 'Quanto havia quando você começou a usar. Mudar aqui muda o saldo de hoje.' : 'Não conta como receita.'} inputMode="decimal" placeholder="0,00" value={saldo} erro={erros.saldo} onChange={e => setSaldo(e.target.value)} />
    {tipo === 'banco' && <Chave titulo="Está no negativo" detalhe="Ligue se a conta está devendo ao banco" ligada={negativo} aoMudar={setNegativo} />}
    {conta && !conta.ativa && <Info icone="eye-off"><p>Esta conta está fora de uso e não aparece em novos lançamentos.</p></Info>}
    {conta && <div className="depois">{conta.ativa ? <Botao estilo="red" onClick={() => tirar(conta)}>{conta.emUso ? 'Parar de usar' : 'Excluir conta'}</Botao>
      : <Botao estilo="sec2" onClick={() => ativarConta(uid, conta.id, true).then(() => avisar('Pronto, voltou a aparecer.'), e => avisar(mensagemDeErro(e)))}>Voltar a usar</Botao>}</div>}
  </Tela>;
}
