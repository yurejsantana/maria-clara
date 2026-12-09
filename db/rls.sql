-- =====================================================================
-- Row Level Security — Maria Clara
-- Regra geral: a equipe interna lê pelo papel authenticated; toda escrita
-- passa pelo backend com service_role (que ignora RLS). O frontend não
-- acessa tabelas diretamente.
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

do $$
declare
  t text;
begin
  foreach t in array array[
    'perfis', 'configuracoes', 'cidades_territorio', 'canais_oficiais', 'feriados',
    'campanhas', 'investimento_trafego', 'produtos', 'produto_midias', 'ofertas',
    'faixas_faturamento', 'regulamentos', 'taxas', 'prompts', 'prompt_versoes',
    'objecoes', 'base_conhecimento', 'leads', 'conversas', 'mensagens',
    'oportunidades_stone', 'vendas_ton', 'followup_cadencias', 'followup_passos',
    'followup_agendamentos', 'logs_auditoria', 'sessoes_teste', 'solicitacoes_titular'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists staff_select on %I', t);
    execute format(
      'create policy staff_select on %I for select to authenticated using (public.fn_is_staff())',
      t
    );
  end loop;
end;
$$;

-- Tabelas técnicas ficam fora do acesso do frontend.
alter table webhook_eventos enable row level security;
alter table eventos_integracao enable row level security;

-- Nenhuma política de insert/update/delete para anon ou authenticated:
-- a escrita ocorre exclusivamente pelo backend (service_role).
revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
