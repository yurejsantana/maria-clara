-- =====================================================================
-- Maria Clara — Etapa 3.6.0
-- Catálogo comercial canônico (Single Source of Truth), detecção explícita
-- de conflitos, modo de treinamento comercial e versionamento de auditorias.
--
-- Migration estritamente aditiva, idempotente e não destrutiva:
-- - Não apaga nem altera tabelas históricas (ofertas, ofertas_versoes,
--   condicoes_fluxo, vendas_ton, pedidos_diretos, produto_midias).
-- - Não sobrescreve cadastros existentes nem escolhe silenciosamente entre
--   ofertas legadas e condições V3 quando houver divergência.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Extensão aditiva de produtos (diferenciais, garantia e pronta entrega)
-- ---------------------------------------------------------------------
alter table produtos
  add column if not exists diferenciais jsonb not null default '[]'::jsonb,
  add column if not exists garantia jsonb not null default '{}'::jsonb,
  add column if not exists disponivel_pronta_entrega boolean not null default false;

-- ---------------------------------------------------------------------
-- 2. Fonte canônica única de condições comerciais por produto e modalidade
-- ---------------------------------------------------------------------
create table if not exists catalogo_condicoes (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos (id) on delete restrict,
  modalidade text not null check (modalidade in (
    'ton_convencional', 'ton_pronta_entrega', 'stone_pre_venda', 'outra'
  )),
  rotulo_modalidade text,
  referencia_condicao_id uuid references catalogo_condicoes (id) on delete set null,
  compartilhar_link boolean not null default false,
  valor_tabela numeric(10, 2) check (valor_tabela is null or valor_tabela >= 0),
  tipo_desconto text not null default 'percentual' check (tipo_desconto in ('percentual', 'nominal')),
  desconto_percentual numeric(5, 2) not null default 0 check (desconto_percentual between 0 and 100),
  desconto_valor numeric(10, 2) not null default 0 check (desconto_valor >= 0),
  valor_final numeric(10, 2) check (valor_final is null or valor_final >= 0),
  parcelas_max int not null default 12 check (parcelas_max between 1 and 24),
  condicoes_parcelamento text,
  juros_percentual numeric(5, 2) not null default 0 check (juros_percentual >= 0),
  link_contratacao text,
  link_cartao text,
  cupom text,
  frete_gratis boolean not null default false,
  frete_valor numeric(10, 2) not null default 0 check (frete_valor >= 0),
  condicoes_entrega text,
  prazo_min_dias int check (prazo_min_dias is null or prazo_min_dias >= 0),
  prazo_max_dias int check (prazo_max_dias is null or prazo_max_dias >= prazo_min_dias),
  pix_chave_mascarada text,
  pix_beneficiario text,
  territorio jsonb not null default '[]'::jsonb,
  aplicativos jsonb not null default '{}'::jsonb,
  canais jsonb not null default '{}'::jsonb,
  simulacao boolean not null default false,
  estado estado_publicacao not null default 'rascunho',
  vigencia_inicio date,
  vigencia_fim date,
  versao_atual int not null default 1 check (versao_atual >= 1),
  origem_migracao text,
  oferta_legada_id uuid references ofertas (id) on delete set null,
  condicao_v3_id uuid references condicoes_fluxo (id) on delete set null,
  criado_por uuid references perfis (id),
  atualizado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  publicado_em timestamptz,
  unique (produto_id, modalidade),
  check (vigencia_fim is null or vigencia_inicio is null or vigencia_fim >= vigencia_inicio),
  check (referencia_condicao_id is null or referencia_condicao_id <> id)
);

create index if not exists ix_catalogo_condicoes_produto
  on catalogo_condicoes (produto_id, modalidade, estado);
create index if not exists ix_catalogo_condicoes_vigencia
  on catalogo_condicoes (modalidade, estado, vigencia_inicio, vigencia_fim);

create or replace function fn_catalogo_condicao_calcular() returns trigger
language plpgsql as $$
begin
  if new.valor_tabela is null then
    new.valor_final := null;
  elsif new.tipo_desconto = 'nominal' then
    new.valor_final := greatest(0, round(new.valor_tabela - coalesce(new.desconto_valor, 0), 2));
    if new.valor_tabela > 0 then
      new.desconto_percentual := least(100, greatest(0, round(((new.valor_tabela - new.valor_final) / new.valor_tabela) * 100, 2)));
    else
      new.desconto_percentual := 0;
    end if;
  else
    new.valor_final := greatest(0, round(new.valor_tabela * (1 - coalesce(new.desconto_percentual, 0) / 100), 2));
    new.desconto_valor := greatest(0, round(new.valor_tabela - new.valor_final, 2));
  end if;

  if new.estado = 'publicado' and new.publicado_em is null then
    new.publicado_em := now();
  end if;

  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists trg_catalogo_condicoes_calcular on catalogo_condicoes;
create trigger trg_catalogo_condicoes_calcular
before insert or update on catalogo_condicoes
for each row execute function fn_catalogo_condicao_calcular();

create table if not exists catalogo_condicoes_versoes (
  id uuid primary key default gen_random_uuid(),
  condicao_id uuid not null references catalogo_condicoes (id) on delete restrict,
  produto_id uuid not null references produtos (id) on delete restrict,
  modalidade text not null,
  versao int not null check (versao >= 1),
  estado estado_publicacao not null,
  valor_final numeric(10, 2),
  dados jsonb not null,
  motivo text,
  criada_por uuid references perfis (id),
  criada_em timestamptz not null default now(),
  unique (condicao_id, versao)
);

create index if not exists ix_catalogo_versoes_produto
  on catalogo_condicoes_versoes (produto_id, modalidade, versao desc);

-- ---------------------------------------------------------------------
-- 3. Registro explícito de conflitos entre ofertas legadas e condições V3
-- ---------------------------------------------------------------------
create table if not exists catalogo_conflitos (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos (id) on delete cascade,
  modalidade text not null default 'ton_convencional',
  status text not null default 'pendente' check (status in ('pendente', 'resolvido')),
  campos_divergentes jsonb not null default '[]'::jsonb,
  oferta_legada_id uuid references ofertas (id) on delete set null,
  condicao_v3_id uuid references condicoes_fluxo (id) on delete set null,
  snapshot_oferta jsonb not null default '{}'::jsonb,
  snapshot_v3 jsonb not null default '{}'::jsonb,
  origem_escolhida text check (origem_escolhida is null or origem_escolhida in ('oferta_legada', 'condicao_v3', 'personalizado')),
  resolucao jsonb,
  resolvido_por uuid references perfis (id),
  resolvido_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (produto_id, modalidade)
);

create index if not exists ix_catalogo_conflitos_status
  on catalogo_conflitos (status, criado_em desc);

drop trigger if exists trg_catalogo_conflitos_atualizado on catalogo_conflitos;
create trigger trg_catalogo_conflitos_atualizado before update on catalogo_conflitos
for each row execute function fn_atualizado_em();

-- ---------------------------------------------------------------------
-- 4. Extensão aditiva de cupons e pedidos_diretos para vínculo canônico
-- ---------------------------------------------------------------------
alter table cupons
  add column if not exists produto_id uuid references produtos (id) on delete cascade,
  add column if not exists condicao_id uuid references catalogo_condicoes (id) on delete set null;

alter table cupons
  alter column oferta_id drop not null;

create index if not exists ix_cupons_produto on cupons (produto_id, estado);
create index if not exists ix_cupons_condicao on cupons (condicao_id, estado);

update cupons c
set produto_id = o.produto_id
from ofertas o
where c.produto_id is null
  and c.oferta_id = o.id;

alter table pedidos_diretos
  add column if not exists catalogo_condicao_versao_id uuid references catalogo_condicoes_versoes (id) on delete restrict,
  add column if not exists snapshot_condicao jsonb;

-- ---------------------------------------------------------------------
-- 5. Modo de treinamento comercial pelo painel (versionado, sem fine-tuning)
-- ---------------------------------------------------------------------
create table if not exists exemplos_treinamento (
  id uuid primary key default gen_random_uuid(),
  origem text not null default 'manual' check (origem in ('laboratorio', 'homologacao', 'manual')),
  sessao_teste_id uuid references sessoes_teste (id) on delete set null,
  homologacao_resultado_id uuid references homologacao_resultados (id) on delete set null,
  mensagem_cliente text not null,
  resposta_original text,
  resposta_desejada text not null,
  explicacao text,
  marca text not null default 'geral' check (marca in ('ton', 'stone', 'geral')),
  fluxo text not null default 'geral',
  categoria text not null default 'geral',
  contexto text,
  tags text[] not null default '{}',
  status text not null default 'rascunho' check (status in ('rascunho', 'aprovado', 'inativo')),
  versao int not null default 1 check (versao >= 1),
  criado_por uuid references perfis (id),
  aprovado_por uuid references perfis (id),
  aprovado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists ix_exemplos_treinamento_busca
  on exemplos_treinamento (status, marca, fluxo, categoria);

drop trigger if exists trg_exemplos_treinamento_atualizado on exemplos_treinamento;
create trigger trg_exemplos_treinamento_atualizado before update on exemplos_treinamento
for each row execute function fn_atualizado_em();

create table if not exists exemplos_treinamento_versoes (
  id uuid primary key default gen_random_uuid(),
  exemplo_id uuid not null references exemplos_treinamento (id) on delete cascade,
  versao int not null check (versao >= 1),
  status text not null,
  dados jsonb not null,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  unique (exemplo_id, versao)
);

-- ---------------------------------------------------------------------
-- 6. Versionamento de auditorias de homologação e diagnóstico explícito
-- ---------------------------------------------------------------------
alter table homologacao_execucoes
  add column if not exists execucao_origem_id uuid references homologacao_execucoes (id) on delete set null,
  add column if not exists versoes_comerciais jsonb not null default '[]'::jsonb;

alter table homologacao_resultados
  add column if not exists auditoria_versao int not null default 1,
  add column if not exists motivo_inconclusao text,
  add column if not exists auditoria_bruta text,
  add column if not exists classificacao_falha text;

create table if not exists homologacao_auditorias (
  id uuid primary key default gen_random_uuid(),
  resultado_id uuid not null references homologacao_resultados (id) on delete cascade,
  versao int not null check (versao >= 1),
  status text not null,
  nota numeric(4, 2) check (nota is null or (nota >= 0 and nota <= 10)),
  aprovado boolean,
  determinismo jsonb not null default '{}'::jsonb,
  auditoria jsonb not null default '{}'::jsonb,
  auditoria_bruta text,
  motivo_inconclusao text,
  classificacao_falha text,
  modelo_auditor text,
  tokens_entrada bigint not null default 0,
  tokens_saida bigint not null default 0,
  custo_estimado numeric(12, 6) not null default 0,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  unique (resultado_id, versao)
);

create index if not exists ix_homologacao_auditorias_resultado
  on homologacao_auditorias (resultado_id, versao desc);

-- ---------------------------------------------------------------------
-- 7. Migração preservadora e detecção explícita de conflitos (idempotente)
-- ---------------------------------------------------------------------
do $$
declare
  prod record;
  of_rec record;
  v3_conv record;
  v3_pe record;
  divergencias jsonb;
  nova_condicao_id uuid;
  estado_final estado_publicacao;
  link_of text;
  link_v3 text;
  valor_of numeric(10, 2);
  valor_v3 numeric(10, 2);
  desc_of numeric(5, 2);
  desc_v3 numeric(5, 2);
  parc_of int;
  parc_v3 int;
begin
  for prod in select id, codigo, nome from produtos loop
    -- 7a. Modalidade ton_pronta_entrega (origem exclusiva: condicoes_fluxo)
    select * into v3_pe
    from condicoes_fluxo
    where codigo = 'ton_pronta_entrega'
      and produto_id = prod.id
    order by publicada desc, versao desc
    limit 1;

    if found then
      if not exists (
        select 1 from catalogo_condicoes
        where produto_id = prod.id and modalidade = 'ton_pronta_entrega'
      ) then
        estado_final := case when v3_pe.publicada then 'publicado'::estado_publicacao else 'rascunho'::estado_publicacao end;
        insert into catalogo_condicoes (
          produto_id, modalidade, valor_tabela, tipo_desconto, desconto_percentual,
          parcelas_max, juros_percentual, link_contratacao, link_cartao,
          frete_gratis, prazo_min_dias, prazo_max_dias,
          pix_chave_mascarada, pix_beneficiario, territorio, aplicativos, canais,
          simulacao, estado, vigencia_inicio, vigencia_fim, versao_atual,
          origem_migracao, condicao_v3_id, criado_por, publicado_em
        ) values (
          prod.id, 'ton_pronta_entrega', v3_pe.valor_tabela, 'percentual', v3_pe.desconto_percentual,
          v3_pe.parcelas_max, v3_pe.juros_percentual, v3_pe.link_contratacao, v3_pe.link_cartao,
          v3_pe.frete_gratis, v3_pe.prazo_min_dias, v3_pe.prazo_max_dias,
          v3_pe.pix_chave_mascarada, v3_pe.pix_beneficiario, v3_pe.territorio, v3_pe.aplicativos, v3_pe.canais,
          v3_pe.simulacao, estado_final, v3_pe.vigencia_inicio, v3_pe.vigencia_fim, 1,
          'condicao_v3', v3_pe.id, v3_pe.criado_por, v3_pe.publicado_em
        ) returning id into nova_condicao_id;

        if estado_final = 'publicado' then
          update produtos set disponivel_pronta_entrega = true where id = prod.id;
          insert into catalogo_condicoes_versoes (
            condicao_id, produto_id, modalidade, versao, estado, valor_final, dados, motivo, criada_por
          )
          select id, produto_id, modalidade, 1, estado, valor_final, to_jsonb(catalogo_condicoes.*),
                 'migração preservadora 3.6.0 (condicao_v3)', criado_por
          from catalogo_condicoes where id = nova_condicao_id
          on conflict (condicao_id, versao) do nothing;
        end if;
      end if;

      if v3_pe.estoque > 0 then
        insert into estoque_produtos (produto_id, quantidade, reservado)
        values (prod.id, v3_pe.estoque, 0)
        on conflict (produto_id) do nothing;
      end if;
    end if;

    -- 7b. Modalidade ton_convencional (pode existir em ofertas e/ou condicoes_fluxo)
    select * into of_rec
    from ofertas
    where produto_id = prod.id
    order by
      case estado when 'publicado' then 1 when 'rascunho' then 2 else 3 end,
      atualizado_em desc
    limit 1;

    select * into v3_conv
    from condicoes_fluxo
    where codigo = 'ton_convencional'
      and produto_id = prod.id
    order by publicada desc, versao desc
    limit 1;

    if of_rec.id is not null and v3_conv.id is null then
      -- Apenas oferta legada: migra preservando estado e dados
      if not exists (
        select 1 from catalogo_condicoes
        where produto_id = prod.id and modalidade = 'ton_convencional'
      ) then
        insert into catalogo_condicoes (
          produto_id, modalidade, valor_tabela, tipo_desconto, desconto_percentual,
          parcelas_max, link_contratacao, cupom, estado, vigencia_inicio, vigencia_fim,
          versao_atual, origem_migracao, oferta_legada_id,
          publicado_em
        ) values (
          prod.id, 'ton_convencional', of_rec.valor_tabela, 'percentual', of_rec.desconto_percentual,
          of_rec.parcelas_max, of_rec.link_contratacao, of_rec.cupom, of_rec.estado,
          of_rec.vigencia_inicio, of_rec.vigencia_fim, 1, 'oferta_legada', of_rec.id,
          case when of_rec.estado = 'publicado' then of_rec.atualizado_em else null end
        ) returning id into nova_condicao_id;

        if of_rec.estado = 'publicado' then
          insert into catalogo_condicoes_versoes (
            condicao_id, produto_id, modalidade, versao, estado, valor_final, dados, motivo
          )
          select id, produto_id, modalidade, 1, estado, valor_final, to_jsonb(catalogo_condicoes.*),
                 'migração preservadora 3.6.0 (oferta_legada)'
          from catalogo_condicoes where id = nova_condicao_id
          on conflict (condicao_id, versao) do nothing;
        end if;
      end if;

    elsif of_rec.id is null and v3_conv.id is not null then
      -- Apenas condição V3: migra preservando estado e dados
      if not exists (
        select 1 from catalogo_condicoes
        where produto_id = prod.id and modalidade = 'ton_convencional'
      ) then
        estado_final := case when v3_conv.publicada then 'publicado'::estado_publicacao else 'rascunho'::estado_publicacao end;
        insert into catalogo_condicoes (
          produto_id, modalidade, valor_tabela, tipo_desconto, desconto_percentual,
          parcelas_max, juros_percentual, link_contratacao, link_cartao,
          frete_gratis, prazo_min_dias, prazo_max_dias,
          pix_chave_mascarada, pix_beneficiario, territorio, aplicativos, canais,
          simulacao, estado, vigencia_inicio, vigencia_fim, versao_atual,
          origem_migracao, condicao_v3_id, criado_por, publicado_em
        ) values (
          prod.id, 'ton_convencional', v3_conv.valor_tabela, 'percentual', v3_conv.desconto_percentual,
          v3_conv.parcelas_max, v3_conv.juros_percentual, v3_conv.link_contratacao, v3_conv.link_cartao,
          v3_conv.frete_gratis, v3_conv.prazo_min_dias, v3_conv.prazo_max_dias,
          v3_conv.pix_chave_mascarada, v3_conv.pix_beneficiario, v3_conv.territorio, v3_conv.aplicativos, v3_conv.canais,
          v3_conv.simulacao, estado_final, v3_conv.vigencia_inicio, v3_conv.vigencia_fim, 1,
          'condicao_v3', v3_conv.id, v3_conv.criado_por, v3_conv.publicado_em
        ) returning id into nova_condicao_id;

        if estado_final = 'publicado' then
          insert into catalogo_condicoes_versoes (
            condicao_id, produto_id, modalidade, versao, estado, valor_final, dados, motivo, criada_por
          )
          select id, produto_id, modalidade, 1, estado, valor_final, to_jsonb(catalogo_condicoes.*),
                 'migração preservadora 3.6.0 (condicao_v3)', criado_por
          from catalogo_condicoes where id = nova_condicao_id
          on conflict (condicao_id, versao) do nothing;
        end if;
      end if;

    elsif of_rec.id is not null and v3_conv.id is not null then
      -- Ambas existem: comparar campos comerciais críticos
      divergencias := '[]'::jsonb;
      valor_of := of_rec.valor_tabela;
      valor_v3 := v3_conv.valor_tabela;
      desc_of := coalesce(of_rec.desconto_percentual, 0);
      desc_v3 := coalesce(v3_conv.desconto_percentual, 0);
      parc_of := of_rec.parcelas_max;
      parc_v3 := v3_conv.parcelas_max;
      link_of := nullif(btrim(coalesce(of_rec.link_contratacao, '')), '');
      link_v3 := nullif(btrim(coalesce(v3_conv.link_contratacao, '')), '');

      if valor_of is distinct from valor_v3 then
        divergencias := divergencias || jsonb_build_array(jsonb_build_object(
          'campo', 'valor_tabela', 'valorOferta', valor_of, 'valorV3', valor_v3
        ));
      end if;
      if desc_of is distinct from desc_v3 then
        divergencias := divergencias || jsonb_build_array(jsonb_build_object(
          'campo', 'desconto_percentual', 'valorOferta', desc_of, 'valorV3', desc_v3
        ));
      end if;
      if parc_of is distinct from parc_v3 then
        divergencias := divergencias || jsonb_build_array(jsonb_build_object(
          'campo', 'parcelas_max', 'valorOferta', parc_of, 'valorV3', parc_v3
        ));
      end if;
      if link_of is distinct from link_v3 then
        divergencias := divergencias || jsonb_build_array(jsonb_build_object(
          'campo', 'link_contratacao', 'valorOferta', link_of, 'valorV3', link_v3
        ));
      end if;

      if jsonb_array_length(divergencias) = 0 then
        -- Fontes concordam: consolida sem conflito
        if not exists (
          select 1 from catalogo_condicoes
          where produto_id = prod.id and modalidade = 'ton_convencional'
        ) then
          estado_final := case
            when of_rec.estado = 'publicado' or v3_conv.publicada then 'publicado'::estado_publicacao
            else of_rec.estado
          end;
          insert into catalogo_condicoes (
            produto_id, modalidade, valor_tabela, tipo_desconto, desconto_percentual,
            parcelas_max, juros_percentual, link_contratacao, link_cartao, cupom,
            frete_gratis, prazo_min_dias, prazo_max_dias,
            pix_chave_mascarada, pix_beneficiario, territorio, aplicativos, canais,
            simulacao, estado, vigencia_inicio, vigencia_fim, versao_atual,
            origem_migracao, oferta_legada_id, condicao_v3_id, criado_por, publicado_em
          ) values (
            prod.id, 'ton_convencional', coalesce(v3_conv.valor_tabela, of_rec.valor_tabela),
            'percentual', desc_v3, parc_v3, v3_conv.juros_percentual,
            coalesce(link_v3, link_of), v3_conv.link_cartao, of_rec.cupom,
            v3_conv.frete_gratis, v3_conv.prazo_min_dias, v3_conv.prazo_max_dias,
            v3_conv.pix_chave_mascarada, v3_conv.pix_beneficiario, v3_conv.territorio,
            v3_conv.aplicativos, v3_conv.canais, v3_conv.simulacao, estado_final,
            coalesce(v3_conv.vigencia_inicio, of_rec.vigencia_inicio),
            coalesce(v3_conv.vigencia_fim, of_rec.vigencia_fim),
            1, 'consolidado_sem_conflito', of_rec.id, v3_conv.id, v3_conv.criado_por,
            coalesce(v3_conv.publicado_em, case when estado_final = 'publicado' then now() else null end)
          ) returning id into nova_condicao_id;

          if estado_final = 'publicado' then
            insert into catalogo_condicoes_versoes (
              condicao_id, produto_id, modalidade, versao, estado, valor_final, dados, motivo, criada_por
            )
            select id, produto_id, modalidade, 1, estado, valor_final, to_jsonb(catalogo_condicoes.*),
                   'migração preservadora 3.6.0 (fontes concordantes)', criado_por
            from catalogo_condicoes where id = nova_condicao_id
            on conflict (condicao_id, versao) do nothing;
          end if;
        end if;
      else
        -- Há divergência: NÃO escolher silenciosamente; registrar conflito pendente
        insert into catalogo_conflitos (
          produto_id, modalidade, status, campos_divergentes,
          oferta_legada_id, condicao_v3_id, snapshot_oferta, snapshot_v3
        ) values (
          prod.id, 'ton_convencional', 'pendente', divergencias,
          of_rec.id, v3_conv.id,
          jsonb_build_object(
            'id', of_rec.id,
            'valorTabela', of_rec.valor_tabela,
            'descontoPercentual', of_rec.desconto_percentual,
            'valorFinal', of_rec.valor_final,
            'parcelasMax', of_rec.parcelas_max,
            'linkContratacao', of_rec.link_contratacao,
            'cupom', of_rec.cupom,
            'estado', of_rec.estado,
            'vigenciaInicio', of_rec.vigencia_inicio,
            'vigenciaFim', of_rec.vigencia_fim,
            'atualizadoEm', of_rec.atualizado_em
          ),
          jsonb_build_object(
            'id', v3_conv.id,
            'versao', v3_conv.versao,
            'valorTabela', v3_conv.valor_tabela,
            'descontoPercentual', v3_conv.desconto_percentual,
            'valorFinal', case when v3_conv.valor_tabela is null then null else round(v3_conv.valor_tabela * (1 - v3_conv.desconto_percentual / 100), 2) end,
            'parcelasMax', v3_conv.parcelas_max,
            'jurosPercentual', v3_conv.juros_percentual,
            'linkContratacao', v3_conv.link_contratacao,
            'linkCartao', v3_conv.link_cartao,
            'freteGratis', v3_conv.frete_gratis,
            'prazoMinDias', v3_conv.prazo_min_dias,
            'prazoMaxDias', v3_conv.prazo_max_dias,
            'estado', case when v3_conv.publicada then 'publicado' else 'rascunho' end,
            'simulacao', v3_conv.simulacao,
            'vigenciaInicio', v3_conv.vigencia_inicio,
            'vigenciaFim', v3_conv.vigencia_fim,
            'atualizadoEm', coalesce(v3_conv.publicado_em, v3_conv.criado_em)
          )
        )
        on conflict (produto_id, modalidade) do nothing;
      end if;
    end if;
  end loop;

  -- Vincula cupons migrados às condições canônicas quando já existentes
  update cupons cp
  set condicao_id = cc.id
  from catalogo_condicoes cc
  where cp.condicao_id is null
    and cp.produto_id = cc.produto_id
    and cc.modalidade = 'ton_convencional';
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Atualização da view de histórico comercial
-- ---------------------------------------------------------------------
create or replace view historico_comercial as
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
where l.entidade in (
  'produtos', 'ofertas', 'taxas', 'cupons',
  'catalogo_condicoes', 'catalogo_conflitos', 'exemplos_treinamento'
)
order by l.criado_em desc;

-- ---------------------------------------------------------------------
-- 9. Políticas RLS para as novas tabelas (mesmo padrão da 0002/0009/0010)
-- ---------------------------------------------------------------------
do $$
declare
  tabela text;
begin
  foreach tabela in array array[
    'catalogo_condicoes', 'catalogo_condicoes_versoes', 'catalogo_conflitos',
    'exemplos_treinamento', 'exemplos_treinamento_versoes', 'homologacao_auditorias'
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
