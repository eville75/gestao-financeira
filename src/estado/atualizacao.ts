import { registerSW } from 'virtual:pwa-register';

/** Telas em que recarregar faria a pessoa perder o que digitou. */
const digitando = () => /^\/(novo|conta|categoria|pessoas|atender)/.test(location.pathname);

/** Versão nova entra sozinha quando o aplicativo vai para segundo plano. */
export function cuidarDaAtualizacao() {
  let pronta = false;
  const atualizar = registerSW({ onNeedRefresh() { pronta = true; } });
  document.addEventListener('visibilitychange', () => {
    if (pronta && document.hidden && !digitando()) void atualizar(true);
  });
}
