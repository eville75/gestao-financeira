// Uso completo no navegador, contra os emuladores de login e banco, com as regras reais.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';
import { preview } from 'vite';
import './semear.mjs';

const FOTOS = 'testes/app/telas'; mkdirSync(FOTOS, { recursive: true });
const servidor = await preview({ build: { outDir: 'dist-emulador' }, preview: { port: 4173, host: '127.0.0.1' }, logLevel: 'error' });
const URL_APP = 'http://127.0.0.1:4173';
const navegador = await chromium.launch();
const falhas = [];

async function abrir(email, aparelho = 'Pixel 7', extra = {}) {
  const c = await navegador.newContext({ ...devices[aparelho], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce', ...extra });
  c.setDefaultTimeout(8000);
  const p = await c.newPage();
  p.on('pageerror', e => falhas.push(`${email}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|ERR_TUNNEL_CONNECTION_FAILED|WebChannel|permission-denied|insufficient permissions/i.test(m.text())) falhas.push(`${email}: ${m.text()}`); });
  await p.goto(`${URL_APP}/?email=${email}`);
  return p;
}
const botao = (p, nome, exact = false) => p.getByRole('button', { name: nome, exact });
const entrar = p => botao(p, 'Entrar com Google').click();
const titulo = (p, t) => p.getByRole('heading', { level: 1, name: t }).waitFor();
const teste = (p, nome) => p.locator(`[data-teste=${nome}]`);
const foto = (p, nome) => p.screenshot({ path: `${FOTOS}/${nome}.png` });
async function espera(p, nome, valor) {
  const limite = Date.now() + 8000;
  let t;
  do { t = (await teste(p, nome).textContent()).replace(/\u00a0/g, ' '); if (t === valor) return; await p.waitForTimeout(60); } while (Date.now() < limite);
  assert.equal(t, valor);
}
// O menu fixo pode cobrir a opção: rola até o meio antes de tocar.
const escolher = async (p, nome) => { const o = p.getByRole('radio', { name: nome }); await o.evaluate(e => e.scrollIntoView({ block: 'center' })); await o.check({ force: true }); };
const teclar = async (p, teclas) => { for (const t of teclas) await botao(p, t, true).click(); };
const continuar = p => botao(p, 'Continuar').click();
async function conta(p, nome, tipo, saldo, negativo) {
  await p.getByLabel('Nome da conta').fill(nome); await escolher(p, tipo); await p.getByLabel('Quanto tem nela hoje?').fill(saldo);
  if (negativo) await p.getByRole('checkbox').check({ force: true });
  await botao(p, 'Salvar').click();
}
const passo = async (nome, f) => { const t = Date.now(); try { await f(); console.log(`ok   ${nome} (${Date.now() - t} ms)`); } catch (e) { console.log(`ERRO ${nome}\n${e.stack}`); falhas.push(nome); for (const c of navegador.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${FOTOS}/erro-${falhas.length}.png` }).catch(() => {}); throw e; } };

try {
  let chefe, ana;
  await passo('quem não está na lista é barrado, também por endereço direto', async () => {
    const p = await abrir('intruso@gmail.com'); await titulo(p, /Saiba para onde/); await p.getByText('não acessa nenhum dado bancário').waitFor(); await foto(p, '01-entrada'); await entrar(p);
    await p.getByText('ainda não tem permissão').waitFor(); await p.goto(`${URL_APP}/contas`); await p.getByText('ainda não tem permissão').waitFor(); await p.context().close();
  });
  await passo('primeiro acesso mostra a privacidade e prepara as categorias', async () => {
    chefe = await abrir('chefe@gmail.com'); await entrar(chefe); await chefe.getByText('O dono do projeto ainda consegue').waitFor(); await foto(chefe, '02-primeiro-acesso');
    await botao(chefe, 'Entendi, começar').click(); await chefe.getByText('Comece pela sua conta').waitFor();
  });
  await passo('cadastro de contas valida e soma os saldos', async () => {
    await botao(chefe, 'Adicionar minha conta').click(); await botao(chefe, 'Salvar').click(); await chefe.getByText('Escreva um nome para a conta.').waitFor();
    await conta(chefe, 'Conta corrente', /Conta bancária/, '2.350,00'); await espera(chefe, 'saldo', 'R$ 2.350,00');
    await botao(chefe, 'Ver minha conta').click(); await botao(chefe, 'Adicionar conta').click(); await conta(chefe, 'conta CORRENTE', /Conta bancária/, '1'); await chefe.getByText('Você já tem uma conta com esse nome.').waitFor();
    await conta(chefe, 'Carteira', /Dinheiro/, '180'); await titulo(chefe, 'Contas'); await chefe.getByText('Carteira').waitFor(); await chefe.waitForTimeout(3900); await foto(chefe, '03-contas');
    await botao(chefe, 'Voltar').click(); await espera(chefe, 'saldo', 'R$ 2.530,00');
  });
  await passo('despesa no Pix desconta o saldo', async () => {
    await botao(chefe, 'Adicionar novo lançamento').click(); await foto(chefe, '04-valor'); assert(await botao(chefe, 'Continuar').isDisabled());
    await teclar(chefe, ['4', '5', '9', '0']); await continuar(chefe); await escolher(chefe, 'Saúde'); assert.equal(await chefe.getByLabel('Descrição').inputValue(), 'Saúde');
    await chefe.getByLabel('Descrição').fill('Farmácia'); await foto(chefe, '05-categoria'); await continuar(chefe); await escolher(chefe, 'Pix'); await foto(chefe, '06-pagamento');
    await botao(chefe, 'Salvar R$').dblclick(); await titulo(chefe, 'Despesa registrada'); await chefe.getByText('2.304,10').waitFor(); await foto(chefe, '07-salvo');
    await botao(chefe, 'Ir para o início').click(); await espera(chefe, 'saldo', 'R$ 2.484,10'); await espera(chefe, 'saiu', 'R$ 45,90');
    assert.equal(await chefe.locator('.row', { hasText: 'Farmácia' }).count(), 1);
  });
  await passo('voltar do celular não reabre um formulário já enviado', async () => { 
    await botao(chefe, /Farmácia/).click(); await botao(chefe, 'Editar').click(); await continuar(chefe); await botao(chefe, 'Fechar').click(); await botao(chefe, 'Descartar').click(); await botao(chefe, 'Excluir').waitFor();
    await chefe.goBack(); await espera(chefe, 'saldo', 'R$ 2.484,10'); assert.equal(await chefe.evaluate(() => history.state?.i ?? 0), 0);
  });
  await passo('receita soma no saldo e no mês', async () => {
    await botao(chefe, 'Novo lançamento', true).click(); await escolher(chefe, 'Receita'); await teclar(chefe, ['3', '2', '00', '00']); await continuar(chefe); await escolher(chefe, 'Salário'); await continuar(chefe);
    await escolher(chefe, /Conta corrente/); await botao(chefe, 'Salvar R$').click(); await botao(chefe, 'Ir para o início').click(); await espera(chefe, 'saldo', 'R$ 5.684,10'); await espera(chefe, 'entrou', 'R$ 3.200,00');
  });
  await passo('editar valor e forma de pagamento corrige as duas contas', async () => {
    await botao(chefe, /Farmácia/).click(); await botao(chefe, 'Editar').click(); for (let i = 0; i < 4; i++) await botao(chefe, 'Apagar').click();
    await teclar(chefe, ['5', '00', '0']); await continuar(chefe); await continuar(chefe); await escolher(chefe, 'Dinheiro'); await botao(chefe, 'Salvar R$').click(); await titulo(chefe, 'Despesa atualizada');
    await chefe.getByText('130,00').waitFor(); await chefe.getByText('5.550,00').waitFor(); await botao(chefe, 'Ir para o início').click(); await espera(chefe, 'saldo', 'R$ 5.680,00');
  });
  await passo('desfazer a edição devolve o valor antigo', async () => {
    await botao(chefe, /Farmácia/).click(); await botao(chefe, 'Editar').click(); await teclar(chefe, ['0']); await continuar(chefe); await continuar(chefe); await botao(chefe, 'Salvar R$').click();
    await titulo(chefe, 'Despesa atualizada'); await botao(chefe, 'Desfazer').click(); await chefe.getByRole('dialog').getByRole('button', { name: 'Desfazer' }).click(); await espera(chefe, 'saldo', 'R$ 5.680,00');
  });
  await passo('data futura fica prevista e só muda o saldo ao confirmar', async () => {
    await botao(chefe, 'Novo lançamento', true).click(); await teclar(chefe, ['1', '00', '00']); await continuar(chefe); await escolher(chefe, 'Moradia'); await continuar(chefe); await escolher(chefe, 'Boleto'); await escolher(chefe, 'Outra data');
    const amanha = new Date(Date.now() + 864e5 * 2).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); await chefe.getByLabel('Data', { exact: true }).fill(amanha); await chefe.getByText('A data ainda não chegou').waitFor();
    await botao(chefe, 'Salvar R$').click(); await botao(chefe, 'Ir para o início').click(); await espera(chefe, 'saldo', 'R$ 5.680,00');
    await botao(chefe, 'Histórico').click(); await chefe.getByLabel('Mês').selectOption(''); await chefe.getByText('Prevista').waitFor(); await foto(chefe, '08-historico'); await botao(chefe, /Moradia/).click(); await foto(chefe, '09-lancamento');
    await botao(chefe, 'Já paguei').click(); await botao(chefe, 'Confirmar').click(); await chefe.getByText('Efetivada').waitFor(); await botao(chefe, 'Voltar').click(); assert.equal(await chefe.getByLabel('Mês').inputValue(), '');
    await botao(chefe, 'Voltar ao início').click(); await espera(chefe, 'saldo', 'R$ 5.580,00');
  });
  await passo('transferência não muda o total nem conta como gasto', async () => {
    await botao(chefe, 'Novo lançamento', true).click(); await escolher(chefe, 'Transferir'); await teclar(chefe, ['1', '00', '00']); await continuar(chefe);
    await chefe.getByRole('group', { name: 'Sai de' }).getByRole('radio', { name: /Conta corrente/ }).check({ force: true }); await chefe.getByRole('group', { name: 'Vai para' }).getByRole('radio', { name: /Carteira/ }).check({ force: true });
    await continuar(chefe); await botao(chefe, 'Salvar R$').click(); await titulo(chefe, 'Transferência registrada'); await chefe.getByText('230,00').waitFor(); await botao(chefe, 'Ir para o início').click();
    await espera(chefe, 'saldo', 'R$ 5.580,00'); await espera(chefe, 'saiu', 'R$ 150,00'); await chefe.getByText('Nenhum dado bancário é acessado').waitFor(); await foto(chefe, '34-aviso-inicio'); await chefe.waitForTimeout(300); await foto(chefe, '10-inicio');
  });
  await passo('pesquisa e filtros', async () => {
    await botao(chefe, 'Histórico').click(); await chefe.getByLabel('Procurar lançamento').fill('farmacia'); await chefe.waitForTimeout(200); assert.equal(await chefe.locator('.rows .row').count(), 1);
    await chefe.getByLabel('Procurar lançamento').fill('xyz'); await chefe.getByText('Nada por aqui').waitFor(); await botao(chefe, 'Ver todos os meses').click(); await escolher(chefe, 'Transferi'); await chefe.waitForTimeout(200); assert.equal(await chefe.locator('.rows .row').count(), 1);
  });
  await passo('excluir pede confirmação e devolve o saldo', async () => {
    await botao(chefe, 'Início', true).click(); await botao(chefe, /Farmácia/).click(); await botao(chefe, 'Excluir').click(); await foto(chefe, '11-excluir'); await chefe.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
    await espera(chefe, 'saldo', 'R$ 5.630,00'); assert.equal(await chefe.locator('.row', { hasText: 'Farmácia' }).count(), 0);
  });
  await passo('categoria repetida é recusada; em uso não é excluída', async () => {
    await botao(chefe, 'Ajustes').click(); await botao(chefe, /Adicionar pessoas/).waitFor(); await foto(chefe, '12-ajustes'); await botao(chefe, /Categorias/).click(); await botao(chefe, 'Adicionar categoria').click(); await chefe.getByLabel('Nome da categoria').fill('saude'); await escolher(chefe, 'Despesas'); await botao(chefe, 'Salvar').click();
    await chefe.getByText('Já existe uma categoria').waitFor(); await chefe.getByLabel('Nome da categoria').fill('Viagem'); await botao(chefe, 'Salvar').click(); await botao(chefe, 'Viagem').click(); await botao(chefe, 'Excluir categoria').click(); await botao(chefe, 'Excluir', true).click();
    await titulo(chefe, 'Categorias'); await botao(chefe, 'Moradia').click(); await chefe.getByLabel('Nome da categoria').fill('Casa'); await botao(chefe, 'Salvar').click(); await botao(chefe, 'Casa', true).click();
    await botao(chefe, 'Parar de usar').click(); await chefe.getByRole('dialog').getByRole('button', { name: 'Parar de usar' }).click(); await botao(chefe, 'Voltar a usar').click(); await botao(chefe, 'Parar de usar').waitFor();
  });
  await passo('conta em uso sai dos novos lançamentos; saldo inicial negativo e corrigido', async () => {
    await chefe.goto(`${URL_APP}/contas`); await botao(chefe, 'Adicionar conta').click(); await conta(chefe, 'Banco antigo', /Conta bancária/, '50', true); await botao(chefe, /Banco antigo/).click(); await chefe.getByLabel('Saldo inicial').fill('30,00'); await botao(chefe, 'Salvar').click();
    await botao(chefe, /Banco antigo.*30,00/).waitFor(); await botao(chefe, /Carteira/).click(); await botao(chefe, 'Parar de usar').click(); await chefe.getByRole('dialog').getByRole('button', { name: 'Parar de usar' }).click(); await botao(chefe, 'Voltar a usar').click(); await botao(chefe, 'Parar de usar').waitFor();
  });
  await passo('cofrinho: guardar, tirar, devolver e excluir, sem contar como receita', async () => {
    await botao(chefe, 'Voltar').click(); await chefe.goto(URL_APP); await espera(chefe, 'saldo', 'R$ 5.600,00'); const entrou = await teste(chefe, 'entrou').textContent(), saiu = await teste(chefe, 'saiu').textContent();
    await botao(chefe, /Criar um cofrinho/).click(); await foto(chefe, '30-cofrinho-novo'); await chefe.getByLabel('Nome do cofrinho').fill('carteira'); await botao(chefe, 'Salvar').click(); await chefe.getByText('Você já tem uma conta ou cofrinho').waitFor();
    await chefe.getByLabel('Nome do cofrinho').fill('Reserva'); await chefe.getByLabel('Já tem dinheiro guardado?').fill('1.000'); await botao(chefe, 'Salvar').click(); await espera(chefe, 'guardado', 'R$ 1.000,00');
    const mover = async (abrir, valor, confirmar, motivo) => { await botao(chefe, abrir).click(); await titulo(chefe, confirmar); await chefe.locator('#valor').fill(valor); await escolher(chefe, /Conta corrente/); if (motivo) await chefe.getByLabel('Para quê?').fill(motivo); await botao(chefe, confirmar).click(); };
    await mover('Guardar dinheiro', '500', 'Guardar dinheiro'); await espera(chefe, 'guardado', 'R$ 1.500,00');
    await mover('Tirar dinheiro', '1.500,01', 'Tirar dinheiro'); await chefe.getByText('Só há').waitFor(); await chefe.locator('#valor').fill('300'); await foto(chefe, '31-cofrinho-tirar'); await chefe.getByLabel('Para quê?').fill('Conserto do carro'); await botao(chefe, 'Tirar dinheiro').dblclick();
    await espera(chefe, 'guardado', 'R$ 1.200,00'); await espera(chefe, 'devolver', 'R$ 300,00');
    await mover('Devolver ao cofrinho', '301', 'Devolver ao cofrinho'); await chefe.getByText('Faltam só').waitFor(); await chefe.locator('#valor').fill('100'); await botao(chefe, 'Devolver ao cofrinho').click(); await espera(chefe, 'devolver', 'R$ 200,00'); await chefe.getByText(/já tirou.*300,00.*devolveu.*100,00/).waitFor(); await chefe.waitForTimeout(3900); await foto(chefe, '32-cofrinho');
    await botao(chefe, /Conserto do carro/).click(); await botao(chefe, 'Excluir').click(); await chefe.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click(); await chefe.getByText('esse valor já foi devolvido').waitFor(); await botao(chefe, 'Não excluir').click(); await botao(chefe, 'Voltar').click();
    await chefe.goto(URL_APP); await espera(chefe, 'saldo', 'R$ 5.300,00'); assert.equal(await teste(chefe, 'entrou').textContent(), entrou); assert.equal(await teste(chefe, 'saiu').textContent(), saiu); await chefe.getByText('Falta devolver').waitFor(); await foto(chefe, '33-inicio-cofrinho');
    await botao(chefe, 'Novo lançamento', true).click(); await escolher(chefe, 'Transferir'); await teclar(chefe, ['1']); await continuar(chefe); assert.equal(await chefe.getByRole('radio', { name: /Reserva/ }).count(), 0); await botao(chefe, 'Fechar').click(); await botao(chefe, 'Descartar').click();
    for (const t of [/Devolvido ao cofrinho/, /Conserto do carro/, /Guardado no cofrinho/]) { await botao(chefe, /Reserva/).first().click(); await titulo(chefe, 'Reserva'); await botao(chefe, t).click(); await botao(chefe, 'Excluir').click(); await chefe.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click(); await titulo(chefe, 'Reserva'); await chefe.goto(URL_APP); }
    await espera(chefe, 'saldo', 'R$ 5.600,00'); assert.equal(await chefe.getByText('Falta devolver').count(), 0);
    await botao(chefe, /Reserva/).first().click(); await mover('Tirar dinheiro', '1.000', 'Tirar dinheiro'); await espera(chefe, 'guardado', 'R$ 0,00'); await botao(chefe, 'Editar cofrinho').click(); await botao(chefe, 'Encerrar cofrinho').click(); await chefe.getByText('Ainda faltam').waitFor();
    await chefe.getByRole('dialog').getByRole('button', { name: 'Encerrar' }).click(); await chefe.getByText('está encerrado').waitFor(); await botao(chefe, 'Voltar a usar').click(); await mover('Devolver ao cofrinho', '1.000', 'Devolver ao cofrinho'); await chefe.getByText('Tudo devolvido').waitFor();
    await chefe.goto(URL_APP); await espera(chefe, 'saldo', 'R$ 5.600,00');
  });
  await passo('administrador libera outra pessoa, que não vê os dados dele', async () => {
    await chefe.goto(`${URL_APP}/pessoas`); await chefe.getByLabel('Autorizar outra pessoa').fill('ana@empresa.com'); await botao(chefe, 'Autorizar').click(); await chefe.getByText('Digite um endereço completo').waitFor();
    await chefe.getByLabel('Autorizar outra pessoa').fill('Ana@gmail.com'); await botao(chefe, 'Autorizar').click(); await chefe.getByText('2 de 5 lugares').waitFor(); await foto(chefe, '13-pessoas');
    ana = await abrir('ana@gmail.com', 'iPhone 15'); await entrar(ana); await botao(ana, 'Entendi, começar').click(); await ana.getByText('Comece pela sua conta').waitFor();
    await ana.goto(`${URL_APP}/pessoas`); await ana.getByText('Comece pela sua conta').waitFor(); await botao(ana, 'Adicionar minha conta').click(); await conta(ana, 'Banco da Ana', /Conta bancária/, '700'); await espera(ana, 'saldo', 'R$ 700,00');
  });
  await passo('iPhone recebe os passos para pôr na tela inicial', async () => { await botao(ana, /Colocar na tela inicial/).click(); await ana.getByText('Adicionar à Tela de Início').waitFor(); await foto(ana, '14-instalar-iphone'); await botao(ana, 'Entendi').click(); });
  await passo('suporte: só com código, só leitura, e a dona encerra', async () => {
    await ana.goto(`${URL_APP}/ajuda`); await botao(ana, 'Gerar código').click(); const cod = (await teste(ana, 'codigo').textContent()).replace(' ', ''); assert.match(cod, /^\d{8}$/); await foto(ana, '15-codigo');
    await chefe.goto(`${URL_APP}/atender`); await chefe.getByLabel('Código de 8 números').fill(cod === '00000000' ? '11111111' : '00000000'); await botao(chefe, 'Ver dados da pessoa').click(); await chefe.getByText('Código errado, vencido ou já usado').waitFor();
    await chefe.getByLabel('Código de 8 números').fill(cod); await botao(chefe, 'Ver dados da pessoa').click(); await chefe.getByText('Banco da Ana').waitFor(); await botao(ana, 'Encerrar acesso agora').click(); await ana.getByText('Encerrado por você').waitFor();
    await botao(chefe, 'Atualizar').click(); await chefe.getByText('O acesso terminou').waitFor(); assert.equal(await chefe.getByText('Banco da Ana').count(), 0);
  });
  await passo('sem internet avisa e não finge que salvou; depois salva uma vez só', async () => {
    await ana.goto(URL_APP); await espera(ana, 'saldo', 'R$ 700,00'); await botao(ana, 'Novo lançamento', true).click(); await teclar(ana, ['1', '0', '00']); await continuar(ana); await escolher(ana, 'Mercado'); await continuar(ana); await escolher(ana, 'Pix');
    await ana.context().setOffline(true); await botao(ana, 'Salvar R$').click(); await ana.getByText('Sem conexão com a internet').waitFor(); await ana.context().setOffline(false); await botao(ana, 'Salvar R$').click(); await titulo(ana, 'Despesa registrada');
    await botao(ana, 'Ir para o início').click(); await espera(ana, 'saldo', 'R$ 690,00');
  });
  await passo('tema claro, instalação no Android e abertura pelo ícone', async () => {
    await botao(ana, 'Ajustes').click(); await escolher(ana, 'Claro'); await botao(ana, 'Início', true).click(); await espera(ana, 'saldo', 'R$ 690,00'); await ana.waitForTimeout(300); await foto(ana, '16-inicio-claro');
    const p = await abrir('x@gmail.com'); await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await p.reload();
    const erros = await (await p.context().newCDPSession(p)).send('Page.getInstallabilityErrors'); assert.deepEqual(erros.installabilityErrors.filter(e => e.errorId !== 'in-incognito'), []);
    await p.context().setOffline(true); await p.reload(); await botao(p, 'Entrar com Google').waitFor(); await p.context().close();
  });
  await passo('quem perde a autorização sai na hora', async () => {
    await chefe.goto(`${URL_APP}/pessoas`); await botao(chefe, 'Remover ana@gmail.com').click(); await botao(chefe, 'Remover', true).click(); await ana.getByText('ainda não tem permissão').waitFor();
  });
  await passo('animação entre telas e tela pequena, sem erro nem rolagem lateral', async () => {
    const p = await abrir('chefe@gmail.com', 'Pixel 7', { reducedMotion: 'no-preference', viewport: { width: 320, height: 568 } }); await titulo(p, /Saiba para onde/); await foto(p, '35-pequena-entrada'); await entrar(p); await teste(p, 'saldo').waitFor(); await foto(p, '17-pequena');
    for (const r of ['Histórico', 'Cartões', 'Ajustes']) { await botao(p, r, true).first().click(); await titulo(p, r); await p.waitForTimeout(400); }
    await botao(p, 'Voltar ao início').click(); await p.waitForTimeout(450); await botao(p, 'Novo lançamento', true).click(); await p.waitForTimeout(450); await foto(p, '18-pequena-valor');
    assert(await p.evaluate(() => [...document.querySelectorAll('.body')].every(e => e.scrollWidth <= e.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth));
    await p.context().close();
  });
  await passo('tablet e computador: menu lateral, sem sobra nem corte, valor pelo teclado', async () => {
    await Promise.all([['tablet', 820, 1180], ['tablet-deitado', 1180, 820], ['celular-deitado', 844, 390], ['computador', 1440, 900]].map(async ([nome, width, height]) => {
      const p = await abrir('chefe@gmail.com', 'Desktop Chrome', { viewport: { width, height } }); await titulo(p, /Saiba para onde/); await foto(p, `20-${nome}-entrada`);
      await entrar(p); await espera(p, 'saldo', 'R$ 5.600,00'); await p.locator('.row', { hasText: 'Moradia' }).or(p.locator('.row', { hasText: 'Casa' })).first().waitFor(); await foto(p, `21-${nome}-inicio`);
      const cabe = async onde => assert(await p.evaluate(() => [...document.querySelectorAll('.body, #nav')].every(e => e.scrollWidth <= e.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth), `${nome}: ${onde} passa da largura`);
      const menu = await p.locator('#nav').boundingBox(), corpo = await p.locator('.scr').boundingBox(); assert(menu.x === 0 && menu.height === height && corpo.x === menu.width, `${nome}: menu fora do lugar`); await cabe('início');
      await botao(p, 'Histórico', true).click(); await titulo(p, 'Histórico'); await p.locator('.rows .row').first().waitFor(); await cabe('histórico'); await foto(p, `22-${nome}-historico`);
      await botao(p, 'Ajustes', true).click(); await botao(p, /Contas/).click(); await titulo(p, 'Contas'); assert.equal((await p.locator('#nav [aria-current]').textContent()).trim(), 'Ajustes'); await cabe('contas');
      await botao(p, 'Novo lançamento', true).click(); await p.keyboard.type('4590'); await p.keyboard.press('Backspace'); await espera(p, 'valor', 'R$ 4,59'); await cabe('valor'); await foto(p, `23-${nome}-valor`);
      await continuar(p); await cabe('categoria'); await foto(p, `24-${nome}-categoria`); await botao(p, 'Fechar').click(); await foto(p, `25-${nome}-painel`); await botao(p, 'Descartar').click(); await titulo(p, 'Contas'); await p.context().close();
    }));
  });
} catch { /* já registrado */ }
await navegador.close(); await servidor.close();
if (falhas.length) { console.log('\nFalhas:\n' + falhas.join('\n')); process.exit(1); }
console.log('\nTudo certo.'); process.exit(0);
