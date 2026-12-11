-- Etapa 3.5: administração de canais, mídias no laboratório e motor de homologação.
-- Migration estritamente aditiva. Nenhum canal existente é ativado ou validado
-- automaticamente; o 0800 pendente deve ser cadastrado pela interface como inativo.

alter type tipo_canal add value if not exists 'contratacao';
alter type tipo_canal add value if not exists 'atendimento';
alter type tipo_canal add value if not exists 'encaminhamento';

alter table canais_oficiais
  add column if not exists finalidade text,
  add column if not exists contextos jsonb not null default '[]'::jsonb,
  add column if not exists prioridade int not null default 100;

create index if not exists ix_canais_oficiais_contexto
  on canais_oficiais (marca, ativo, prioridade);

create table if not exists canais_oficiais_historico (
  id uuid primary key default gen_random_uuid(),
  canal_id uuid references canais_oficiais (id) on delete set null,
  acao text not null check (acao in ('criacao', 'atualizacao', 'ativacao', 'inativacao', 'exclusao')),
  antes jsonb,
  depois jsonb,
  ator_id uuid references perfis (id),
  criado_em timestamptz not null default now()
);

create index if not exists ix_canais_historico_canal
  on canais_oficiais_historico (canal_id, criado_em desc);

-- Contato informado pela operação, ainda pendente de confirmação administrativa.
-- Fica inativo e sem data de validação para nunca ser usado pela IA por engano.
insert into canais_oficiais (marca, tipo, rotulo, telefone, validado_em, ativo, finalidade, contextos, prioridade)
select 'stone', 'backoffice', 'Stone fora do território (0800 pendente)',
  '0800 326 0506', null, false, 'encaminhamento', '["fora_territorio"]'::jsonb, 10
where not exists (
  select 1 from canais_oficiais
  where marca = 'stone' and telefone = '0800 326 0506'
);

alter table mensagens_teste
  add column if not exists midias jsonb not null default '[]'::jsonb;

create table if not exists homologacao_execucoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  modalidade text not null check (modalidade in ('rapido', 'intermediario', 'completo', 'personalizado')),
  status text not null default 'pendente'
    check (status in ('pendente', 'em_andamento', 'pausada', 'cancelada', 'concluida', 'erro')),
  configuracao jsonb not null,
  resumo jsonb not null default '{}'::jsonb,
  total_cenarios int not null default 0 check (total_cenarios >= 0),
  executados int not null default 0 check (executados >= 0),
  aprovados int not null default 0 check (aprovados >= 0),
  reprovados int not null default 0 check (reprovados >= 0),
  inconclusivos int not null default 0 check (inconclusivos >= 0),
  erros int not null default 0 check (erros >= 0),
  tokens_entrada bigint not null default 0,
  tokens_saida bigint not null default 0,
  custo_estimado numeric(12, 6) not null default 0,
  iniciado_em timestamptz,
  concluido_em timestamptz,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists ix_homologacao_execucoes_status
  on homologacao_execucoes (status, criado_em desc);

create table if not exists homologacao_resultados (
  id uuid primary key default gen_random_uuid(),
  execucao_id uuid not null references homologacao_execucoes (id) on delete cascade,
  cenario_id text not null,
  categoria text not null,
  repeticao int not null default 1 check (repeticao >= 1),
  status text not null default 'pendente'
    check (status in ('pendente', 'em_andamento', 'aprovado', 'reprovado', 'inconclusivo',
      'nao_executado', 'erro_infraestrutura', 'erro_avaliador', 'cancelado')),
  nota numeric(4, 2) check (nota is null or (nota >= 0 and nota <= 10)),
  aprovado boolean,
  conversa jsonb not null default '[]'::jsonb,
  ferramentas jsonb not null default '[]'::jsonb,
  determinismo jsonb not null default '{}'::jsonb,
  auditoria jsonb not null default '{}'::jsonb,
  diagnostico jsonb not null default '{}'::jsonb,
  tokens_entrada bigint not null default 0,
  tokens_saida bigint not null default 0,
  custo_estimado numeric(12, 6) not null default 0,
  erro text,
  iniciado_em timestamptz,
  concluido_em timestamptz,
  unique (execucao_id, cenario_id, repeticao)
);

create index if not exists ix_homologacao_resultados_execucao
  on homologacao_resultados (execucao_id, status);

alter table canais_oficiais_historico enable row level security;
alter table canais_oficiais_historico force row level security;
alter table homologacao_execucoes enable row level security;
alter table homologacao_execucoes force row level security;
alter table homologacao_resultados enable row level security;
alter table homologacao_resultados force row level security;

drop policy if exists staff_select on canais_oficiais_historico;
create policy staff_select on canais_oficiais_historico
  for select to authenticated using (public.fn_is_staff());
drop policy if exists staff_select on homologacao_execucoes;
create policy staff_select on homologacao_execucoes
  for select to authenticated using (public.fn_is_staff());
drop policy if exists staff_select on homologacao_resultados;
create policy staff_select on homologacao_resultados
  for select to authenticated using (public.fn_is_staff());

revoke insert, update, delete on canais_oficiais_historico, homologacao_execucoes,
  homologacao_resultados from anon, authenticated;
grant select on canais_oficiais_historico, homologacao_execucoes,
  homologacao_resultados to authenticated;
grant all on canais_oficiais_historico, homologacao_execucoes,
  homologacao_resultados to service_role;
