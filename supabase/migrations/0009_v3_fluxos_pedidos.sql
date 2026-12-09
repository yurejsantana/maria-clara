-- Etapa 3.4 (V3): conjuntos de prompt, condições por fluxo, pedidos diretos
-- simulados, reservas transacionais, evidências de pagamento e follow-up.
-- Migration aditiva: não altera nem remove dados das etapas anteriores.

create table conjuntos_prompt (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nome text not null,
  descricao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table conjuntos_prompt_versoes (
  id uuid primary key default gen_random_uuid(),
  conjunto_id uuid not null references conjuntos_prompt (id) on delete cascade,
  versao int not null check (versao >= 1),
  blocos jsonb not null,
  publicado boolean not null default false,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  publicado_em timestamptz,
  unique (conjunto_id, versao)
);

create index ix_conjuntos_versoes_conjunto on conjuntos_prompt_versoes (conjunto_id, versao desc);

alter table sessoes_teste
  add column conjunto_versao_id uuid references conjuntos_prompt_versoes (id) on delete set null;

insert into conjuntos_prompt (codigo, nome, descricao) values
  ('v2_legado', 'V2 — blocos por prompt', 'Conjunto legado composto pelos prompts ativos por nome.'),
  ('v3_comercial', 'V3 — inteligência comercial', 'Candidato à homologação; não publicado automaticamente.')
on conflict (codigo) do nothing;

-- Condições comerciais por fluxo, versionadas e auditáveis. Não há preços
-- semeados aqui: valores de teste são fixtures explicitamente simuladas.
create table condicoes_fluxo (
  id uuid primary key default gen_random_uuid(),
  codigo text not null check (codigo in ('ton_convencional', 'ton_pronta_entrega')),
  versao int not null check (versao >= 1),
  produto_id uuid references produtos (id),
  valor_tabela numeric(10, 2) check (valor_tabela is null or valor_tabela >= 0),
  desconto_percentual numeric(5, 2) not null default 0 check (desconto_percentual between 0 and 100),
  parcelas_max int not null default 12 check (parcelas_max between 1 and 24),
  juros_percentual numeric(5, 2) not null default 0 check (juros_percentual >= 0),
  frete_gratis boolean not null default false,
  prazo_min_dias int check (prazo_min_dias is null or prazo_min_dias >= 0),
  prazo_max_dias int check (prazo_max_dias is null or prazo_max_dias >= prazo_min_dias),
  link_contratacao text,
  link_cartao text,
  pix_chave_mascarada text,
  pix_beneficiario text,
  estoque int not null default 0 check (estoque >= 0),
  territorio jsonb not null default '[]'::jsonb,
  aplicativos jsonb not null default '{}'::jsonb,
  canais jsonb not null default '{}'::jsonb,
  simulacao boolean not null default true,
  publicada boolean not null default false,
  vigencia_inicio date not null default current_date,
  vigencia_fim date,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  publicado_em timestamptz,
  unique (codigo, versao)
);

create index ix_condicoes_fluxo_publicada on condicoes_fluxo (codigo, publicada, versao desc);

-- Estoque por produto, com reserva transacional. O estoque nunca fica negativo.
create table estoque_produtos (
  produto_id uuid primary key references produtos (id) on delete restrict,
  quantidade int not null default 0 check (quantidade >= 0),
  reservado int not null default 0 check (reservado >= 0 and reservado <= quantidade),
  atualizado_em timestamptz not null default now()
);

create table pedidos_diretos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete restrict,
  sessao_teste_id uuid references sessoes_teste (id) on delete set null,
  produto_id uuid not null references produtos (id) on delete restrict,
  condicao_id uuid references condicoes_fluxo (id) on delete restrict,
  status text not null default 'rascunho' check (status in (
    'rascunho', 'dados_confirmados', 'aguardando_pagamento', 'comprovante_recebido',
    'validacao_pendente', 'pago_confirmado', 'encaminhado_logistica', 'entregue', 'cancelado', 'revisao'
  )),
  nome_completo text not null,
  cpf_hash text not null,
  cpf_mascarado text not null,
  endereco jsonb not null default '{}'::jsonb,
  cep text,
  referencia text,
  valor_tabela numeric(10, 2) not null check (valor_tabela >= 0),
  desconto_percentual numeric(5, 2) not null default 0 check (desconto_percentual = 0),
  parcelas int not null default 1 check (parcelas between 1 and 12),
  total numeric(10, 2) not null check (total >= 0),
  frete numeric(10, 2) not null default 0 check (frete >= 0),
  prazo_min_dias int,
  prazo_max_dias int,
  meio_pagamento text not null check (meio_pagamento in ('pix', 'cartao')),
  idempotency_key text not null unique,
  reserva_expira_em timestamptz,
  dados_confirmados_em timestamptz,
  pagamento_confirmado_em timestamptz,
  encaminhado_em timestamptz,
  simulado boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (cpf_mascarado <> '' and cpf_mascarado !~ '^[0-9]{11}$')
);

create index ix_pedidos_diretos_lead on pedidos_diretos (lead_id, criado_em desc);
create index ix_pedidos_diretos_status on pedidos_diretos (status, atualizado_em);

create table reservas_estoque (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references pedidos_diretos (id) on delete restrict,
  produto_id uuid not null references produtos (id) on delete restrict,
  quantidade int not null default 1 check (quantidade > 0),
  status text not null default 'ativa' check (status in ('ativa', 'liberada', 'consumida', 'expirada')),
  expira_em timestamptz not null,
  liberada_em timestamptz,
  criado_em timestamptz not null default now()
);

create index ix_reservas_estoque_ativa on reservas_estoque (status, expira_em);

create table pagamentos_pedido (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos_diretos (id) on delete restrict,
  tipo text not null check (tipo in ('pix', 'cartao', 'comprovante', 'confirmacao_manual', 'integracao')),
  status text not null default 'pendente' check (status in ('pendente', 'comprovante', 'confirmado', 'rejeitado', 'expirado')),
  valor numeric(10, 2) not null check (valor >= 0),
  referencia_hash text not null,
  idempotency_key text not null unique,
  evidencia jsonb not null default '{}'::jsonb,
  confirmado_por uuid references perfis (id),
  confirmado_em timestamptz,
  criado_em timestamptz not null default now()
);

create index ix_pagamentos_pedido on pagamentos_pedido (pedido_id, criado_em desc);

create table eventos_comerciais (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads (id) on delete set null,
  sessao_teste_id uuid references sessoes_teste (id) on delete set null,
  pedido_id uuid references pedidos_diretos (id) on delete set null,
  tipo text not null,
  origem text not null default 'laboratorio',
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

create index ix_eventos_comerciais_lead on eventos_comerciais (lead_id, criado_em desc);

create table encaminhamentos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete restrict,
  pedido_id uuid references pedidos_diretos (id) on delete set null,
  tipo text not null check (tipo in ('stone_comercial', 'logistica', 'suporte', 'canal_oficial')),
  status text not null default 'pendente' check (status in ('pendente', 'concluido', 'falha', 'cancelado')),
  contexto jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  erro text,
  criado_em timestamptz not null default now(),
  concluido_em timestamptz
);

create index ix_encaminhamentos_lead on encaminhamentos (lead_id, criado_em desc);

create table tarefas_followup (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  sessao_teste_id uuid references sessoes_teste (id) on delete set null,
  sequencia int not null check (sequencia between 1 and 5),
  status text not null default 'pendente' check (status in ('pendente', 'enfileirada', 'enviada', 'cancelada', 'falha', 'pulada')),
  agendada_para timestamptz not null,
  estagio text,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index ix_tarefas_followup_pendentes on tarefas_followup (status, agendada_para);

create trigger trg_pedidos_diretos_atualizado before update on pedidos_diretos
for each row execute function fn_atualizado_em();

create trigger trg_estoque_produtos_atualizado before update on estoque_produtos
for each row execute function fn_atualizado_em();

create trigger trg_tarefas_followup_atualizado before update on tarefas_followup
for each row execute function fn_atualizado_em();

-- RLS: leitura apenas para a equipe; escrita somente pelo service role/API.
do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'conjuntos_prompt', 'conjuntos_prompt_versoes', 'condicoes_fluxo', 'estoque_produtos',
    'pedidos_diretos', 'reservas_estoque', 'pagamentos_pedido', 'eventos_comerciais',
    'encaminhamentos', 'tarefas_followup'
  ]
  loop
    execute format('alter table %I enable row level security', tabela);
    execute format('alter table %I force row level security', tabela);
    execute format('drop policy if exists staff_select on %I', tabela);
    execute format('create policy staff_select on %I for select to authenticated using (public.fn_is_staff())', tabela);
    execute format('revoke insert, update, delete on table %I from anon, authenticated', tabela);
    execute format('grant select on table %I to authenticated', tabela);
    execute format('grant all on table %I to service_role', tabela);
  end loop;
end;
$$;

insert into configuracoes (chave, valor, categoria, descricao) values
  ('v3.prompts_conjunto_padrao', '"v2_legado"', 'ia', 'Conjunto usado até aprovação explícita do V3'),
  ('v3.pronta_entrega_ativa', 'false', 'comercial', 'Habilita cotação direta apenas com condições publicadas'),
  ('v3.pedido_direto_simulado', 'true', 'comercial', 'Pedidos diretos apenas em simulação nesta etapa'),
  ('v3.reserva_minutos', '30', 'comercial', 'Validade padrão da reserva de estoque'),
  ('v3.followup_30min', 'true', 'comunicacao', 'Primeira retomada após 30 minutos'),
  ('v3.followup_2h', '120', 'comunicacao', 'Minutos da segunda retomada'),
  ('v3.followup_dia', '1440', 'comunicacao', 'Minutos da retomada do dia seguinte'),
  ('v3.followup_ultima', '1440', 'comunicacao', 'Minutos da última tentativa'),
  ('v3.followup_encerramento', '720', 'comunicacao', 'Minutos até o encerramento cordial')
on conflict (chave) do nothing;
