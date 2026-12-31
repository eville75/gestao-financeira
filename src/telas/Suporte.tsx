import { useEffect, useState } from 'react';
import { Botao, Carregando, Falhou, Icone, Info, Ponto, Tela, Vazio } from '../componentes/base';
import { Campo, Erro } from '../componentes/campos';
import { iconeConta, IconeMov } from '../componentes/financas';
import { dataBR, diaPorExtenso, paraDataCivil } from '../dominio/datas';
import { reais } from '../dominio/dinheiro';
import type { CodigoSuporte, Conta, Movimentacao } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDentro } from '../estado/sessao';
import { mensagemDeErro, tipoDeFalha, type Falha } from '../servicos/erros';
import { abrirComCodigo, codigoVale, encerrarSuporte, gerarCodigo, lerParaAtendimento, MINUTOS, observarCodigos, type Atendimento } from '../servicos/suporte';

function useAgora() {
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  return agora;
}
const falta = (ate: number, agora: number) => { const s = Math.min(MINUTOS * 60, Math.max(0, Math.ceil((ate - agora) / 1000))); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const separado = (c: string) => c.length > 4 ? `${c.slice(0, 4)} ${c.slice(4)}` : c;
const quando = (ms: number) => `${diaPorExtenso(paraDataCivil(new Date(ms)))}, ${new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

const PASSOS = [
  ['Algo não funciona?', 'Gere um código e passe ao desenvolvedor por mensagem ou telefone.'],
  [`Ele vê seus dados por até ${MINUTOS} minutos`, 'Só para olhar, sem mudar nada.'],
  ['Você manda', 'Encerre quando quiser. O código serve uma única vez.'],
];

/** Lado da pessoa: gera, acompanha e encerra. */
export function Ajuda() {
  const { usuario: { uid } } = useDentro();
  const { avisar } = useAvisos();
  const agora = useAgora();
  const [codigos, setCodigos] = useState<CodigoSuporte[]>();
  const [falha, setFalha] = useState<Falha | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => observarCodigos(uid, setCodigos, e => setFalha(tipoDeFalha(e))), [uid]);

  const atual = codigos?.find(c => codigoVale(c, agora));
  const fazer = async (acao: () => Promise<unknown>, aviso?: string) => {
    setErro(''); setOcupado(true);
    try { await acao(); if (aviso) avisar(aviso); } catch (e) { setErro(mensagemDeErro(e)); }
    setOcupado(false);
  };
  const historico = (c: CodigoSuporte) => c.usadoEm
    ? ['Desenvolvedor acessou com seu código', `${quando(c.usadoEm.toMillis())}${c.encerradoEm ? c.encerradoPor === uid ? '. Encerrado por você' : '. Encerrado pelo desenvolvedor' : '. Encerrado pelo tempo'}`]
    : [c.encerradoEm ? 'Código cancelado por você' : 'Código venceu sem uso', quando((c.encerradoEm ?? c.expiraEm).toMillis())];
  const anteriores = codigos?.filter(c => c !== atual).slice(0, 8) ?? [];

  if (falha || !codigos) return <Tela titulo="Ajuda técnica" reserva="/ajustes">{falha ? <Falhou tipo={falha} /> : <Carregando />}</Tela>;
  return <Tela titulo="Ajuda técnica" reserva="/ajustes" rodape={<><Erro texto={erro} />{atual
    ? <Botao estilo="red" ocupado={ocupado} onClick={() => fazer(() => encerrarSuporte(atual.id, uid, uid), atual.usadoEm ? 'Acesso encerrado.' : 'Código cancelado.')}>{atual.usadoEm ? 'Encerrar acesso agora' : 'Cancelar código'}</Botao>
    : <Botao icone="key-round" ocupado={ocupado} onClick={() => fazer(() => gerarCodigo(uid))}>Gerar código</Botao>}</>}>
    {atual ? <><div className="card centro-texto"><p className="mut">{atual.usadoEm ? 'O desenvolvedor pode ver seus dados agora' : 'Passe este código ao desenvolvedor'}</p>
      {atual.usadoEm ? <span className="dot grande"><Icone nome="eye" /></span> : <p className="code num" data-teste="codigo">{separado(atual.id)}</p>}
      <p>Termina em <b className="num">{falta(atual.expiraEm.toMillis(), agora)}</b></p></div>
      <Info icone="eye"><p>Ele só pode olhar. Não consegue criar, mudar nem apagar nada.</p></Info></>
      : <><ul className="steps">{PASSOS.map(([t, x], i) => <li key={t}><span className="nst">{i + 1}</span><span><b>{t}</b><span className="mut">{x}</span></span></li>)}</ul>
        <Info icone="lock" alerta><p>Nunca passe o código para quem você não conhece.</p></Info></>}
    {anteriores.length > 0 && <section className="sec"><h2>Acessos anteriores</h2><div className="rows">{anteriores.map(c => { const [t, x] = historico(c); return <div className="row" key={c.id}><Ponto icone="key-round" /><span><b>{t}</b><small>{x}</small></span></div>; })}</div></section>}
  </Tela>;
}

/** Lado do administrador: digita o código e só olha, até o prazo acabar. */
export function Atender() {
  const { usuario: { uid }, admin } = useDentro();
  const [atendimento, setAtendimento] = useState<Atendimento | null>(null);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  if (!admin) return <Tela titulo="Atender com código"><Vazio icone="lock" titulo="Só para o administrador" /></Tela>;
  if (atendimento) return <Atendendo a={atendimento} adminUid={uid} fim={() => { setAtendimento(null); setCodigo(''); }} />;

  async function abrir() {
    if (codigo.length !== 8) return setErro('Digite os 8 números.');
    setErro(''); setOcupado(true);
    try { setAtendimento(await abrirComCodigo(codigo, uid)); } catch (e) { setErro(mensagemDeErro(e)); }
    setOcupado(false);
  }
  return <Tela titulo="Atender com código" reserva="/ajustes" rodape={<Botao ocupado={ocupado} onClick={abrir}>Ver dados da pessoa</Botao>}>
    <p className="mut">Peça à pessoa para gerar o código em Ajustes, Ajuda técnica.</p>
    <Campo id="codigo" titulo="Código de 8 números" className="code num digitado" inputMode="numeric" maxLength={9} placeholder="0000 0000" value={separado(codigo)} erro={erro} onChange={e => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 8))} />
  </Tela>;
}

function Atendendo({ a, adminUid, fim }: { a: Atendimento; adminUid: string; fim(): void }) {
  const agora = useAgora();
  const { avisar } = useAvisos();
  const [dados, setDados] = useState<{ contas: Conta[]; movimentacoes: Movimentacao[] }>();
  const [erro, setErro] = useState('');
  const vencido = agora >= a.expiraEm;
  const carregar = () => { setErro(''); lerParaAtendimento(a.donaUid).then(setDados, () => { setDados(undefined); setErro('O acesso terminou ou a internet caiu. Se precisar, peça outro código.'); }); };
  useEffect(carregar, [a]);
  const encerrar = () => encerrarSuporte(a.codigo, a.donaUid, adminUid).then(() => { fim(); avisar('Acesso encerrado.'); }, () => fim());

  if (vencido) return <Tela titulo="Acesso encerrado" reserva="/ajustes" rodape={<Botao onClick={fim}>Digitar outro código</Botao>}><Vazio icone="lock" titulo="Este acesso terminou" /></Tela>;
  return <Tela titulo="Dados da pessoa" reserva="/ajustes" rodape={<><Botao estilo="sec2" onClick={carregar}>Atualizar</Botao><Botao estilo="red" onClick={encerrar}>Encerrar acesso</Botao></>}>
    <div className="only"><Icone nome="eye" /><span className="cresce">Somente leitura</span><span className="num">{falta(a.expiraEm, agora)}</span></div>
    <Erro texto={erro} />
    {!dados ? !erro && <Carregando /> : <>
      <h2 className="day">Contas</h2><div className="rows">{dados.contas.map(c => <div className="row" key={c.id}><Ponto icone={iconeConta(c)} /><span><b>{c.nome}</b><small>Saldo inicial {reais(c.saldoInicialCentavos)}{!!c.aDevolverCentavos && `. Falta devolver ${reais(c.aDevolverCentavos)}`}</small></span><span className="num">{reais(c.saldoAtualCentavos)}</span></div>)}</div>
      <h2 className="day">Últimos lançamentos</h2>{dados.movimentacoes.length ? <div className="rows">{dados.movimentacoes.map(m => <div className="row" key={m.id}><IconeMov m={m} /><span><b>{m.descricao}</b><small>{dataBR(m.data)}{m.status === 'prevista' && ', prevista'}</small></span><span className="num">{reais(m.valorCentavos)}</span></div>)}</div> : <p className="mut">Nenhum lançamento.</p>}</>}
  </Tela>;
}
