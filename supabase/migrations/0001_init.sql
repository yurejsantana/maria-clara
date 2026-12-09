-- =====================================================================
-- Maria Clara — migration inicial
-- PostgreSQL 15+ (Supabase ou instância própria)
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type marca as enum ('ton', 'stone');
create type papel_usuario as enum ('admin', 'gestor', 'atendente');
create type perfil_lead as enum ('indefinido', 'ton', 'stone');
create type tipo_cliente as enum ('indefinido', 'novo', 'cliente_stone', 'cliente_ton', 'cliente_ambos');
create type intencao_contato as enum ('indefinida', 'contratar', 'suporte', 'cancelamento', 'duvida', 'recrutamento', 'outro');
create type origem_lead as enum ('anuncio_meta', 'landing', 'organico', 'indicacao', 'manual', 'teste');
create type status_ia as enum ('ativa', 'pausada', 'humana');
create type estagio_ton as enum (
  'novo', 'em_qualificacao', 'qualificado', 'em_atendimento',
  'oferta_apresentada', 'em_negociacao', 'aguardando_pagamento',
  'vendido', 'perdido', 'encerrado'
);
create type estagio_stone as enum (
  'novo', 'em_qualificacao', 'qualificado', 'aguardando_comercial',
  'em_atendimento', 'visita_agendada', 'em_negociacao', 'credenciado',
  'novo_ativo', 'perdido', 'fora_do_territorio'
);
create type direcao_mensagem as enum ('entrada', 'saida');
create type tipo_mensagem as enum ('texto', 'imagem', 'audio', 'video', 'documento', 'template', 'sistema');
create type status_mensagem as enum ('pendente', 'enviada', 'entregue', 'lida', 'falha', 'cancelada');
create type periodo_taxa as enum ('promocional', 'pos_promocional');
create type prazo_recebimento as enum ('na_hora', 'um_dia_util');
create type modalidade_pagamento as enum ('debito', 'credito_a_vista', 'credito_parcelado', 'pix');
create type bandeira as enum ('visa_mastercard', 'elo_amex');
create type tipo_canal as enum ('suporte', 'cancelamento', 'relacionamento', 'recrutamento', 'backoffice');
create type preferencia_atendimento as enum ('whatsapp', 'visita', 'indefinida');
create type status_oportunidade as enum ('nova', 'notificada', 'confirmada', 'encaminhada', 'perdida');
create type status_venda as enum ('link_enviado', 'aguardando_pagamento', 'pago', 'cancelado');
create type status_followup as enum ('pendente', 'enfileirado', 'enviado', 'cancelado', 'falha', 'pulado');
create type status_evento as enum ('recebido', 'processado', 'falha', 'ignorado');
create type tipo_solicitacao as enum ('exportacao', 'exclusao');
create type status_solicitacao as enum ('aberta', 'em_andamento', 'concluida', 'recusada');

-- ---------------------------------------------------------------------
-- Funções de apoio
-- ---------------------------------------------------------------------
create or replace function fn_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Equipe interna
-- ---------------------------------------------------------------------
create table perfis (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete cascade,
  nome text not null,
  email citext not null unique,
  senha_hash text,
  papel papel_usuario not null default 'atendente',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create trigger trg_perfis_atualizado before update on perfis
for each row execute function fn_atualizado_em();

-- ---------------------------------------------------------------------
-- Configuração, território e canais
-- ---------------------------------------------------------------------
create table configuracoes (
  chave text primary key,
  valor jsonb not null,
  categoria text not null default 'geral',
  descricao text,
  atualizado_por uuid references perfis (id),
  atualizado_em timestamptz not null default now()
);

create table municipios_brasil (
  codigo_ibge int primary key,
  nome text not null,
  nome_normalizado text not null,
  uf char(2) not null
);

create index ix_municipios_busca on municipios_brasil (nome_normalizado, uf);

create table cidades_territorio (
  id uuid primary key default gen_random_uuid(),
  municipio_id int not null unique references municipios_brasil (codigo_ibge),
  nome text not null,
  nome_normalizado text not null,
  uf char(2) not null default 'CE',
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (nome_normalizado, uf)
);

create table canais_oficiais (
  id uuid primary key default gen_random_uuid(),
  marca marca not null,
  tipo tipo_canal not null,
  rotulo text not null,
  telefone text,
  url text,
  validado_em date,
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table feriados (
  data date primary key,
  nome text not null
);

-- ---------------------------------------------------------------------
-- Aquisição
-- ---------------------------------------------------------------------
create table campanhas (
  id uuid primary key default gen_random_uuid(),
  marca marca not null,
  nome text not null,
  meta_campaign_id text,
  meta_adset_id text,
  meta_ad_id text,
  produto_anunciado text,
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);

create table investimento_trafego (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  campanha_id uuid references campanhas (id),
  valor numeric(12, 2) not null check (valor >= 0),
  fonte text not null default 'manual',
  criado_em timestamptz not null default now(),
  unique (data, campanha_id)
);

-- ---------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------
create table produtos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  marca marca not null default 'ton',
  nome text not null,
  descricao text,
  caracteristicas jsonb not null default '[]'::jsonb,
  beneficios jsonb not null default '[]'::jsonb,
  prioridade int not null default 100,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create trigger trg_produtos_atualizado before update on produtos
for each row execute function fn_atualizado_em();

create table produto_midias (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos (id) on delete cascade,
  tipo text not null default 'foto',
  caminho text not null,
  url text,
  texto_alt text,
  ordem int not null default 1,
  oficial boolean not null default false,
  criado_em timestamptz not null default now()
);

create index ix_produto_midias_produto on produto_midias (produto_id, ordem);

create table ofertas (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos (id),
  valor_tabela numeric(10, 2) not null check (valor_tabela >= 0),
  desconto_percentual numeric(5, 2) not null default 0 check (desconto_percentual between 0 and 100),
  valor_final numeric(10, 2) generated always as
    (round(valor_tabela * (1 - desconto_percentual / 100), 2)) stored,
  parcelas_max int not null default 12,
  link_contratacao text,
  cupom text,
  vigencia_inicio date,
  vigencia_fim date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create trigger trg_ofertas_atualizado before update on ofertas
for each row execute function fn_atualizado_em();

create table faixas_faturamento (
  id uuid primary key default gen_random_uuid(),
  rotulo text not null,
  minimo numeric(12, 2) not null default 0,
  maximo numeric(12, 2),
  perfil_sugerido perfil_lead,
  ordem int not null default 1,
  ativo boolean not null default true,
  check (maximo is null or maximo >= minimo)
);

create table regulamentos (
  id uuid primary key default gen_random_uuid(),
  plano text not null,
  titulo text not null,
  url text,
  versao text,
  vigencia_inicio date,
  vigencia_fim date,
  resumo jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

create table taxas (
  id uuid primary key default gen_random_uuid(),
  plano text not null,
  bandeira bandeira not null,
  prazo prazo_recebimento not null,
  modalidade modalidade_pagamento not null,
  parcelas int not null default 1 check (parcelas >= 1),
  faixa_id uuid references faixas_faturamento (id),
  periodo periodo_taxa not null,
  percentual numeric(5, 2) not null check (percentual >= 0 and percentual < 100),
  vigencia_inicio date not null default current_date,
  vigencia_fim date,
  fonte text not null,
  regulamento_id uuid references regulamentos (id),
  ativo boolean not null default true,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  check (vigencia_fim is null or vigencia_fim > vigencia_inicio),
  check (modalidade <> 'credito_parcelado' or parcelas >= 2),
  check (modalidade = 'credito_parcelado' or parcelas = 1)
);

create index ix_taxas_consulta on taxas (plano, bandeira, prazo, modalidade, parcelas, periodo);

alter table taxas add constraint ex_taxas_vigencia
exclude using gist (
  plano with =,
  bandeira with =,
  prazo with =,
  modalidade with =,
  parcelas with =,
  periodo with =,
  (coalesce(faixa_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
  daterange(vigencia_inicio, vigencia_fim, '[)') with &&
);

-- ---------------------------------------------------------------------
-- Inteligência
-- ---------------------------------------------------------------------
create table prompts (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  escopo text not null default 'base',
  descricao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table prompt_versoes (
  id uuid primary key default gen_random_uuid(),
  prompt_id uuid not null references prompts (id) on delete cascade,
  versao int not null,
  conteudo text not null,
  ativo boolean not null default false,
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  unique (prompt_id, versao)
);

create unique index ux_prompt_versao_ativa on prompt_versoes (prompt_id) where ativo;

create table objecoes (
  id uuid primary key default gen_random_uuid(),
  categoria text not null,
  gatilhos text[] not null default '{}',
  orientacao text not null,
  exemplo text,
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table base_conhecimento (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  conteudo text not null,
  marca marca,
  tags text[] not null default '{}',
  busca tsvector generated always as
    (to_tsvector('portuguese', coalesce(titulo, '') || ' ' || coalesce(conteudo, ''))) stored,
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create index ix_base_conhecimento_busca on base_conhecimento using gin (busca);

-- ---------------------------------------------------------------------
-- Leads e conversas
-- ---------------------------------------------------------------------
create table leads (
  id uuid primary key default gen_random_uuid(),
  telefone text not null unique,
  nome text,
  estabelecimento text,
  cidade text,
  uf char(2),
  municipio_id int references municipios_brasil (codigo_ibge),
  territorio_ok boolean,
  tipo_cliente tipo_cliente not null default 'indefinido',
  intencao intencao_contato not null default 'indefinida',
  negocio_em_operacao boolean,
  faturamento_informado numeric(12, 2),
  faturamento_min numeric(12, 2),
  faturamento_max numeric(12, 2),
  faturamento_base numeric(12, 2),
  faturamento_projetado numeric(12, 2),
  faixa_id uuid references faixas_faturamento (id),
  perfil perfil_lead not null default 'indefinido',
  marca_interesse marca,
  origem origem_lead not null default 'anuncio_meta',
  campanha_id uuid references campanhas (id),
  ctwa_clid text,
  meta_ad_id text,
  atribuicao jsonb not null default '{}'::jsonb,
  estagio_ton estagio_ton,
  estagio_stone estagio_stone,
  status_ia status_ia not null default 'ativa',
  is_teste boolean not null default false,
  memoria jsonb not null default '{}'::jsonb,
  resumo text,
  proximo_followup_em timestamptz,
  retorno_combinado_em timestamptz,
  motivo_perda text,
  ultima_interacao_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (perfil <> 'ton' or estagio_ton is not null),
  check (perfil <> 'stone' or estagio_stone is not null)
);

create trigger trg_leads_atualizado before update on leads
for each row execute function fn_atualizado_em();

create index ix_leads_perfil on leads (perfil, atualizado_em desc);
create index ix_leads_followup on leads (proximo_followup_em) where proximo_followup_em is not null;
create index ix_leads_campanha on leads (campanha_id);
create index ix_leads_municipio on leads (municipio_id);

create table conversas (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  canal text not null default 'whatsapp',
  versao_turno int not null default 0,
  janela_expira_em timestamptz,
  iniciada_em timestamptz not null default now(),
  encerrada_em timestamptz,
  ultima_entrada_em timestamptz,
  ultima_saida_em timestamptz
);

create unique index ux_conversa_ativa on conversas (lead_id) where encerrada_em is null;

create table mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references conversas (id) on delete cascade,
  lead_id uuid not null references leads (id) on delete cascade,
  direcao direcao_mensagem not null,
  tipo tipo_mensagem not null default 'texto',
  conteudo text,
  midia_id text,
  midia_url text,
  status status_mensagem not null default 'pendente',
  turno_versao int,
  wamid text,
  erro text,
  ocorrida_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb
);

create unique index ux_mensagens_wamid on mensagens (wamid) where wamid is not null;
create index ix_mensagens_lead on mensagens (lead_id, ocorrida_em desc);
create index ix_mensagens_conversa on mensagens (conversa_id, ocorrida_em);
create index ix_mensagens_pendentes on mensagens (lead_id, turno_versao) where status = 'pendente';

create table webhook_eventos (
  id bigserial primary key,
  provedor text not null default 'whatsapp',
  hash text not null unique,
  payload jsonb not null,
  status status_evento not null default 'recebido',
  recebido_em timestamptz not null default now(),
  processado_em timestamptz,
  erro text
);

-- ---------------------------------------------------------------------
-- CRM, Stone e vendas Ton
-- ---------------------------------------------------------------------
create table oportunidades_stone (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references leads (id) on delete cascade,
  estabelecimento text,
  cidade text,
  faturamento numeric(12, 2),
  preferencia preferencia_atendimento not null default 'indefinida',
  disponibilidade text,
  observacoes text,
  status status_oportunidade not null default 'nova',
  notificado_em timestamptz,
  notificacao_wamid text,
  confirmado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create trigger trg_oportunidades_atualizado before update on oportunidades_stone
for each row execute function fn_atualizado_em();

create table vendas_ton (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  oferta_id uuid references ofertas (id),
  produto_id uuid references produtos (id),
  valor_venda numeric(10, 2),
  parcelas int,
  status status_venda not null default 'link_enviado',
  link_enviado_em timestamptz,
  pagamento_confirmado_em timestamptz,
  referencia_externa text,
  comissao_estimada numeric(10, 2),
  comissao_confirmada numeric(10, 2),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create trigger trg_vendas_atualizado before update on vendas_ton
for each row execute function fn_atualizado_em();

-- ---------------------------------------------------------------------
-- Follow-up
-- ---------------------------------------------------------------------
create table followup_cadencias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  marca marca,
  estagio_gatilho text,
  max_dias int not null default 7,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table followup_passos (
  id uuid primary key default gen_random_uuid(),
  cadencia_id uuid not null references followup_cadencias (id) on delete cascade,
  ordem int not null,
  atraso_horas int not null check (atraso_horas >= 0),
  tipo tipo_mensagem not null default 'texto',
  conteudo text,
  template_nome text,
  ativo boolean not null default true,
  unique (cadencia_id, ordem)
);

create table followup_agendamentos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads (id) on delete cascade,
  cadencia_id uuid not null references followup_cadencias (id),
  passo_id uuid not null references followup_passos (id),
  ciclo int not null default 1,
  agendado_para timestamptz not null,
  status status_followup not null default 'pendente',
  tentativas int not null default 0,
  enviado_em timestamptz,
  cancelado_em timestamptz,
  motivo text,
  criado_em timestamptz not null default now(),
  unique (lead_id, passo_id, ciclo)
);

create index ix_followup_devidos on followup_agendamentos (agendado_para)
where status = 'pendente';

-- ---------------------------------------------------------------------
-- Integrações, auditoria, testes e LGPD
-- ---------------------------------------------------------------------
create table eventos_integracao (
  id uuid primary key default gen_random_uuid(),
  direcao text not null default 'entrada',
  fonte text not null,
  tipo text not null,
  chave_idempotencia text not null unique,
  payload jsonb not null default '{}'::jsonb,
  status status_evento not null default 'recebido',
  tentativas int not null default 0,
  erro text,
  criado_em timestamptz not null default now(),
  processado_em timestamptz
);

create table logs_auditoria (
  id bigserial primary key,
  ator_id uuid references perfis (id),
  ator_tipo text not null default 'usuario',
  acao text not null,
  entidade text not null,
  entidade_id text,
  dados jsonb not null default '{}'::jsonb,
  ip inet,
  criado_em timestamptz not null default now()
);

create index ix_logs_entidade on logs_auditoria (entidade, entidade_id, criado_em desc);

create table sessoes_teste (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  lead_id uuid not null references leads (id) on delete cascade,
  prompt_versao_id uuid references prompt_versoes (id),
  criado_por uuid references perfis (id),
  criado_em timestamptz not null default now(),
  encerrado_em timestamptz
);

create table solicitacoes_titular (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads (id) on delete set null,
  telefone text,
  tipo tipo_solicitacao not null,
  status status_solicitacao not null default 'aberta',
  detalhe text,
  criado_em timestamptz not null default now(),
  concluido_em timestamptz
);

-- ---------------------------------------------------------------------
-- Visões de apoio
-- ---------------------------------------------------------------------
create view vw_leads_diarios with (security_invoker = true) as
select
  date(l.criado_em at time zone 'America/Fortaleza') as dia,
  count(*) as leads_recebidos,
  count(*) filter (where l.perfil = 'ton') as leads_ton,
  count(*) filter (where l.perfil = 'stone') as leads_stone,
  count(*) filter (where l.territorio_ok = false) as fora_do_territorio,
  count(*) filter (where l.estagio_ton = 'vendido' or l.estagio_stone = 'credenciado') as convertidos
from leads l
where l.is_teste = false
group by 1;

create view vw_funil_ton with (security_invoker = true) as
select estagio_ton as estagio, count(*) as leads
from leads
where perfil = 'ton' and is_teste = false
group by estagio_ton;

create view vw_funil_stone with (security_invoker = true) as
select estagio_stone as estagio, count(*) as leads
from leads
where perfil = 'stone' and is_teste = false
group by estagio_stone;
