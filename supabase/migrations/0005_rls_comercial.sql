-- RLS das tabelas criadas na Etapa 2. A escrita continua exclusiva do backend;
-- a equipe autenticada recebe somente leitura, como nas demais tabelas.
do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'classificacoes_comerciais', 'intencoes_lead', 'transicoes_funil',
    'acoes_comerciais_pendentes', 'taxas_snapshots'
  ]
  loop
    execute format('alter table %I enable row level security', tabela);
    execute format('alter table %I force row level security', tabela);
    execute format('drop policy if exists staff_select on %I', tabela);
    execute format(
      'create policy staff_select on %I for select to authenticated using (public.fn_is_staff())',
      tabela
    );
    execute format('revoke insert, update, delete on table %I from anon, authenticated', tabela);
    execute format('grant select on table %I to authenticated', tabela);
    execute format('grant all on table %I to service_role', tabela);
  end loop;
end;
$$;
