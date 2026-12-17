-- Etapa 6: mensagens de WhatsApp para as clientes.
-- O app abre o WhatsApp com o texto pronto; aqui ficam os textos que a loja editou
-- (vazio = texto padrão do app) e a chave Pix usada na mensagem de pedir sinal.
alter table tenant_settings
  add column message_templates jsonb not null default '{}'::jsonb,
  add column pix_key text not null default '' check (length(pix_key) <= 140);
