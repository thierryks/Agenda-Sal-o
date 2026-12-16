# Banco de dados no Supabase

O app hoje guarda tudo no próprio aparelho. Esta pasta já deixa pronto o banco para quando ele passar a usar o Supabase. O banco vai servir para várias coisas: login de verdade, os mesmos dados em vários celulares, a equipe usando junto e backup.

## O que já está pronto

- `supabase/migrations/20261216220000_init.sql`: as tabelas, as regras e a segurança.
- `supabase/migrations/20261217000000_equipe_financeiro_bloqueios.sql`: especialidades e cor das profissionais, aparência e regras da agenda nas configurações, pagamento ao concluir, despesas e bloqueios de horário.
- `supabase/seed.sql`: os mesmos dados fictícios do app, com datas contadas a partir de hoje.
- `src/data/supabase/mappers.ts`: converte as tabelas para os tipos do app e de volta.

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

## Como subir

1. Crie um projeto em https://supabase.com. A região "South America (São Paulo)" fica mais perto de você.
2. No painel, abra **SQL Editor** e rode, nesta ordem, os arquivos de `supabase/migrations/` (`20261216220000_init.sql`, depois `20261217000000_equipe_financeiro_bloqueios.sql` e por fim `20261217010000_permissoes_api.sql`).
3. Para ter os dados de exemplo, rode também `supabase/seed.sql`. Se preferir, comece vazio.
4. Em **Authentication**, crie seu usuário (e-mail e senha, ou telefone).
5. Ligue seu usuário à loja de exemplo no SQL Editor, trocando o e-mail:

   ```sql
   insert into tenant_members (tenant_id, user_id, role)
   select 'a0000000-0000-4000-8000-000000000001', id, 'owner' from auth.users where email = 'SEU_EMAIL';
   ```

   Para uma loja nova, sem os dados de exemplo, o app vai chamar `create_tenant` depois do primeiro login.
6. Em **Project Settings → API**, copie a "Project URL" e a chave "anon public".

Com a CLI do Supabase, os passos 2 e 3 viram `supabase link` e depois `supabase db push`. Para testar localmente, use `supabase db reset`, que aplica a migração e o seed.

## App ligado ao Supabase

O app já usa o projeto `kernfuritiforopstyuv` (endereço e chave pública em `src/data/supabase/config.ts`; dá para trocar com `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`).

- **Minha conta** (tela de login): entrar, criar conta e recuperar a senha com e-mail. No primeiro acesso o app pede o nome da loja e chama `create_tenant`.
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
3. **URL do site:** em *Authentication > URL Configuration*, coloque o endereço onde o app web vai ficar publicado (o link de confirmação volta para lá).

## Próximos passos

- Planos e acesso por loja, convite para profissionais da equipe entrarem com a própria conta.
- Sincronizar em tempo real entre aparelhos (Supabase Realtime) em vez de só ao abrir e ao salvar.
