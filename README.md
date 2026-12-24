# Agenda Mágica

App de agenda e gestão para salões de beleza (cílios, unhas, cabelo, estética). Cada salão entra com a própria conta e usa o seu nome, logo e cores. Um só código em **Expo (React Native)** que roda:

- no **navegador do celular** (versão web),
- no **Expo Go** (Android e iPhone),
- como **APK** para instalar no Android (via EAS Build).


## O que já tem

- **Login**: e-mail e senha no Supabase, com criação do salão por código de ativação no primeiro acesso.
- **Início**: indicadores do dia, agenda de hoje, alertas (sinais pendentes, aguardando confirmação) e atalhos.
- **Agenda**: dia a dia, por profissional, filtros de status e **intervalos livres** (toque para marcar).
- **Novo agendamento**: só mostra horários livres, contando o **tempo de preparo**; bloqueia conflito; sinal; origem.
- **Status do atendimento**: confirmar, pedir/receber sinal, iniciar, concluir, falta, cancelar, remarcar, com **histórico de alterações**.
- **Clientes**: busca por nome ou telefone, filtros (ativas, manutenção pendente, novas, inativas), aviso de telefone duplicado, perfil com abas, **manutenção sugerida (15–20 dias)**, alergias com acesso restrito, link para WhatsApp.
- **Serviços**: cadastro e edição com preço, duração, preparo e ativo/inativo.
- **Configurações**:
  - **Perfil e loja**: seu nome, nome da loja e complemento, **logo** (da galeria).
  - **Equipe**: salão de uma pessoa só ou com equipe, profissionais com **especialidades** (lash, nail, cabelo, sobrancelha, maquiagem...) e uma cor para cada na agenda.
  - **Aparência**: modo **claro, escuro ou automático**, tamanho do texto e dos botões, 5 paletas ou cores próprias (principal, destaque e letras).
  - **Agenda**: abertura e fechamento, dias de atendimento, intervalo entre horários, tempo mínimo livre, janela de manutenção e confirmação antes de cancelar.
  - **Conta e segurança**: trocar senha.
- **Horário fixo**: almoço ou intervalo que se repete nos dias escolhidos da semana, para uma profissional ou para o studio, com liga e desliga em *Bloqueios de horário*.
- **Bloquear horário**: folga, almoço, curso ou dia inteiro, para uma profissional ou para o studio todo. Some dos horários livres.
- **Financeiro**: ao concluir, registra quanto e como a cliente pagou (Pix, dinheiro, cartão). Entradas, sinais recebidos, despesas por categoria, saldo, a receber e ticket médio por período.
- **Relatórios**: agendamentos, faturamento, cancelamentos e faltas, serviços mais feitos, por profissional, dias e horários mais cheios, clientes novas e que voltaram, como marcaram.
- **Recuperar senha**: na conta on-line, por link no e-mail (abre a tela "Criar nova senha").
- **Planos e equipe**: o salão é ativado com um **código de ativação** (plano Individual ou Equipe, número de pessoas e validade). A dona convida a equipe por e-mail e escolhe o que cada pessoa vê na agenda e no financeiro. Aviso 7 dias antes de vencer e bloqueio quando vence.
- **Pagamento pelo app** (opcional): Pix ou cartão pelo Mercado Pago, por 1 mês, 3 meses, 6 meses ou 1 ano, com descontos por período e liberação automática. Liga no painel do administrador. Veja [docs/PAGAMENTOS.md](docs/PAGAMENTOS.md).
- **Mensagens de WhatsApp**: no horário, botões que abrem o WhatsApp da cliente com o texto pronto (horário marcado, pedir confirmação, lembrete, pedir sinal com a chave Pix, pagamento recebido). Em *Mais › Lembretes no WhatsApp*, a lista de amanhã ou de hoje para mandar em sequência. Os textos são editáveis em *Configurações › Mensagens de WhatsApp*. Sem API paga: você confere e toca em enviar.
- **Agendamento pelo link**: a dona liga em Configurações › Agendamento pelo link e manda o link no WhatsApp. A cliente escolhe serviço, profissional, dia e horário livre, sem login, e o horário entra na agenda (aguardando confirmação ou já confirmado). O app avisa a dona quando chega um horário novo.
- **Painel do administrador**: para o dono do sistema gerar códigos, mandar pelo WhatsApp e gerenciar cada salão: renovar, mudar plano e vagas, suspender e reativar, com histórico. Na aba Configurações: preços, contato, teste grátis e uma demonstração. Veja [docs/SUPABASE.md](docs/SUPABASE.md#planos-e-códigos-de-ativação).
- Os dados ficam **no servidor (Supabase)**, com uma cópia no aparelho para abrir rápido.

Em breve: fotos/anamnese.

## Banco de dados (Supabase)

O esquema do banco já está pronto em `supabase/` (tabelas, segurança por loja, sem horário duplo, histórico automático). Passo a passo em [docs/SUPABASE.md](docs/SUPABASE.md).

## Rodar no computador

Precisa do Node.js 20 ou mais novo.

```bash
npm install
npx expo start
```

- **Celular com Expo Go**: instale o app Expo Go, conecte o celular na mesma rede Wi-Fi e leia o QR code que aparece no terminal.
- **Navegador**: aperte `w` no terminal (ou rode `npm run web`). Para abrir no navegador do celular, use o endereço da rede que o Expo mostra.

## Publicar a versão web

```bash
npm run build:web   # gera a pasta dist/
```

A pasta `dist/` é um site estático. O jeito mais simples é o **Render**, que já tem a configuração pronta em `render.yaml`: passo a passo em [docs/RENDER.md](docs/RENDER.md). Também funciona em Netlify, Vercel ou EAS Hosting, desde que o servidor devolva `index.html` em qualquer caminho (é um app de página única).

## Gerar o APK

1. Crie uma conta grátis em https://expo.dev.
2. No terminal: `npx eas-cli@latest login`
3. Primeira vez: `npx eas-cli@latest build:configure` (aceite o Android).
4. Gere o APK: `npm run apk` (perfil `preview` do `eas.json`).
5. Ao terminar, o EAS mostra um link e um QR code para baixar e instalar o APK no celular.

Para a Play Store, use `npx eas-cli@latest build -p android --profile production` (gera AAB).

## Estrutura

```
src/app/            telas (Expo Router: cada arquivo é uma rota)
  (tabs)/           Início, Agenda, Clientes, Serviços, Mais
  agendamento/      novo e detalhe
  cliente/          perfil, novo, editar
  servico/[id].tsx  novo/editar serviço
src/components/     componentes de interface
src/data/           dados de exemplo (seed) e camada de dados (store)
src/lib/            regras de negócio, formatação, tema, tipos
src/data/supabase/  conversão entre o app e as tabelas do Supabase
supabase/           migração SQL e dados de exemplo
```

A camada `src/data/store.tsx` concentra todas as leituras e gravações. Para ligar a um backend depois, basta trocar a implementação dela.

## Verificações

```bash
npm run typecheck
npm run lint
```
