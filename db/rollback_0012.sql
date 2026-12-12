-- =====================================================================
-- Rollback seguro da Migration 0012 (Etapa 3.6.0)
--
-- Remove apenas as estruturas aditivas introduzidas na 0012.
-- Preserva integralmente: produtos, produto_midias, ofertas,
-- ofertas_versoes, cupons, condicoes_fluxo, estoque_produtos,
-- pedidos_diretos, vendas_ton, homologacao_execucoes e homologacao_resultados.
--
-- Execute somente se precisar reverter para a versão 3.5.1 após backup.
-- =====================================================================

begin;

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
where l.entidade in ('produtos', 'ofertas', 'taxas', 'cupons')
order by l.criado_em desc;

alter table pedidos_diretos
  drop column if exists catalogo_condicao_versao_id,
  drop column if exists snapshot_condicao;

alter table cupons
  drop column if exists condicao_id,
  drop column if exists produto_id;

alter table homologacao_resultados
  drop column if exists auditoria_versao,
  drop column if exists motivo_inconclusao,
  drop column if exists auditoria_bruta,
  drop column if exists classificacao_falha;

alter table homologacao_execucoes
  drop column if exists execucao_origem_id,
  drop column if exists versoes_comerciais;

drop table if exists homologacao_auditorias;
drop table if exists exemplos_treinamento_versoes;
drop table if exists exemplos_treinamento;
drop table if exists catalogo_conflitos;
drop table if exists catalogo_condicoes_versoes;
drop trigger if exists trg_catalogo_condicoes_calcular on catalogo_condicoes;
drop function if exists fn_catalogo_condicao_calcular();
drop table if exists catalogo_condicoes;

alter table produtos
  drop column if exists diferenciais,
  drop column if exists garantia,
  drop column if exists disponivel_pronta_entrega;

delete from schema_migrations where versao = '0012_v3_6_catalogo_canonico_treinamento.sql';

commit;
