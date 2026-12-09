-- Etapa 3.1: separa consumo simulado do consumo real no laboratório.
-- O custo permanece uma estimativa, nunca um faturamento confirmado da OpenAI.

alter table mensagens_teste
  add column simulado boolean not null default true;

create index ix_mensagens_teste_simulado on mensagens_teste (simulado, criado_em desc);

alter table mensagens_teste
  add constraint ck_mensagens_teste_custos check (
    tokens_entrada >= 0 and tokens_saida >= 0 and custo_estimado >= 0
  );
