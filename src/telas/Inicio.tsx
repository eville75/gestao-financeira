import { Botao, Carregando, Falhou, Icone, Info, Ponto } from '../componentes/base';
import { LinhaGeral, Valor } from '../componentes/financas';
import { LinhaInstalar } from '../componentes/Instalar';
import { mesCurto, mesDe, saudacao } from '../dominio/datas';
import { faltaPagar, prazo, statusDaFatura } from '../dominio/faturas';
import { resumir } from '../dominio/movimentacoes';
import { useDados, useFaturasSemPagamento, useLinhas, useMovimentacoes } from '../estado/dados';
import { useRascunho } from '../estado/rascunho';
import { ir } from '../estado/rotas';
import { LinhaCofrinho } from './Cofrinho';
import { AvisoDeSobra } from './Devolucao';
import { useDentro } from '../estado/sessao';
import { consultasDoInicio, RECENTES } from '../servicos/adiantar';

export function Inicio() {
  const { perfil } = useDentro();
  const { contas, cofrinhos, cartoes, pronto, falha, hoje, oculto, alternarOculto } = useDados();
  const { comecar } = useRascunho();
  const mes = mesDe(hoje);
  const [consultaMes] = consultasDoInicio(hoje);
  const doMes = useMovimentacoes(consultaMes);
  const recentes = useLinhas({ limite: RECENTES, ateData: hoje });
  // Se esta leitura falhar, a tela segue sem o aviso; a aba Cartões mostra o erro.
  const pagar = useFaturasSemPagamento().valor?.filter(f => faltaPagar(f, hoje)) ?? [];
  const nome = perfil.nome.split(' ')[0];

  if (falha) return <main className="scr tabs"><div className="body"><h1 tabIndex={-1} className="titulo-aba">Início</h1><Falhou tipo={falha} /></div></main>;
  if (!pronto) return <main className="scr tabs"><div className="body"><Carregando /></div></main>;

  const falhaMovs = doMes.falha ?? recentes.falha;
  const total = contas.reduce((s, c) => s + c.saldoAtualCentavos, 0);
  const emUso = contas.filter(c => c.ativa).length;
  const { entrou, saiu, resultado } = resumir(doMes.lista ?? []);
  const parte = entrou ? Math.round(saiu / entrou * 100) : 0;

  return <main className="scr tabs"><div className="body">
    <div className="hi"><span className="ava" aria-hidden="true">{nome[0]?.toUpperCase()}</span>
      <div><h1 tabIndex={-1}>{saudacao()}, {nome}!</h1><p className="sm mut quebra">{perfil.email}</p></div>
      <button type="button" className="rnd tap" aria-label={oculto ? 'Mostrar valores' : 'Esconder valores'} onClick={alternarOculto}><Icone nome={oculto ? 'eye-off' : 'eye'} /></button></div>

    <div className="colunas"><div>
    <p className="info aviso-banco"><Icone nome="shield-check" /><span><b>Nenhum dado bancário é acessado.</b> Aqui só entra o que você informa, para registro e para saber onde está gastando mais.</span></p>
    {contas.length === 0
      ? <section className="hero"><h2>Comece pela sua conta</h2><p className="espaco">Diga onde está o seu dinheiro hoje: no banco, na carteira ou nos dois.</p><Botao icone="plus" onClick={() => ir('/conta/nova')}>Adicionar minha conta</Botao></section>
      : <section className="hero"><p>Você tem hoje</p><p className="big num" data-teste="saldo"><Valor centavos={total} /></p>
        <Botao icone="plus" onClick={() => comecar()}>Adicionar novo lançamento</Botao>
        <button type="button" className="go" onClick={() => ir('/contas')}>{emUso === 1 ? 'Ver minha conta' : `Ver minhas ${emUso} contas`}<Icone nome="chevron-right" /></button></section>}

    {pagar.slice(0, 1).map(f => <button type="button" className={`due tap ${statusDaFatura(f, hoje) === 'vencida' ? 'late' : ''}`} key={f.id} onClick={() => ir(`/fatura/${f.cartaoId}/${f.mes}`)}><Icone nome="bell" />
      <span><b>Fatura do {cartoes.find(c => c.id === f.cartaoId)?.nome}</b><Valor centavos={f.totalCentavos} />, {prazo(f.dataVencimento, hoje)}</span><Icone nome="chevron-right" /></button>)}

    <AvisoDeSobra />

    {contas.length + cofrinhos.length > 0 && <div className="rows solto">{cofrinhos.some(c => c.ativa) ? cofrinhos.filter(c => c.ativa).map(c => <LinhaCofrinho key={c.id} c={c} />)
      : <button type="button" className="row" onClick={() => ir('/cofrinho/novo')}><Ponto icone="piggy-bank" /><span><b>Criar um cofrinho</b><small>Guarde dinheiro fora do seu saldo</small></span><Icone nome="chevron-right" /></button>}</div>}

    <LinhaInstalar envolver={l => <div className="rows solto">{l}</div>} />

    {!falhaMovs && <section className="sec"><h2>Seu mês <span className="mut mes">{mesCurto(mes)}</span></h2>
      <div className="duo">
        <button type="button" className="tap" onClick={() => ir('/historico', { como: 'aba' })}><Ponto icone="arrow-down-left" cor="in" /><p>Entrou</p><strong className="num in" data-teste="entrou"><Valor centavos={entrou} /></strong></button>
        <button type="button" className="tap" onClick={() => ir('/historico', { como: 'aba' })}><Ponto icone="arrow-up-right" cor="out" /><p>Saiu</p><strong className="num out" data-teste="saiu"><Valor centavos={saiu} /></strong></button></div>
      {entrou > 0 && <div className="card junto"><p><b>{resultado >= 0 ? 'Sobraram ' : 'Faltaram '}<Valor centavos={Math.abs(resultado)} /></b></p>
        <div className={`meter ${resultado < 0 ? 'bad' : ''}`} role="img" aria-label={`Saiu ${parte}% do que entrou`}><i style={{ width: `${Math.max(0, Math.min(100, parte))}%` }} /></div>
        <p className="sm mut">{resultado >= 0 ? `De cada R$ 100 que entraram, R$ ${parte} já saíram.` : 'Saiu mais do que entrou neste mês.'}</p></div>}</section>}
    </div>

    <section className="sec"><div className="sechead"><h2>Últimos lançamentos</h2>{!!recentes.lista?.length && <button type="button" className="lnk" onClick={() => ir('/historico', { como: 'aba' })}>Ver tudo</button>}</div>
      {falhaMovs ? <Falhou tipo={falhaMovs} /> : !recentes.lista ? <Carregando /> : recentes.lista.length ? <div className="rows">{recentes.lista.map(l => <LinhaGeral key={'parcelamento' in l ? l.parcelamento.id : l.id} l={l} />)}</div>
        : <Info icone="list"><p>O que você registrar aparece aqui.</p></Info>}</section>
    </div>
  </div></main>;
}
