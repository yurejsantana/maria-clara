-- =====================================================================
-- Etapa 1 — catálogo, ofertas, cupons, taxas versionadas
-- Migração incremental. Não altera dados históricos além de classificar
-- as ofertas e taxas existentes como rascunho (pendentes de confirmação).
-- =====================================================================

create type estado_publicacao as enum ('rascunho', 'publicado', 'inativo');
create type tipo_desconto_cupom as enum ('percentual', 'valor_fixo');

-- O campo legado ativo passa a ser derivado do estado em ofertas e taxas.
create or replace function fn_sincroniza_estado_ativo() returns trigger
language plpgsql as $$
begin
  new.ativo := (new.estado = 'publicado');
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Ofertas: estado explícito
-- ---------------------------------------------------------------------
alter table ofertas
  add column estado estado_publicacao not null default 'rascunho';

-- Ofertas da carga inicial usam desconto inferido e permanecem como rascunho
-- até a operação confirmar os valores.
update ofertas set estado = 'rascunho', ativo = false;

create trigger trg_ofertas_estado before insert or update on ofertas
for each row execute function fn_sincroniza_estado_ativo();

create index ix_ofertas_produto on ofertas (produto_id, estado);

-- ---------------------------------------------------------------------
-- Taxas: estado e janela promocional
-- ---------------------------------------------------------------------
alter table taxas
  add column estado estado_publicacao not null default 'rascunho',
  add column promocao_inicio date,
  add column promocao_fim date;

update taxas set estado = 'rascunho', ativo = false;

alter table taxas
  add constraint ck_taxas_promocao check (
    promocao_fim is null or promocao_inicio is null or promocao_fim >= promocao_inicio
  );

create trigger trg_taxas_estado before insert or update on taxas
for each row execute function fn_sincroniza_estado_ativo();

create index ix_taxas_estado on taxas (estado, plano, bandeira);

-- ---------------------------------------------------------------------
-- Cupons por oferta
-- ---------------------------------------------------------------------
create table cupons (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid not null references ofertas (id) on delete cascade,
  codigo text not null,
  tipo tipo_desconto_cupom not null default 'percentual',
  valor numeric(10, 2) not null check (valor > 0),
  vigencia_inicio date,
  vigencia_fim date,
  limite_usos int check (limite_usos is null or limite_usos > 0),
  usos int not null default 0 check (usos >= 0),
  estado estado_publicacao not null default 'rascunho',
  descricao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (vigencia_fim is null or vigencia_inicio is null or vigencia_fim >= vigencia_inicio),
  check (tipo <> 'percentual' or valor <= 100)
);

create unique index ux_cupons_codigo on cupons (upper(codigo));
create index ix_cupons_oferta on cupons (oferta_id, estado);

create trigger trg_cupons_atualizado before update on cupons
for each row execute function fn_atualizado_em();

-- ---------------------------------------------------------------------
-- Versões imutáveis de oferta: toda publicação gera um retrato congelado
-- ---------------------------------------------------------------------
create table ofertas_versoes (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid not null references ofertas (id) on delete restrict,
  versao int not null check (versao >= 1),
  dados jsonb not null,
  valor_final numeric(10, 2) not null,
  criada_por uuid references perfis (id),
  criada_em timestamptz not null default now(),
  unique (oferta_id, versao)
);

create index ix_ofertas_versoes_oferta on ofertas_versoes (oferta_id, versao desc);

-- Vendas passam a guardar a versão apresentada e uma cópia das condições.
alter table vendas_ton
  add column oferta_versao_id uuid references ofertas_versoes (id),
  add column condicoes jsonb;

-- ---------------------------------------------------------------------
-- Histórico comercial: visão de leitura sobre a auditoria existente
-- ---------------------------------------------------------------------
create view historico_comercial as
select
  l.id,
  l.acao,
  l.entidade,
  l.entidade_id,
  l.dados,
  l.criado_em,
  p.nome as autor
from logs_auditoria l
left join perfis p on p.id = l.ator_id
where l.entidade in ('produtos', 'ofertas', 'taxas', 'cupons')
order by l.criado_em desc;

-- ---------------------------------------------------------------------
-- Políticas RLS para as novas tabelas (mesmo padrão da 0002)
-- ---------------------------------------------------------------------
alter table cupons enable row level security;
alter table ofertas_versoes enable row level security;
alter table cupons force row level security;
alter table ofertas_versoes force row level security;

create policy staff_select on cupons
  for select to authenticated using (public.fn_is_staff());

create policy staff_select on ofertas_versoes
  for select to authenticated using (public.fn_is_staff());

revoke insert, update, delete on cupons, ofertas_versoes from anon, authenticated;
grant select on cupons, ofertas_versoes to authenticated;
grant all on cupons, ofertas_versoes to service_role;
