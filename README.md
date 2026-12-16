# Agenda Letícia Mariana Beauty

App de agenda e gestão para studio de extensão de cílios. Um só código em **Expo (React Native)** que roda:

- no **navegador do celular** (versão web),
- no **Expo Go** (Android e iPhone),
- como **APK** para instalar no Android (via EAS Build).

> Ambiente de demonstração: clientes, horários e valores são fictícios.
> Acesso demo: telefone **(21) 90000-0000**, senha **cilios2026** (tem um botão "Preencher acesso demo" no login).

## O que já tem

- **Login** com telefone e senha (conta demo, sem servidor ainda).
- **Início**: indicadores do dia, agenda de hoje, alertas (sinais pendentes, aguardando confirmação) e atalhos.
- **Agenda**: dia a dia, por profissional, filtros de status e **intervalos livres** (toque para marcar).
- **Novo agendamento**: só mostra horários livres, contando o **tempo de preparo**; bloqueia conflito; sinal; origem.
- **Status do atendimento**: confirmar, pedir/receber sinal, iniciar, concluir, falta, cancelar, remarcar, com **histórico de alterações**.
- **Clientes**: busca por nome ou telefone, filtros (ativas, manutenção pendente, novas, inativas), aviso de telefone duplicado, perfil com abas, **manutenção sugerida (15–20 dias)**, alergias com acesso restrito, link para WhatsApp.
- **Serviços**: cadastro e edição com preço, duração, preparo e ativo/inativo.
- **Configurações**: seu nome, nome da loja e complemento, **logo** (da galeria) e **cores do app** (5 paletas prontas ou uma cor principal própria).
- Os dados ficam **salvos no aparelho** (AsyncStorage / localStorage no navegador). Em "Mais" dá para restaurar os dados de exemplo.

Em breve: financeiro, relatórios, horário e equipe, bloquear horário, recuperar senha, fotos/anamnese, login real com Supabase.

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

A pasta `dist/` é um site estático: pode ir para Netlify, Vercel, GitHub Pages ou EAS Hosting (`npx eas-cli@latest deploy`). Configure o servidor para devolver `index.html` em qualquer caminho (é um app de página única).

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
