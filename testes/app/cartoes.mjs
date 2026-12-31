// Cartões, faturas e parcelas no navegador, contra os emuladores de login e banco, com as regras reais.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';
import { preview } from 'vite';
import './semear.mjs';

const FOTOS = 'testes/app/telas'; mkdirSync(FOTOS, { recursive: true });
const PORTA = 4174, servidor = await preview({ build: { outDir: 'dist-emulador' }, preview: { port: PORTA, host: '127.0.0.1' }, logLevel: 'error' });
const URL_APP = `http://127.0.0.1:${PORTA}`, navegador = await chromium.launch(), falhas = [];
const contexto = await navegador.newContext({ ...devices['Pixel 7'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' });
contexto.setDefaultTimeout(8000);
const p = await contexto.newPage();
p.on('pageerror', e => falhas.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|WebChannel/.test(m.text())) falhas.push(m.text()); });

const botao = (nome, exact = false) => p.getByRole('button', { name: nome, exact }), painel = nome => p.getByRole('dialog').getByRole('button', { name: nome, exact: true }).click();
const titulo = t => p.getByRole('heading', { level: 1, name: t }).waitFor(), ver = t => p.getByText(t).first().waitFor(), foto = nome => p.screenshot({ path: `${FOTOS}/${nome}.png` });
const escolher = nome => p.getByRole('radio', { name: nome }).check({ force: true }), abrir = c => p.goto(URL_APP + c);
async function espera(nome, valor) {
  let t; const limite = Date.now() + 8000;
  do { t = (await p.locator(`[data-teste=${nome}]`).textContent()).replace(/\u00a0/g, ' '); if (t === valor) return; await p.waitForTimeout(60); } while (Date.now() < limite);
  assert.equal(t, valor);
}
const cabe = async () => assert(await p.evaluate(() => [...document.querySelectorAll('.body')].every(e => e.scrollWidth <= e.clientWidth + 1)), 'passou da largura');
const dia = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const passo = async (nome, f) => { try { await f(); await cabe(); console.log(`ok   ${nome}`); } catch (e) { console.log(`ERRO ${nome}\n${e.stack}`); falhas.push(nome); await foto('erro-cartoes'); throw e; } };
/** Preenche até o passo 3, com crédito escolhido. */
async function comprar(teclas, categoria, descricao, data) {
  await botao(/ovo lançamento/).first().click(); for (const t of teclas) await botao(t, true).click(); await botao('Continuar').click(); await escolher(categoria); await p.getByLabel('Descrição').fill(descricao); await botao('Continuar').click(); await escolher('Crédito');
  if (data) { await escolher('Outra data'); await p.getByLabel('Data', { exact: true }).fill(data); }
}
const salvar = async () => { await botao('Salvar R$').click(); await titulo('Despesa registrada'); };
/** Põe direto no banco uma fatura de dois meses atrás com crédito: as regras seguem o relógio do servidor, que não dá para adiantar. */
async function semearSobra() {
  const base = 'http://127.0.0.1:8080/v1/projects/demo-gestao/databases/(default)/documents', dono = { headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } };
  const ler = async c => (await (await fetch(`${base}/${c}`, dono)).json()).documents, uid = (await ler('usuarios'))[0].name.split('/').at(-1);
  const fechada = (await ler(`usuarios/${uid}/faturas`)).find(f => f.fields.pagamentoId.stringValue), cartaoId = fechada.fields.cartaoId.stringValue;
  const antes = d => { const [a, m, x] = d.split('-').map(Number), t = a * 12 + m - 2; return [Math.floor(t / 12), String(t % 12 + 1).padStart(2, '0'), ...(x ? [String(Math.min(x, 28)).padStart(2, '0')] : [])].join('-'); };
  const fields = { ...fechada.fields, pagamentoId: { nullValue: null }, totalCentavos: { integerValue: '-3000' } };
  for (const c of ['mes', 'inicioCiclo', 'fimCiclo', 'dataFechamento', 'dataVencimento', 'competencia']) fields[c] = { stringValue: antes(fields[c].stringValue) };
  const r = await fetch(`${base}/usuarios/${uid}/faturas/${cartaoId}_${fields.mes.stringValue}`, { ...dono, method: 'PATCH', body: JSON.stringify({ fields }) }); assert(r.ok, await r.text());
}
const inicio = () => botao('Ir para o início').click();

try {
  await passo('cartão pede antes uma conta; depois valida e mostra a prévia', async () => {
    await abrir('/?email=chefe@gmail.com'); await botao('Entrar com Google').click(); await botao('Entendi, começar').click(); await ver('Comece pela sua conta');
    await abrir('/cartoes'); await ver('Nenhum cartão ainda'); await foto('50-cartoes-vazio'); await botao('Adicionar cartão').click(); await ver('Primeiro, uma conta bancária'); await botao('Adicionar conta').click();
    await p.getByLabel('Nome da conta').fill('Conta corrente'); await escolher(/Conta bancária/); await p.getByLabel('Quanto tem nela hoje?').fill('2.000'); await botao('Salvar').click();
    await titulo('Adicionar cartão'); await botao('Salvar').click(); await ver('Escolha o banco.');
    await p.getByLabel('Qual é o banco?').selectOption('Nubank'); assert.equal(await p.getByLabel('Nome do cartão').inputValue(), 'Nubank');
    const fecha = String(Number(dia(-3).slice(8))), vence = String(Number(dia(7).slice(8)));
    await p.getByLabel('Dia em que a fatura fecha').selectOption(fecha); await p.getByLabel('Dia em que a fatura vence').selectOption(fecha); await escolher('Na que está fechando'); await botao('Salvar').click(); await ver('Precisa ser diferente');
    await p.getByLabel('Dia em que a fatura vence').selectOption(vence); await p.locator('.body').evaluate(e => e.scrollTo(0, 0)); await foto('51-cartao-novo'); await botao('Salvar').click(); await titulo('Cartões'); await ver('Fatura aberta');
  });
  await passo('compra no crédito não mexe no saldo e entra na fatura aberta', async () => {
    await abrir('/'); await comprar(['5', '0', '00'], 'Mercado', 'Feira'); await ver('Entra na fatura que vence em'); await foto('52-credito'); await escolher('Outra data'); await p.getByLabel('Data', { exact: true }).fill(dia(1)); await ver('precisa ser de hoje ou de antes');
    await escolher('Hoje'); await salvar(); await ver('O saldo só muda quando você pagar'); await foto('53-credito-salvo'); await inicio(); await espera('saldo', 'R$ 2.000,00');
  });
  await passo('compra atrasada vai para a fatura fechada, que aparece no início', async () => {
    await comprar(['1', '2', '0', '00'], 'Saúde', 'Consulta', dia(-10)); await ver('Ela já fechou'); await salvar(); await inicio(); await ver('Fatura do Nubank'); await foto('54-inicio-fatura');
    await botao(/Fatura do Nubank/).click(); await espera('total-fatura', 'R$ 120,00'); await ver('Fechada'); await foto('55-fatura-fechada');
  });
  await passo('pagar desconta a conta, trava a compra e a data; desfazer devolve', async () => {
    await botao('Registrar pagamento').click(); await p.getByLabel('Quando pagou?').fill(dia(-5)); await botao('Confirmar pagamento').click(); await ver('A fatura só fechou depois'); await p.getByLabel('Quando pagou?').fill(dia(0)); await foto('56-pagar'); await botao('Confirmar pagamento').dblclick();
    await ver('Paga em'); await foto('57-fatura-paga'); await botao(/Consulta/).click(); await ver('A fatura já foi paga'); assert.equal(await botao('Excluir').count(), 0); await abrir('/'); await espera('saldo', 'R$ 1.880,00');
    await comprar(['1', '00'], 'Lazer', 'Cinema', dia(-10)); await ver('Para incluir a compra, desfaça'); assert(await botao('Salvar R$').isDisabled()); await foto('58-fatura-paga-trava'); await botao('Ver fatura').click();
    await botao('Desfazer pagamento').click(); await painel('Desfazer'); await ver('Desfeito em'); await ver('Fechada'); await botao('Voltar').click(); await salvar(); await inicio(); await espera('saldo', 'R$ 2.000,00');
  });
  await passo('editar: valor, data e forma de pagamento acertam as faturas e a conta', async () => {
    await botao(/Cinema/).click(); await botao('Editar').click(); await botao('00', true).click(); await botao('Continuar').click(); await botao('Continuar').click(); assert.equal(await p.getByLabel('Em quantas vezes?').count(), 0); await escolher('Hoje'); await botao('Salvar R$').click(); await titulo('Despesa atualizada'); await inicio();
    await botao(/Cinema/).click(); await botao(/Fatura de/).click(); await espera('total-fatura', 'R$ 150,00'); await botao('Fatura anterior').click(); await espera('total-fatura', 'R$ 120,00');
    await abrir('/'); await botao(/Cinema/).click(); await botao('Editar').click(); await botao('Continuar').click(); await botao('Continuar').click(); await escolher('Pix'); await escolher(/Conta corrente/); await botao('Salvar R$').click(); await titulo('Despesa atualizada'); await inicio(); await espera('saldo', 'R$ 1.900,00');
    await botao(/Cinema/).click(); await botao('Excluir').click(); await painel('Excluir'); await espera('saldo', 'R$ 2.000,00');
  });
  await passo('parcelada: 100,00 em 3 vezes, uma linha só no início, e corrigir uma parcela', async () => {
    await comprar(['1', '0', '0', '00'], 'Compras', 'Tênis'); await p.getByLabel('Em quantas vezes?').selectOption('3'); await ver('a última, R$'); await foto('59-parcelar'); await salvar(); await foto('60-parcelada-salva'); await inicio(); assert.equal(await p.locator('.row', { hasText: 'Tênis' }).count(), 1);
    await botao(/Tênis/).click(); await titulo('Compra parcelada'); await foto('61-compra'); await botao(/Parcela 3 de 3/).click(); await botao('Corrigir o valor').click(); await p.getByLabel('Valor certo').fill('40,00'); await botao('Salvar').click(); await ver('passa a ser'); await foto('62-corrigir'); await painel('Corrigir'); await ver('Parcela corrigida');
    await botao('Voltar').click(); await ver('106,66');
  });
  await passo('em andamento gera só as que faltam, na fatura escolhida', async () => {
    await abrir('/'); await comprar(['1', '0', '00', '00'], 'Compras', 'Geladeira', dia(-150)); await p.getByLabel('Em quantas vezes?').selectOption('10'); await p.getByRole('checkbox').check({ force: true }); await ver('Escolha a próxima parcela'); await p.getByLabel('Qual é a próxima a pagar?').selectOption('7');
    await escolher(/Já fechou/); await ver('Faltam 4 de 10'); await p.locator('.body').evaluate(e => e.scrollTo(0, 420)); await foto('63-andamento'); await salvar(); await inicio();
    await botao('Cartões', true).click(); await ver('Fatura para pagar'); await p.waitForTimeout(200); await foto('64-cartoes'); await botao(/Compras parceladas/).click(); await espera('falta-pagar', 'R$ 506,66'); await foto('65-parceladas');
  });
  await passo('cancelar poupa a fatura fechada; nome muda em tudo', async () => {
    await botao(/Geladeira/).click(); await botao('Mudar nome ou categoria').click(); await p.getByLabel('Descrição').fill('Geladeira nova'); await botao('Salvar').click(); await ver('Geladeira nova'); await botao('Cancelar parcelas que faltam').click(); await ver('3 parcelas serão canceladas'); await painel('Cancelar parcelas'); await ver('Parcelas canceladas'); await ver('Cancelada'); await foto('66-cancelada');
    await botao('Voltar').click(); await espera('falta-pagar', 'R$ 206,66'); await botao(/Tênis/).click(); await botao('Excluir compra').click(); await painel('Excluir'); await espera('falta-pagar', 'R$ 100,00');
  });
  await passo('mudar as datas do cartão não mexe na fatura aberta nem nas antigas', async () => {
    await abrir('/'); await comprar(['3', '0', '0', '00'], 'Compras', 'Sofá'); await p.getByLabel('Em quantas vezes?').selectOption('48'); await salvar();
    await abrir('/cartoes'); await botao('Ver e pagar fatura').click(); const datas = async () => (await p.locator('.kv').first().textContent()); const antiga = await datas(); await botao('Próxima fatura').click(); await espera('total-fatura', 'R$ 56,25'); const aberta = await datas(); await botao('Próxima fatura').click(); await espera('total-fatura', 'R$ 6,25'); const futura = await datas();
    await abrir('/meus-cartoes'); await botao(/Nubank/).click(); const novo = String((Number(dia(-3).slice(8)) + 9) % 28 + 1), vence = String((Number(novo) + 9) % 28 + 1); await p.getByLabel('Dia em que a fatura fecha').selectOption(novo); await p.getByLabel('Dia em que a fatura vence').selectOption(vence); await botao('Salvar').click(); await foto('67-mudar-datas'); await painel('Mudar datas'); await titulo('Meus cartões');
    await abrir('/cartoes'); await botao('Ver e pagar fatura').click(); assert.equal(await datas(), antiga); await botao('Próxima fatura').click(); await espera('total-fatura', 'R$ 56,25'); assert.equal(await datas(), aberta); await botao('Próxima fatura').click(); await espera('total-fatura', 'R$ 6,25'); assert.notEqual(await datas(), futura);
  });
  await passo('cartão em uso sai das novas compras e volta; histórico junta e separa parcelas', async () => {
    await abrir('/meus-cartoes'); await botao(/Nubank/).click(); await botao('Parar de usar').click(); await painel('Parar de usar'); await botao('Voltar a usar').click(); await botao('Parar de usar').waitFor();
    await abrir('/historico'); await p.getByLabel('Mês').selectOption(''); await ver('em 48 vezes'); assert.equal(await p.locator('.row', { hasText: 'Sofá' }).count(), 1); await foto('68-historico');
  });
  await passo('devolver compra de fatura não paga cancela e tira do total', async () => {
    await abrir('/'); await comprar(['2', '0', '00'], 'Compras', 'Camisa'); await salvar(); await inicio(); await botao(/Camisa/).click(); await botao('Devolvi esta compra').click(); await ver('saem do total'); await foto('71-devolver-aberta'); await painel('Cancelar a compra'); await ver('Compra devolvida');
    await botao(/Fatura de/).click(); await espera('total-fatura', 'R$ 56,25'); await p.locator('.row', { hasText: 'Camisa' }).getByText('Devolvida').waitFor(); await foto('72-fatura-devolvida'); await abrir('/'); await ver('Últimos lançamentos'); assert.equal(await botao(/Camisa/).count(), 0);
  });
  await passo('devolver compra paga vira crédito, que passa do total da fatura aberta; excluir desfaz', async () => {
    await abrir('/cartoes'); await botao('Ver e pagar fatura').click(); await espera('total-fatura', 'R$ 220,00'); await botao('Registrar pagamento').click(); await botao('Confirmar pagamento').click(); await ver('Paga em');
    await botao(/Consulta/).click(); await botao('Devolvi esta compra').click(); await p.getByLabel('Quanto volta para você?').fill('120,01'); await botao('Registrar devolução').click(); await ver('Você pagou'); await p.getByLabel('Quanto volta para você?').fill('100,00'); await foto('73-devolver-paga'); await botao('Registrar devolução').dblclick();
    await titulo('Despesa'); await ver('Crédito na fatura'); await foto('74-compra-creditada'); await botao('Devolver mais uma parte').click(); assert.equal(await p.getByLabel('Quanto volta para você?').inputValue(), '20,00'); await botao('Voltar').click();
    await botao(/Crédito na fatura/).click(); await titulo('Crédito na fatura'); await foto('75-credito'); await botao(/Fatura de/).click(); await espera('total-fatura', '− R$ 43,75'); await ver('Valor a seu favor'); await foto('76-fatura-credora');
    await botao(/Consulta/).first().click(); await botao('Excluir').click(); await painel('Excluir'); await espera('total-fatura', 'R$ 56,25');
  });
  await passo('devolver parcelada credita o que foi pago, até antes do registro', async () => {
    await abrir('/parcelas'); await botao(/Geladeira nova/).click(); await botao('Devolvi esta compra').click(); assert.equal(await p.getByLabel('Quanto volta do que').inputValue(), '700,00'); await foto('77-devolver-parcelada'); await botao('Registrar devolução').click(); await titulo('Compra parcelada'); await ver('Crédito na fatura');
    await abrir('/parcelas'); await botao(/Sofá/).click(); await botao('Devolvi esta compra').click(); await ver('as 48 que faltam'); await painel('Cancelar a compra'); await ver('Compra cancelada'); await abrir('/cartoes'); await ver('Com crédito'); await foto('78-cartoes-credito');
  });
  await passo('crédito que sobra na fatura encerrada vai para a aberta', async () => {
    await semearSobra(); await abrir('/'); await ver('Sobrou crédito no'); await foto('79-sobra-inicio'); await botao(/Sobrou crédito/).click(); await espera('total-fatura', '− R$ 30,00'); await botao('Usar crédito na fatura aberta').click(); await foto('80-usar-credito'); await painel('Usar crédito'); await ver('Crédito usado'); await espera('total-fatura', 'R$ 0,00'); await foto('81-credito-usado');
    await botao(/Foi para a fatura/).click(); await titulo('Crédito na fatura'); await botao('Excluir').click(); await ver('volta para a fatura'); await painel('Excluir'); await espera('total-fatura', '− R$ 30,00');
  });
  await passo('tela pequena, tema claro e computador', async () => {
    await p.evaluate(() => { document.documentElement.dataset.modo = 'claro'; }); await abrir('/cartoes'); await ver('Ver fatura'); await p.evaluate(() => { document.documentElement.dataset.modo = 'claro'; }); await p.waitForTimeout(200); await foto('69-cartoes-claro');
    for (const [w, h] of [[320, 568], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); for (const c of ['/cartoes', '/parcelas', '/cartao/novo']) { await abrir(c); await p.locator('.cc, .compra').first().waitFor(); await cabe(); await foto(`70-${w}${c.replaceAll('/', '-')}`); } }
  });
} catch { /* já registrado */ }
await navegador.close(); await servidor.close();
if (falhas.length) { console.log('\nFalhas:\n' + falhas.join('\n')); process.exit(1); }
console.log('\nTudo certo.'); process.exit(0);
