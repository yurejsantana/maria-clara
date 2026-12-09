-- Etapa 2: histórico determinístico de classificação, intenção, território e funil.
-- Não altera enums existentes: a intenção detalhada é mantida em texto validado
-- para permanecer compatível com a coluna legada leads.intencao.

alter table leads
  add column intencao_detalhada text,
  add column classificacao_status text not null default 'em_qualificacao',
  add column territorio_resultado text,
  add column proxima_acao text;

alter table leads
  add constraint ck_leads_intencao_detalhada check (
    intencao_detalhada is null or intencao_detalhada in (
      'indefinida', 'nova_contratacao', 'contratacao_adicional', 'suporte',
      'cancelamento', 'relacionamento', 'duvida', 'recrutamento', 'outro'
    )
  ),
  add constraint ck_leads_classificacao_status check (
    classificacao_status in ('definido', 'em_qualificacao')
  ),
  add constraint ck_leads_territorio_resultado check (
    territorio_resultado is null or territorio_resultado in ('dentro', 'fora', 'desconhecido')
  );

create table classificacoes_comerciais (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  perfil_anterior perfil_lead not null default 'indefinido',
  perfil_novo perfil_lead not null default 'indefinido',
  status text not null check (status in ('definido', 'em_qualificacao')),
  limite numeric(12, 2) not null check (limite > 0),
  faturamento_base numeric(12, 2),
  fonte_faturamento text not null check (fonte_faturamento in ('informado', 'projetado', 'faixa', 'ausente')),
  motivo text not null,
  contraditorio boolean not null default false,
  justificativa text,
  fatos jsonb not null default '{}'::jsonb,
  ator_id uuid references perfis (id),
  criado_em timestamptz not null default now()
);

create index ix_classificacoes_lead on classificacoes_comerciais (lead_id, criado_em desc);

create table intencoes_lead (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  tipo_cliente tipo_cliente not null default 'indefinido',
  intencao text not null check (intencao in (
    'indefinida', 'nova_contratacao', 'contratacao_adicional', 'suporte',
    'cancelamento', 'relacionamento', 'duvida', 'recrutamento', 'outro'
  )),
  marca_interesse marca,
  rota text not null check (rota in (
    'funil_comercial', 'canal_oficial', 'intervencao_humana', 'esclarecer', 'banco_curriculos'
  )),
  canal_id uuid references canais_oficiais (id),
  motivo text not null,
  criado_em timestamptz not null default now()
);

create index ix_intencoes_lead on intencoes_lead (lead_id, criado_em desc);

create table transicoes_funil (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  funil text not null check (funil in ('ton', 'stone')),
  estagio_anterior text,
  estagio_novo text not null,
  motivo text not null,
  ator_id uuid references perfis (id),
  criado_em timestamptz not null default now()
);

create index ix_transicoes_lead on transicoes_funil (lead_id, criado_em desc);

create table acoes_comerciais_pendentes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  tipo text not null,
  chave text not null,
  status text not null default 'pendente' check (status in ('pendente', 'concluida', 'cancelada')),
  motivo_cancelamento text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create unique index ux_acao_pendente_unica on acoes_comerciais_pendentes (lead_id, tipo, chave)
where status = 'pendente';
create index ix_acoes_pendentes_lead on acoes_comerciais_pendentes (lead_id, status);

create trigger trg_acoes_pendentes_atualizado before update on acoes_comerciais_pendentes
for each row execute function fn_atualizado_em();

create table taxas_snapshots (
  id uuid primary key default gen_random_uuid(),
  taxa_id uuid not null references taxas (id),
  lead_id uuid references leads (id) on delete set null,
  dados jsonb not null,
  hash text not null,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  unique (taxa_id, hash)
);

create index ix_taxas_snapshots_lead on taxas_snapshots (lead_id, criado_em desc);
