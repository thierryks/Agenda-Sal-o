# Banco de dados no Supabase

O app hoje guarda tudo no próprio aparelho. Esta pasta já deixa pronto o banco para quando ele passar a usar o Supabase. O banco vai servir para várias coisas: login de verdade, os mesmos dados em vários celulares, a equipe usando junto e backup.

## O que já está pronto

- `supabase/migrations/20261216220000_init.sql`: as tabelas, as regras e a segurança.
- `supabase/migrations/20261217000000_equipe_financeiro_bloqueios.sql`: especialidades e cor das profissionais, aparência e regras da agenda nas configurações, pagamento ao concluir, despesas e bloqueios de horário.
- `supabase/migrations/20261217010000_permissoes_api.sql`: libera as tabelas para quem está logado (o Supabase novo não libera sozinho).
- `supabase/migrations/20261217020000_planos_equipe_permissoes.sql`: planos (individual e equipe), login próprio para cada pessoa da equipe por convite de e-mail, e permissões de agenda e financeiro.
- `supabase/migrations/20261217030000_codigos_ativacao.sql`: códigos de ativação e o painel do administrador.
- `supabase/migrations/20261217040000_mensagens_whatsapp.sql`: textos das mensagens de WhatsApp e chave Pix da loja.
- `supabase/migrations/20261217050000_horarios_fixos.sql`: horários fixos que se repetem toda semana (almoço etc.), com liga e desliga. O banco recusa marcar em cima deles.
- `supabase/migrations/20261217054500_seguranca.sql`: revisão de segurança. Equipe só entra por convite (sem burlar vagas), nada aponta para dados de outro salão, convite só com e-mail confirmado, plano vencido não grava nada pela API, salão novo só com código e ninguém lista as logos dos outros.
- `supabase/seed.sql`: os mesmos dados fictícios do app, com datas contadas a partir de hoje.
- `src/data/supabase/mappers.ts`: converte as tabelas para os tipos do app e de volta.
- `supabase/migrations/20261217060000_admin_gerenciar_saloes.sql`: o administrador renova, muda plano e vagas, suspende e reativa cada salão direto no painel, com histórico. Rode depois de todas as anteriores.
- `supabase/migrations/20261217070000_config_e_teste_gratis.sql`: aba Configurações do painel (preços dos planos, seu contato e como pagar) e teste grátis sem código, por um tempo que você escolhe. Rode depois da 060000.
- `supabase/migrations/20261217080000_agendamento_pelo_link.sql`: link de agendamento de cada salão. A cliente abre o link (sem login), vê só serviços e horários livres e marca; o horário cai na agenda. Rode depois da 070000.
- `supabase/migrations/20261217090000_revisao_seguranca_2.sql`: segunda revisão de segurança. Só a dona cria e muda serviços e preços, visitante sem login só chama as funções do link, e o link aceita no máximo 10 marcações por hora e 40 por dia em cada salão. Rode por último.
- `supabase/migrations/20261222000000_ia_uso.sql`: limite diário da inteligência artificial (por salão e no total). Rode depois da `20261219000000_revisao_seguranca_3.sql`.
- `supabase/migrations/20261223000000_correcoes_revisao.sql`: correções da revisão geral. Cada profissional vê só as clientes que atende (a dona pode liberar todas), limite do link por conexão, fuso horário do salão, data do sinal, novas categorias de serviço e a versão dos dados, que mantém os aparelhos em dia. Rode antes de publicar a versão do app que usa ela.
- `supabase/migrations/20261223010000_valores_e_vagas.sql`: quem não vê o financeiro deixa de receber os valores (o app lê a agenda pela função `visible_appointments`), não marca com outro preço e não muda o que já foi recebido. Convites não passam mais das vagas do plano. Rode depois da `20261223000000`.
- `supabase/migrations/20261223020000_fecha_leitura_dos_valores.sql`: fecha a leitura direta dos valores na tabela. **Só rode depois de publicar o app novo** (veja abaixo).
- `supabase/functions/gerar-legenda`: função que escreve a legenda dos posts com o Google Gemini (veja "Legenda dos posts com IA").

O esquema foi testado num Postgres 16. A migração e o seed rodam sem erro. Um horário sobreposto é recusado. Quem é de outra loja não vê nada, e o histórico de status é gravado sozinho.

### Tabelas

| Tabela | Para quê |
|---|---|
| `tenants` | Cada loja ou studio. |
| `tenant_members` | Quem tem acesso a cada loja: a dona (`owner`) ou a equipe (`staff`). |
| `profiles` | O nome da pessoa logada. |
| `tenant_settings` | Nome da loja, complemento, paleta, cor própria, logo, horário de funcionamento e regras de manutenção. |
| `professionals` | As profissionais que atendem. |
| `services` | Os serviços, com preço em centavos, duração e preparo. |
| `clients` | As clientes. |
| `client_sensitive_notes` | Alergias e sensibilidades, separadas do resto do cadastro. |
| `appointments` | Os agendamentos. O fim (`end_at`) já inclui o tempo de preparo. |
| `appointment_status_history` | O histórico de status, preenchido por um gatilho do banco. |
| `time_blocks` | Bloqueios de horário (folga, almoço, curso). Sem profissional vale para o studio todo. |
| `expenses` | Despesas do financeiro, em centavos, por categoria. |

### Regras que o próprio banco garante

- **Sem horário duplo:** dois agendamentos ativos da mesma profissional não podem se sobrepor (`appointments_no_overlap`). Cancelados, faltas e remarcados não contam. Se o app tentar, o erro vem com o código `23P01`. O mesmo código aparece ao tentar marcar dentro de um bloqueio de horário.
- **Cada loja só vê o que é seu:** todas as tabelas têm RLS (segurança por linha), e quem não é membro da loja não lê nem grava nada.
- **Só a dona muda certas coisas:** as configurações e a equipe. Apagar cliente ou serviço também é só com a dona, e o app desativa em vez de apagar.
- **Logo:** o arquivo vai no bucket público `logos`, no caminho `<id da loja>/logo.jpg`. Só a dona pode enviar ou trocar.
- **Nova loja:** a função `create_tenant(nome_da_loja, nome_da_dona)` cria a loja, as configurações e a profissional, e coloca a pessoa como dona.

## Como publicar a correção dos valores e das vagas

A ordem importa. Não use `supabase db push` aqui: ele rodaria as duas migrações de uma vez.

1. No **SQL Editor**, rode `20261223010000_valores_e_vagas.sql`. O app que está no ar continua funcionando.
2. Publique o app novo. Se houver app instalado no celular (Android ou iPhone), ele também precisa ser atualizado.
3. Entre no app como dona e confira se a agenda e o financeiro abrem com os valores.
4. No **SQL Editor**, rode `20261223020000_fecha_leitura_dos_valores.sql`. Até aqui, uma pessoa da equipe ainda consegue ler os valores chamando a API direto.
5. Abra o app de novo e confira a agenda. Quem ainda estiver com a versão antiga aberta precisa recarregar a página.

Se algo der errado no passo 4, `grant select on appointments to authenticated;` volta como estava antes dele.

O que cada permissão mostra: "Não vê o financeiro" não recebe preço nem valor recebido. Nos horários em que a pessoa pode mexer, ela vê o sinal e a forma de pagamento, porque é ela quem cobra e registra. A tabela de preços dos serviços continua visível para toda a equipe.

Coluna nova em `appointments` precisa de `grant select (coluna) on appointments to authenticated`. Se for valor em dinheiro, não libere a coluna: esconda em `visible_appointments`.

## Como subir

1. Crie um projeto em https://supabase.com. A região "South America (São Paulo)" fica mais perto de você.
2. No painel, abra **SQL Editor** e rode, nesta ordem, os arquivos de `supabase/migrations/` (`20261216220000_init.sql`, depois `20261217000000_equipe_financeiro_bloqueios.sql` `20261217010000_permissoes_api.sql`, `20261217020000_planos_equipe_permissoes.sql`, `20261217030000_codigos_ativacao.sql`, `20261217040000_mensagens_whatsapp.sql` `20261217050000_horarios_fixos.sql` e por fim `20261217054500_seguranca.sql`). Rode cada arquivo uma vez só.
3. Para ter os dados de exemplo, rode também `supabase/seed.sql`. Se preferir, comece vazio.
4. Em **Authentication**, crie seu usuário (e-mail e senha, ou telefone).
5. Ligue seu usuário à loja de exemplo no SQL Editor, trocando o e-mail:

   ```sql
   insert into tenant_members (tenant_id, user_id, role)
   select 'a0000000-0000-4000-8000-000000000001', id, 'owner' from auth.users where email = 'SEU_EMAIL';
   ```

   Para uma loja nova, sem os dados de exemplo, o app pede um código de ativação depois do primeiro login (veja abaixo).
6. Em **Project Settings → API**, copie a "Project URL" e a chave "anon public".

Com a CLI do Supabase, os passos 2 e 3 viram `supabase link` e depois `supabase db push`. Para testar localmente, use `supabase db reset`, que aplica a migração e o seed.

## App ligado ao Supabase

O app já usa o projeto `kernfuritiforopstyuv` (endereço e chave pública em `src/data/supabase/config.ts`; dá para trocar com `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`).

- **Minha conta** (tela de login): entrar, criar conta e recuperar a senha com e-mail. No primeiro acesso o app pede o código de ativação e o nome da loja (`create_tenant_with_code`) e depois mostra o passo a passo (logo, cores, agenda e equipe).
- Tudo o que a pessoa faz é salvo na hora no servidor (`src/data/supabase/remote.ts`). Se o servidor recusar (por exemplo, outro aparelho ocupou o horário), aparece um aviso no topo e o app recarrega os dados do servidor.
- O app guarda uma cópia no aparelho para abrir rápido; os dados de verdade são os do servidor.
- **Demonstração** continua funcionando sem servidor, com os dados fictícios.

### Ajustes no painel do Supabase

1. **Recuperar senha pelo link:** o app usa o e-mail padrão do Supabase (não precisa mexer no modelo). Em *Authentication > URL Configuration > Redirect URLs*, adicione os endereços para onde o link volta:
   - o endereço do app web seguido de `/nova-senha` (ex.: `https://seu-site.com/nova-senha`; para testar no computador, `http://localhost:8081/nova-senha`);
   - `lmbeauty://nova-senha` (app instalado, APK);
   - `exp://**` (Expo Go, durante os testes).
   Se o endereço não estiver na lista, o link abre o "Site URL" e a troca de senha não aparece.
2. **Confirmação de e-mail:** por padrão o Supabase manda um link para confirmar a conta antes do primeiro acesso. Para testar mais rápido, dá para desligar em *Authentication > Sign In / Providers > Email > Confirm email*.
3. **URL do site e link de confirmação de conta:** em *Authentication > URL Configuration*, coloque no **Site URL** o endereço onde o app web está publicado (ex.: o do Render). O app pede para o link de confirmação voltar para `<endereço>/login?confirmado=1`, que mostra "E-mail confirmado". Para isso funcionar, o endereço precisa estar em **Redirect URLs**. O jeito mais simples é adicionar com `/**` no fim, que cobre a confirmação e a nova senha:
   - `https://seu-app.onrender.com/**`
   - `http://localhost:8081/**` (testes no computador)
   - `lmbeauty://**` e `exp://**` (APK e Expo Go)
   Se o endereço não estiver na lista, o Supabase usa o Site URL. Se o Site URL ainda for `localhost`, o link chega apontando para `localhost`.

## Planos e códigos de ativação

Não há pagamento dentro do app. A cliente paga por fora (Pix, transferência) e você manda um código.

1. **Vire administrador** uma vez só. Crie sua conta no app e rode no SQL Editor, com o seu e-mail:

   ```sql
   insert into app_admins (user_id) select id from auth.users where email = 'SEU_EMAIL';
   ```

   Saia e entre de novo. Aparece o **Painel do administrador** (em Mais, ou direto depois de entrar se você ainda não tem salão).
2. **Gere o código** no painel: plano (Individual ou Equipe com o número de pessoas), validade (1, 3, 6 ou 12 meses) e um lembrete de para quem é. O botão do WhatsApp já monta a mensagem.
3. **A cliente cria a conta** no app e digita o código na tela "Crie a sua loja". O plano, as vagas e a validade vêm do código. Cada código vale para um salão e só funciona uma vez.
4. **Equipe:** a dona convida as outras pessoas por e-mail em *Configurações › Acessos e permissões*, até o limite de vagas. Quem foi convidada cria a conta com o mesmo e-mail e entra direto no salão. A dona escolhe, para cada uma, se vê só a própria agenda, a da equipe ou se também marca para as outras, e se vê o financeiro (nada, só o que ela atendeu, ou tudo).
5. **Renovar ou aumentar vagas:** gere outro código. A dona ativa em *Configurações › Plano*. A validade soma com os dias que ainda faltam. A opção "Só vagas" muda o número de pessoas sem mexer na data.
6. **Vencimento:** 7 dias antes, a dona vê um aviso no topo do app. Depois que vence, o app mostra só a tela para digitar um novo código (os dados ficam guardados). No painel, a aba **Salões** mostra quem está vencido ou perto de vencer.
7. **Gerenciar um salão sem código novo:** na aba **Salões**, toque no salão. Dá para renovar (+1, 3, 6 ou 12 meses, somando com o que falta), mudar o plano e o número de pessoas (nunca abaixo de quem já tem acesso), suspender com um motivo e reativar. Salão suspenso fica travado na tela do plano, também no servidor, e os dados continuam guardados. Embaixo aparece o histórico: códigos ativados, renovações, mudanças de plano e suspensões. Precisa da migração `20261217060000_admin_gerenciar_saloes.sql`.
8. **Configurações do painel:** na aba **Configurações** você muda os preços que aparecem no app, coloca seu nome, WhatsApp e como pagar (aparecem para a dona quando o plano ou o teste acaba), liga ou desliga o **teste grátis** e escolhe quantos dias e qual plano ele libera. Cada e-mail ganha um teste só. Quando a dona digita um código pago, o salão continua o mesmo, com tudo o que ela cadastrou. Lá também tem o botão **Abrir demonstração**, com um salão de exemplo que não salva nada. Precisa da migração `20261217070000_config_e_teste_gratis.sql`.

O plano, as vagas e a validade só mudam por código: o banco recusa qualquer outra alteração. Os preços de referência mostrados no app ficam em `src/lib/plans.ts`.

O bloqueio por vencimento é feito pelo app. Os dados de um salão vencido continuam protegidos pelas regras de cada loja, mas não são apagados.

## Legenda dos posts com IA (Google Gemini)

A tela *Mais › Posts para Instagram* monta a imagem no próprio aparelho. As fotos não vão para o servidor. Só o botão **Gerar com IA** usa a internet: ele chama a função `gerar-legenda`, que guarda a chave do Gemini longe do app.

1. Crie a chave em https://aistudio.google.com/apikey (o plano grátis não pede cartão).
2. No Supabase, em *Edge Functions › Secrets*, crie o segredo `GEMINI_API_KEY` com essa chave. Não coloque a chave no código nem no GitHub.
3. Publique a função: `npx supabase functions deploy gerar-legenda`.

- **Modelo:** `gemini-3.5-flash-lite`, nas legendas e no chat de suporte. Para trocar nos dois, crie o segredo `GEMINI_MODEL` com o nome de outro modelo Gemini 3 ou mais novo.
- **Limites por dia:** 10 legendas por salão e 90 somando todos, e o mesmo para o chat de suporte: no máximo 180 pedidos por dia. O limite grátis do Google vale para o projeto inteiro, não é publicado e aparece no AI Studio. Para mudar os nossos, altere a função `ai_limits` no banco.
- **Privacidade:** vão para o Google só o nome do salão e os textos do post. O nome da aniversariante é trocado por `[NOME]` antes de sair do app. No plano grátis, o Google pode usar os textos para melhorar os produtos dele, e pessoas podem lê-los; no plano pago, não. A Política de Privacidade (`src/lib/legal.ts`) diz isso: se mudar de plano, atualize lá.
- Sem a chave, ou quando o limite acaba, a tela continua funcionando com uma legenda pronta que a dona pode editar.

## Chat de suporte com IA

Em **Mais › Ajuda e suporte** o salão tira dúvidas. O app tenta responder nesta ordem, para gastar o mínimo:

1. **Resposta pronta**, na hora e de graça, com os textos de `supabase/functions/suporte/ajuda.ts`. Ao mudar uma tela do app, confira esses textos.
2. **IA (Google Gemini)**, só quando nenhuma resposta pronta serve: 10 perguntas por salão por dia e 90 no total. Vai para a IA só a pergunta, a última troca de mensagens e os assuntos parecidos, nunca os dados do salão.
3. **WhatsApp do suporte**, com o número da aba **Configurações** do painel. Pagamento e código vão direto para lá.

Para ligar a IA:

1. Rode a migração `20261222000000_ia_uso.sql` (limite por dia, usada também pelas legendas dos posts).
2. Crie a chave em https://aistudio.google.com/apikey e guarde em **Edge Functions › Secrets** com o nome `GEMINI_API_KEY`. Nunca coloque a chave no código.
3. Publique a função: `supabase functions deploy suporte`.

Sem esses passos, as respostas prontas e o WhatsApp funcionam normalmente.

## Registro de segurança e código de ativação

A migração `20261224000000_registro_de_seguranca.sql` cria:

- **Registro de segurança** (painel › Segurança): entradas na conta do administrador, anotadas pelo próprio login do Supabase, e ações do painel. Guarda 6 meses. Quando alguém entra em outro aparelho, o app avisa em qualquer tela.
- **Limite do código de ativação:** 8 erros por hora por conta e 20 por conexão. O app usa `activate_code` e `create_store_with_code`; as funções antigas só pedem para atualizar o app.

Rode a migração logo antes de publicar o app novo. Entre as duas coisas, quem digitar um código no app antigo vê um pedido para fechar e abrir de novo.

Os endereços que o site pode usar ficam na `Content-Security-Policy` do `render.yaml`. Se trocar o projeto do Supabase ou incluir outro serviço, atualize lá também.

## Próximos passos

- Sincronizar em tempo real entre aparelhos (Supabase Realtime) em vez de só ao abrir e ao salvar.

## Testes

- `npm test`: regras do app (financeiro, agenda, o que é gravado).
- `PGHOST=localhost PGUSER=postgres npm run test:banco`: cria um banco de teste num Postgres 16 local, roda todas as migrações e confere permissões, limites e separação entre salões. Nunca use com o banco de produção.
