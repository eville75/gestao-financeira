import { useState } from 'react';
import { Botao, Icone, Info, Tela } from '../componentes/base';
import { Campo, Erro } from '../componentes/campos';
import { useNomeCartao, Valor } from '../componentes/financas';
import { dataBR, mesPorExtenso } from '../dominio/datas';
import { lerValor, paraCampo, reais } from '../dominio/dinheiro';
import { cicloDaData, temSobra } from '../dominio/faturas';
import type { Cartao, Movimentacao } from '../dominio/tipos';
import { useAvisos } from '../estado/avisos';
import { useDados, useEscuta, useFaturasSemPagamento } from '../estado/dados';
import { ir, Redirecionar, voltar } from '../estado/rotas';
import { novoId } from '../servicos/caminhos';
import { mensagemDeErro } from '../servicos/erros';
import { creditarDevolucao, observarCreditos } from '../servicos/movimentacoes';
import { devolverParcelamento } from '../servicos/parcelamentos';

/** Créditos já lançados para uma compra, e a soma deles. `lista` é `undefined` enquanto carrega. */
export function useCreditos(compraId: string) {
  const { uid } = useDados();
  const { valor: lista } = useEscuta<Movimentacao[]>(`creditos|${compraId}`, (cb, erro) => observarCreditos(uid, compraId, cb, erro));
  return { lista, total: lista?.reduce((s, m) => s + m.valorCentavos, 0) ?? 0 };
}
export const Creditos = ({ lista }: { lista: Movimentacao[] }) => <section className="sec"><h2>Devolução</h2><div className="rows">{lista.map(m => <button type="button" className="row" key={m.id} onClick={() => ir(`/lancamento/${m.id}`)}><span className="dot in"><Icone nome="undo-2" /></span>
  <span><b>Crédito na fatura</b><small>{dataBR(m.data)}, fatura de {mesPorExtenso(m.competencia)}</small></span><span className="num in">+ <Valor centavos={m.valorCentavos} /></span></button>)}</div></section>;

interface Compra { id: string; parcelada: boolean; descricao: string; categoriaId: string }
/** Devolução de compra com parte já paga: o que foi pago vira crédito na fatura aberta; o que falta é cancelado. */
export function Devolver({ compra, cartao, pago, faltam, reserva }: { compra: Compra; cartao: Cartao; /** Já pago e ainda não devolvido. */ pago: number; /** Parcelas a cancelar. */ faltam: { quantas: number; valor: number }; reserva: string }) {
  const { uid, hoje } = useDados();
  const { avisar } = useAvisos();
  const [ids] = useState(() => ({ cancelar: novoId(), credito: novoId(), operacao: novoId() }));
  // Guardados ao abrir: a tela não muda no meio da gravação.
  const [inicial] = useState({ pago, faltam });
  const [texto, setTexto] = useState(paraCampo(pago));
  const [erros, setErros] = useState<{ valor?: string; geral?: string }>({});
  const [ocupado, setOcupado] = useState(false);
  const aberta = cicloDaData(cartao, hoje), cancela = inicial.faltam.quantas > 0;
  if (!ocupado && pago <= 0) return <Redirecionar para={reserva} />;
  async function salvar() {
    const centavos = lerValor(texto);
    if (centavos === null) return setErros({ valor: 'Escreva só o valor, como 1.250,00.' });
    if (!centavos) return setErros({ valor: 'Digite um valor.' });
    if (centavos > inicial.pago) return setErros({ valor: `Você pagou ${reais(inicial.pago)} desta compra.` });
    setErros({}); setOcupado(true);
    try {
      // Duas gravações. Se a segunda falhar, tentar de novo não repete a primeira.
      if (cancela) await devolverParcelamento(uid, compra.id, ids.cancelar);
      await creditarDevolucao(uid, ids.credito, ids.operacao, { ...compra, cartaoId: cartao.id }, centavos, hoje);
      voltar(reserva); avisar('Devolução registrada.');
    } catch (x) { setErros({ geral: mensagemDeErro(x) }); setOcupado(false); }
  }
  return <Tela titulo="Devolver compra" reserva={reserva} rodape={<><Erro texto={erros.geral} /><Botao ocupado={ocupado} onClick={salvar}>Registrar devolução</Botao></>}>
    <div className="ttl"><p>{compra.descricao}</p></div>
    {cancela && <Info icone="check"><p>{inicial.faltam.quantas === 1 ? 'A parcela que falta pagar será cancelada' : `As ${inicial.faltam.quantas} parcelas que faltam pagar serão canceladas`}, {reais(inicial.faltam.valor)}.</p></Info>}
    <Campo id="valor" titulo={compra.parcelada ? 'Quanto volta do que você já pagou?' : 'Quanto volta para você?'} inputMode="decimal" value={texto} erro={erros.valor} onChange={e => { setTexto(e.target.value); setErros({}); }} />
    <Info icone="undo-2"><p>O valor entra como crédito na fatura aberta, a que vence em {dataBR(aberta.dataVencimento)}, e diminui o total dela.</p></Info>
  </Tela>;
}

/** Aviso de fatura encerrada com crédito que ainda não foi usado. */
export function AvisoDeSobra() {
  const { hoje } = useDados();
  const nome = useNomeCartao();
  return <>{useFaturasSemPagamento().valor?.filter(f => temSobra(f, hoje)).map(f => <button type="button" className="due tap" key={f.id} onClick={() => ir(`/fatura/${f.cartaoId}/${f.mes}`)}><Icone nome="undo-2" />
    <span><b>Sobrou crédito no {nome(f.cartaoId)}</b><Valor centavos={-f.totalCentavos} /> para usar na fatura aberta</span><Icone nome="chevron-right" /></button>)}</>;
}
