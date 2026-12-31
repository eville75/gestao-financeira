import { useState } from 'react';
import { Botao, Carregando, Falhou, Icone, Ponto, Tela, Vazio } from '../componentes/base';
import { Campo, Erro, Escolha, Grupo } from '../componentes/campos';
import { iconeCategoria } from '../componentes/financas';
import type { Categoria } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados } from '../estado/dados';
import { ir, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { ativarCategoria, excluirCategoria, salvarCategoria } from '../servicos/categorias';
import { mensagemDeErro } from '../servicos/erros';

export function Categorias() {
  const { categorias, pronto, falha } = useDados();
  return <Tela titulo="Categorias" reserva="/ajustes" rodape={<Botao estilo="sec2" icone="plus" onClick={() => ir('/categoria/nova')}>Adicionar categoria</Botao>}>
    {falha ? <Falhou tipo={falha} /> : !pronto ? <Carregando /> : (['despesa', 'receita'] as const).map(t => <section key={t}><h2 className="day">{t === 'despesa' ? 'Despesas' : 'Receitas'}</h2>
      <div className="rows">{categorias.filter(c => c.tipo === t).map(c => <button type="button" className="row" key={c.id} onClick={() => ir(`/categoria/${c.id}`)}>
        <Ponto icone={iconeCategoria(c.id)} cor={t === 'receita' ? 'in' : ''} /><span><b>{c.nome}</b></span>{c.ativa ? <Icone nome="chevron-right" /> : <span className="tag">Fora de uso</span>}</button>)}</div></section>)}
  </Tela>;
}

export function EditarCategoria({ id }: { id: string }) {
  const { categorias, pronto, falha } = useDados();
  if (id === 'nova') return <Formulario />;
  const c = categorias.find(x => x.id === id);
  if (!c) return <Tela titulo="Categoria" reserva="/categorias">{falha ? <Falhou tipo={falha} /> : pronto ? <Vazio icone="search" titulo="Esta categoria não existe mais" /> : <Carregando />}</Tela>;
  return <Formulario categoria={c} />;
}

function Formulario({ categoria }: { categoria?: Categoria }) {
  const { uid } = useDados();
  const { avisar, perguntar } = useAvisos();
  const [idNovo] = useState(novoId);
  const [nome, setNome] = useState(categoria?.nome ?? '');
  const [tipo, setTipo] = useState<string>(categoria?.tipo ?? '');
  const [erros, setErros] = useState<{ nome?: string; tipo?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);

  async function salvar() {
    const e: typeof erros = {};
    if (!nome.trim()) e.nome = 'Escreva um nome para a categoria.';
    if (!tipo) e.tipo = 'Escolha uma opção.';
    setErros(e);
    if (Object.keys(e).length) return;
    setOcupado(true);
    try { await salvarCategoria(uid, categoria?.id ?? idNovo, nome.trim(), tipo as Categoria['tipo']); voltar('/categorias'); avisar('Categoria salva.'); }
    catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  const tirar = (c: Categoria) => perguntar(c.emUso
    ? { titulo: `Parar de usar ${c.nome}?`, texto: <p>Já existem lançamentos com ela. Ela some dos novos e o histórico continua guardado.</p>, sim: 'Parar de usar', perigo: true, acao: async () => { await ativarCategoria(uid, c.id, false); avisar('Pronto, a categoria saiu de uso.'); } }
    : { titulo: `Excluir ${c.nome}?`, texto: <p>Nenhum lançamento usa esta categoria.</p>, sim: 'Excluir', perigo: true, acao: async () => { await excluirCategoria(uid, c); voltar('/categorias'); avisar('Categoria excluída.'); } });

  return <Tela titulo={categoria ? 'Editar categoria' : 'Adicionar categoria'} reserva="/categorias" rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Salvar</Botao></>}>
    <Campo id="nome" titulo="Nome da categoria" placeholder="Exemplo: viagem" maxLength={40} value={nome} erro={erros.nome} onChange={e => setNome(e.target.value)} />
    {!categoria && <Grupo titulo="Usar para" erro={erros.tipo}><Escolha nome="tipo" valor={tipo} aoMudar={setTipo} opcoes={[{ id: 'despesa', nome: 'Despesas', icone: 'arrow-up-right' }, { id: 'receita', nome: 'Receitas', icone: 'arrow-down-left' }]} /></Grupo>}
    {categoria && <div className="depois">{categoria.ativa ? <Botao estilo="red" onClick={() => tirar(categoria)}>{categoria.emUso ? 'Parar de usar' : 'Excluir categoria'}</Botao>
      : <Botao estilo="sec2" onClick={() => ativarCategoria(uid, categoria.id, true).then(() => avisar('Pronto, voltou a aparecer.'), e => avisar(mensagemDeErro(e)))}>Voltar a usar</Botao>}</div>}
  </Tela>;
}
