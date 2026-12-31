import type { ReactNode } from 'react';
import { useAvisos } from '../estado/avisos';
import { aparelho, instalar, useInstalacao, type Aparelho } from '../estado/instalacao';
import { Botao, Icone, Info, Ponto } from './base';

type PassoInstalar = readonly [titulo: string, texto: string];
const COPIAR: PassoInstalar[] = [['Toque no menu desta tela', 'Costuma ser três pontinhos, no canto.'], ['Escolha abrir no navegador', 'No iPhone, Safari. No Android, Chrome.'], ['Toque de novo em “Colocar na tela inicial”', 'A opção aparece na tela de entrada.']];
export const PASSOS: Record<Aparelho, PassoInstalar[]> = {
  ios: [['Toque em Compartilhar', 'É o quadrado com uma seta para cima. Se não aparecer, toque antes nos três pontinhos.'],
    ['Escolha “Adicionar à Tela de Início”', 'Role a lista para baixo até encontrar.'],
    ['Toque em “Adicionar”', 'Se aparecer “Abrir como app web”, deixe ligado.']],
  android: [['Toque nos três pontinhos', 'Ficam no canto de cima do navegador.'],
    ['Escolha “Adicionar à tela inicial”', 'Em alguns celulares aparece “Instalar app”.'],
    ['Confirme em “Instalar”', 'O ícone aparece junto com os outros aplicativos.']],
  'ios-outro-app': COPIAR,
  'android-outro-app': COPIAR,
  computador: [['Abra este endereço no celular', 'Use o Safari no iPhone ou o Chrome no Android.'], ['Toque em “Colocar na tela inicial”', 'O aplicativo mostra os passos do seu aparelho.']],
};

const Passos = () => <><ol className="steps">{PASSOS[aparelho].map(([t, x], i) =>
  <li key={t}><span className="nst">{i + 1}</span><span><b>{t}</b><span className="mut">{x}</span></span></li>)}</ol>
  {aparelho === 'ios' && <Info icone="share"><p>Este é o desenho do botão Compartilhar. Na primeira vez que abrir pelo ícone, entre com o Google de novo.</p></Info>}</>;

/** Devolve a ação de instalar, ou null quando já está instalado. */
function useAcaoInstalar() {
  const estado = useInstalacao();
  const { mostrar, avisar } = useAvisos();
  if (estado === 'instalado') return null;
  return async () => {
    if (estado === 'passos') return mostrar('Colocar na tela inicial', <Passos />);
    if (await instalar()) avisar('Pronto. Procure o ícone Finanças no aparelho.');
  };
}

export function BotaoInstalar() {
  const acao = useAcaoInstalar();
  return acao && <Botao estilo="gho" icone="smartphone" onClick={acao}>Colocar na tela inicial</Botao>;
}
export function LinhaInstalar({ envolver }: { envolver(l: ReactNode): ReactNode }) {
  const acao = useAcaoInstalar();
  return acao && envolver(<button type="button" className="row" onClick={acao}><Ponto icone="smartphone" />
    <span><b>Colocar na tela inicial</b><small>Abra pelo ícone, como um aplicativo</small></span><Icone nome="chevron-right" /></button>);
}
