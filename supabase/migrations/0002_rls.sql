-- =====================================================================
-- Row Level Security
-- Leitura para a equipe interna; escrita apenas pelo backend.
-- =====================================================================

create or replace function public.fn_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfis p
    where p.auth_user_id = auth.uid() and p.ativo
  );
$$;

revoke all on function public.fn_is_staff() from public;
grant execute on function public.fn_is_staff() to authenticated;

grant usage on schema public to anon, authenticated, service_role;

do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'perfis', 'configuracoes', 'municipios_brasil', 'cidades_territorio',
    'canais_oficiais', 'feriados', 'campanhas', 'investimento_trafego',
    'produtos', 'produto_midias', 'ofertas', 'faixas_faturamento',
    'regulamentos', 'taxas', 'prompts', 'prompt_versoes', 'objecoes',
    'base_conhecimento', 'leads', 'conversas', 'mensagens',
    'oportunidades_stone', 'vendas_ton', 'followup_cadencias',
    'followup_passos', 'followup_agendamentos', 'logs_auditoria',
    'sessoes_teste', 'solicitacoes_titular'
  ]
  loop
    execute format('alter table %I enable row level security', tabela);
    execute format('alter table %I force row level security', tabela);
    execute format('drop policy if exists staff_select on %I', tabela);
    execute format(
      'create policy staff_select on %I for select to authenticated using (public.fn_is_staff())',
      tabela
    );
  end loop;
end;
$$;

alter table webhook_eventos enable row level security;
alter table eventos_integracao enable row level security;

revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
