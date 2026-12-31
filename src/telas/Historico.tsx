import { useState } from 'react';
import { Botao, Carregando, Falhou, Icone, TelaDeAba, Vazio } from '../componentes/base';
import { Escolha } from '../componentes/campos';
import { LinhaGeral } from '../componentes/financas';
import { diaPorExtenso, mesCurto, mesDe, somarMeses } from '../dominio/datas';
import { filtrar, type Filtro } from '../dominio/movimentacoes';
import type { Linha } from '../dominio/parcelas';
import { useDados, useLinhas } from '../estado/dados';

const POR_PAGINA = 100;
/** Guardado fora da tela para continuar igual ao voltar de um lançamento. */
let lembrado: Filtro | null = null;
export const esquecerFiltro = () => { lembrado = null; };

export function Historico() {
  const { hoje, categorias } = useDados();
  const mesAtual = mesDe(hoje);
  const [f, setF] = useState<Filtro>(() => lembrado ?? { busca: '', mes: mesAtual, tipo: '', categoriaId: '' });
  const [paginas, setPaginas] = useState(1);
  const mudar = (m: Partial<Filtro>) => { const novo = { ...f, ...m }; lembrado = novo; setF(novo); };

  const filtrando = Boolean(f.busca.trim() || f.tipo || f.categoriaId);
  // Em "Todos os meses" a lista vem aos poucos; ao procurar, vem inteira, para não esconder resultados.
  const limite = f.mes || filtrando ? undefined : POR_PAGINA * paginas;
  const { lista, falha } = useLinhas({ mes: f.mes || undefined, limite });
  const achados = filtrar<Linha>(lista ?? [], f);
  const dias = achados.reduce<[string, Linha[]][]>((d, m) => {
    if (d.at(-1)?.[0] === m.data) d.at(-1)![1].push(m); else d.push([m.data, [m]]);
    return d;
  }, []);

  return <TelaDeAba titulo="Histórico">
    <div className="srch"><Icone nome="search" /><input className="inp" type="search" value={f.busca} placeholder="Procurar lançamento" aria-label="Procurar lançamento" onChange={e => mudar({ busca: e.target.value })} /></div>
    <div className="duo filtros">
      <select className="inp" aria-label="Mês" value={f.mes} onChange={e => mudar({ mes: e.target.value })}>
        <option value="">Todos os meses</option>{Array.from({ length: 43 }, (_, i) => somarMeses(mesAtual, 6 - i)).map(m => <option key={m} value={m}>{mesCurto(m)}</option>)}</select>
      <select className="inp" aria-label="Categoria" value={f.categoriaId} onChange={e => mudar({ categoriaId: e.target.value })}>
        <option value="">Categorias</option>{categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
    <Escolha nome="tipo" rotulo="Tipo" estilo="pills four" valor={f.tipo} aoMudar={t => mudar({ tipo: t as Filtro['tipo'] })}
      opcoes={[{ id: '', nome: 'Tudo' }, { id: 'receita', nome: 'Entrou' }, { id: 'despesa', nome: 'Saiu' }, { id: 'transferencia', nome: 'Transferi' }]} />
    {falha ? <Falhou tipo={falha} /> : !lista ? <Carregando /> : !achados.length
      ? <Vazio icone="search" titulo="Nada por aqui"><p className="mut espaco">{filtrando || f.mes ? 'Tente outro mês ou limpe os filtros.' : 'Você ainda não registrou nada.'}</p>
        {(filtrando || f.mes) && <Botao estilo="sec2" onClick={() => mudar({ busca: '', mes: '', tipo: '', categoriaId: '' })}>Ver todos os meses</Botao>}</Vazio>
      : dias.map(([dia, linhas]) => <section key={dia}><h2 className="day">{diaPorExtenso(dia, hoje)}</h2><div className="rows">{linhas.map(l => <LinhaGeral key={'parcelamento' in l ? l.parcelamento.id : l.id} l={l} />)}</div></section>)}
    {limite && lista?.length === limite && <div className="depois"><Botao estilo="sec2" onClick={() => setPaginas(p => p + 1)}>Mostrar mais</Botao></div>}
  </TelaDeAba>;
}
