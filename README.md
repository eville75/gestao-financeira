# Gestão Financeira

Sistema de controle financeiro pessoal, feito para o celular. Até cinco pessoas, cada uma com a sua área, sem que uma veja a da outra.

## O que já funciona (Etapas 3 e 4)

- Entrada com conta Google, só para e-mails autorizados pelo administrador.
- Contas bancárias e dinheiro em espécie, com saldo inicial e saldo atual.
- Cofrinho: dinheiro guardado fora do saldo e das receitas, com controle do que foi tirado e falta devolver.
- Categorias de receitas e despesas.
- Receitas, despesas (Pix, débito, dinheiro e boleto) e transferências, previstas ou efetivadas.
- Cartões de crédito com fechamento, vencimento e a regra da compra no dia do fechamento.
- Faturas com situação (aberta, fechada, vencida, paga), pagamento e desfazer pagamento. Fatura paga trava as compras dela.
- Compras à vista e parceladas no crédito, inclusive atrasadas e em andamento, com correção e cancelamento de parcelas.
- Devolução de compras: em fatura não paga, a compra é cancelada; em fatura paga, o valor vira crédito na fatura aberta. Crédito que sobra passa para a fatura seguinte.
- Histórico com pesquisa e filtros, edição, exclusão e desfazer.
- Ajuda técnica por código: a pessoa libera a leitura dos próprios dados por até 30 minutos.
- Instalação na tela inicial do Android e do iPhone.

Painel completo, exportação e backup entram na Etapa 5.

## Publicar

Usa só o plano gratuito do Firebase (Spark). Precisa de Node 22.12 ou mais novo.

1. No console do Firebase: ative o login com Google e crie o banco Firestore em modo de produção.
2. Copie `.env.example` para `.env` e preencha com os dados do aplicativo Web do projeto.
3. No terminal:

       npm install
       npx firebase login
       npx firebase use --add
       npm run publicar

4. No console, em Firestore, crie a coleção `autorizados` com um documento cujo ID é o e-mail do administrador, em minúsculas, e os campos `papel` (texto) `admin` e `ativo` (booleano) `true`. As demais pessoas são autorizadas pelo aplicativo.
5. Abra pelo endereço `https://SEU-PROJETO.firebaseapp.com`. O login foi preparado para ele; o endereço `.web.app` exige configuração extra no Google.

`npm run publicar` envia também as regras de segurança. Sem elas, o aplicativo não consegue ler nem gravar.

## Desenvolver

| Comando | Para quê |
| --- | --- |
| `npm run dev:emulador` | Abre o aplicativo com login e banco simulados. Entra como `chefe@gmail.com`; use `?email=` no endereço para outra pessoa |
| `npm test` | Regras de negócio |
| `npm run test:regras` | Regras de segurança do banco, no emulador |
| `npm run test:app` | Uso completo no navegador, com login e banco simulados |
| `npm run test:cartoes` | Cartões, faturas e parcelas no navegador |

Os emuladores precisam de Java 25.

## Organização

- `src/dominio`: tipos, datas, dinheiro e regras de negócio, sem tela nem banco.
- `src/servicos`: acesso ao Firebase. Toda gravação de dinheiro é uma transação que também registra a operação no histórico.
- `src/estado`: sessão, dados abertos, navegação, tema e instalação.
- `src/componentes` e `src/telas`: interface.
- `firestore.rules`: segurança. A interface nunca é a única proteção.
