/** Erro com texto pronto para a pessoa ler. */
export class ErroConhecido extends Error {}

/** Por que uma leitura falhou. `preparando`: o banco ainda monta as buscas de uma versão recém-publicada. */
export type Falha = 'internet' | 'preparando' | 'limite' | 'outra';
export function tipoDeFalha(e: unknown): Falha {
  const codigo = (e as { code?: string } | null)?.code ?? '';
  // O detalhe fica no console para quem for investigar; a tela mostra só o que ajuda a pessoa.
  console.warn('Falha ao ler:', codigo || e);
  if (!navigator.onLine || /unavailable|network/.test(codigo)) return 'internet';
  if (/failed-precondition/.test(codigo)) return 'preparando';
  return /resource-exhausted/.test(codigo) ? 'limite' : 'outra';
}

const SEM_CONEXAO = 'Sem conexão com a internet. Confira e tente de novo.';

export function mensagemDeErro(e: unknown): string {
  if (e instanceof ErroConhecido) return e.message;
  const codigo = (e as { code?: string } | null)?.code ?? '';
  if (/unavailable|network-request-failed|deadline-exceeded/.test(codigo)) return SEM_CONEXAO;
  if (/permission-denied/.test(codigo)) return 'Não foi possível salvar. Confira os dados e tente de novo.';
  if (/resource-exhausted/.test(codigo)) return 'O limite gratuito de uso de hoje acabou. Tente de novo amanhã.';
  if (/too-many-requests/.test(codigo)) return 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
  return 'Algo não funcionou. Tente de novo.';
}

/** Falha logo quando não há internet e não deixa a tela esperando para sempre. */
export async function comConexao<T>(acao: () => Promise<T>): Promise<T> {
  if (!navigator.onLine) throw new ErroConhecido(SEM_CONEXAO);
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, falhar) => {
    relogio = setTimeout(() => falhar(new ErroConhecido('A internet está lenta e não deu para confirmar. Tente de novo: nada será repetido.')), 20_000);
  });
  try { return await Promise.race([acao(), limite]); } finally { clearTimeout(relogio); }
}
