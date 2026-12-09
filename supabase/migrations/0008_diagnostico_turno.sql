-- Etapa 3.2: diagnóstico auditável por turno do laboratório.
-- Não altera prompts, versões ativas, dados comerciais ou configurações.

alter table mensagens_teste
  add column diagnostico jsonb not null default '{}'::jsonb;

comment on column mensagens_teste.diagnostico is
  'Fatos, avaliação determinística, permissões, blocos de prompt, ferramentas, bloqueios e consumo do turno.';
