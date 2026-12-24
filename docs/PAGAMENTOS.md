# Pagamento dos planos pelo app (Mercado Pago)

A dona do salão escolhe o plano no app, paga na página do Mercado Pago e o plano abre sozinho. Nada disto aparece até você ligar **Receber pelo Mercado Pago** no painel.

| Opção | Como cobra | Quanto libera |
|---|---|---|
| Pix mensal | uma vez | 30 dias |
| Cartão mensal | todo mês, até cancelar | 1 mês por cobrança, com 3 dias de folga na primeira |
| 3 meses (Pix ou cartão) | uma vez | 3 meses |
| 6 meses (Pix ou cartão) | uma vez | 6 meses |
| 1 ano (Pix ou cartão) | uma vez | 365 dias |

No cartão, os períodos longos podem ser parcelados: até 3, 6 ou 12 vezes.

## Preços e descontos

No painel, em *Configurações › Preços e descontos*, escolha o período e mude o valor ou o desconto em %. O preço mostrado e o cobrado já saem com o desconto. Volte o desconto para 0 para encerrar a promoção.

- Os valores começam com 3 e 6 vezes o preço do mês, e o ano com 12 meses pelo preço de 10.
- Mudar o preço do mês não muda os outros períodos. Use o botão *Usar 3 vezes o preço do mês* (ou 6, ou 12) para recalcular.
- O desconto de 1 mês no cartão fica na assinatura até a dona cancelar.

## Como funciona

1. A função `pagamento` pede ao banco o preço (`plan_order_start`) e abre a cobrança. O app só manda a escolha, nunca o valor.
2. O Mercado Pago avisa a função `pagamento-aviso`. Ela confere a assinatura do aviso e consulta o pagamento.
3. O banco (`plan_payment_apply`) soma os dias, uma vez só por pagamento. Se o dinheiro for devolvido ou contestado, tira os dias.
4. Se o aviso atrasar, a tela da dona também consulta o Mercado Pago.

Ao trocar de plano, os dias que faltam são convertidos pelo valor mensal: 30 dias de um plano viram menos dias num plano mais caro. Os dias do teste grátis só somam.

## Ligar

Faça primeiro com as credenciais de **teste**.

1. **Aplicação:** em [Suas integrações](https://www.mercadopago.com.br/developers/panel/app), crie uma aplicação.
2. **Banco:** rode `supabase/migrations/20261225000000_pagamentos.sql` no SQL Editor.
3. **Segredos:** em *Supabase › Edge Functions › Secrets*, crie:
   - `MERCADOPAGO_ACCESS_TOKEN`: o *Access Token* da aplicação;
   - `MERCADOPAGO_WEBHOOK_SECRET`: a assinatura secreta que aparece no passo 5;
   - `APP_URL`: o endereço do app web, por exemplo `https://seu-app.onrender.com`.

   Nunca coloque essas chaves no código, no GitHub ou no painel do app.
4. **Funções:** publique as duas. O aviso vem do Mercado Pago, sem login, por isso a segunda leva `--no-verify-jwt`:

   ```sh
   npx supabase functions deploy pagamento
   npx supabase functions deploy pagamento-aviso --no-verify-jwt
   ```

5. **Avisos:** na aplicação, em *Webhooks › Configurar notificações*, use o endereço `https://SEU-PROJETO.supabase.co/functions/v1/pagamento-aviso` e marque **Pagamentos** e **Planos e assinaturas**. Copie a assinatura secreta para o segredo do passo 3.
6. **App:** publique a versão nova. Os Termos e a Política mudaram, então todo mundo vê a tela de aceite de novo.
7. **Painel:** em *Configurações*, confira os preços e descontos de cada período e ligue **Receber pelo Mercado Pago**.

## Testar antes de abrir para os salões

- [ ] Pix mensal: pagar e ver o plano abrir. Se o ambiente de testes não simular o Pix, faça um pagamento real de valor baixo e devolva.
- [ ] Cartão em um período longo (3 meses, 6 meses ou 1 ano), com desconto.
- [ ] Assinatura no cartão: autorizar, esperar a primeira cobrança (até 1 hora) e cancelar no app.
- [ ] Devolver um pagamento no Mercado Pago e ver os dias saírem.
- [ ] Fechar a página sem pagar e escolher outro plano.

Depois troque os segredos pelas credenciais de **produção** e configure os avisos também no modo de produção.

## Bom saber

- **Preço novo** não muda assinaturas já feitas. Para mudar, a dona cancela e assina de novo.
- **Mudar o plano no painel** de quem tem assinatura vale até a próxima cobrança, que volta para o plano assinado.
- **Suspender ou apagar um salão** não cancela a assinatura: cancele também no Mercado Pago.
- **Pagamento retido:** aparece na tela do salão, no painel, quando o valor veio menor ou quando há mais pessoas que vagas no plano pago.
- **Desligar** no painel esconde o pagamento, mas as assinaturas já feitas continuam cobrando e liberando.
- **Lojas de aplicativos:** antes de publicar na Play Store ou na App Store, confira as regras de pagamento externo de cada uma.
