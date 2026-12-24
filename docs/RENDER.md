# Publicar a versão web no Render

Assim o app fica num endereço fixo (ex.: `https://agenda-salao-jcxa.onrender.com`) e abre no navegador de qualquer celular, sem precisar do `localhost`. O plano gratuito de site estático do Render serve bem.

A configuração já está no repositório, em `render.yaml`: ela instala as dependências, gera a pasta `dist/` com `npx expo export --platform web` e faz qualquer endereço do app abrir o `index.html`.

## 1. Criar o site no Render

1. Entre em https://dashboard.render.com e crie a conta com o seu GitHub (botão "GitHub").
2. Clique em **New +** e depois em **Blueprint**.
3. Escolha o repositório **Agenda-Sal-o**. Se ele não aparecer, clique em "Configure account" e libere o repositório para o Render.
4. O Render lê o `render.yaml` e mostra o serviço `agenda-salao`. Clique em **Apply** (ou **Deploy Blueprint**).
5. Espere o build terminar (uns 3 a 5 minutos). O endereço aparece no topo da página do serviço, algo como `https://agenda-salao-jcxa.onrender.com`.

Se preferir sem Blueprint: **New + › Static Site**, escolha o repositório e preencha:

- Build Command: `npm ci && npx expo export --platform web`
- Publish Directory: `dist`
- Em **Redirects/Rewrites**, adicione: Source `/*`, Destination `/index.html`, Action `Rewrite`.
- Em **Environment**, adicione `NODE_VERSION` = `22`.

A cada `git push` na branch `main`, o Render publica a versão nova sozinho.

## 2. Ajustar o Supabase para o endereço novo

No painel do Supabase, em **Authentication › URL Configuration**:

1. **Site URL**: troque para o endereço do Render, por exemplo `https://agenda-salao-jcxa.onrender.com`. É para lá que volta o link de confirmação de e-mail.
2. **Redirect URLs**: adicione `https://agenda-salao-jcxa.onrender.com/**`. Com o `/**` no fim, valem tanto o link de confirmação de conta quanto o de "Esqueci minha senha". Pode manter `http://localhost:8081/**`, `lmbeauty://**` e `exp://**` para continuar testando no computador, no APK e no Expo Go.

Troque `agenda-salao-jcxa.onrender.com` pelo endereço que o Render mostrar para você.

## 3. Conferir

- Abra o endereço no celular, entre com a sua conta e veja se os dados aparecem.
- Teste "Esqueci minha senha": o link do e-mail precisa abrir a tela "Criar nova senha" no endereço do Render.
- No iPhone, abra o endereço no **Safari**, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**. O app ganha ícone próprio, tela de abertura e abre em tela cheia, sem a barra do navegador. No Android, use o menu do Chrome e depois **Adicionar à tela inicial** (ou **Instalar app**).
- O ícone, a tela de abertura e o nome que aparece na tela de início ficam em `public/` (`manifest.json`, `apple-touch-icon.png`, `icon-*.png`, `splash/`) e em `public/index.html`.

## Problemas comuns

- **Página em branco ou erro 404 ao recarregar em /agenda**: falta a regra de rewrite `/*` → `/index.html`.
- **Build falhou em `npm ci`**: o `package-lock.json` precisa estar no GitHub junto com o `package.json`.
- **O primeiro acesso demora**: no plano gratuito, só serviços web "dormem". Site estático abre rápido sempre.

## Link de agendamento no app do celular

Na versão web o link de agendamento usa o próprio endereço do site. No Expo Go e no APK, coloque o endereço do site do Render em `EXPO_PUBLIC_SITE_URL` (por exemplo `https://agenda-salao-jcxa.onrender.com`) no `.env` antes de gerar o app, para o botão montar o link certo.
