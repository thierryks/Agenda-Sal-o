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
2. No painel, abra **SQL Editor** e rode, nesta ordem, os arquivos de `supabase/migrations/` (primeiro o `20261216220000_init.sql`, depois o `20261217000000_equipe_financeiro_bloqueios.sql`).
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

## Próximo passo no app

1. Instalar o cliente: `npx expo install @supabase/supabase-js`.
2. Criar o arquivo `.env` com `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`. A chave anon pode ficar no app, porque quem protege os dados é o RLS. Não coloque a chave `service_role` no app.
3. Trocar o login de demonstração pelo `supabase.auth`.
4. Fazer `src/data/store.tsx` ler e gravar no Supabase usando os mappers. As telas não precisam mudar, porque todas já usam `useDb()`.
