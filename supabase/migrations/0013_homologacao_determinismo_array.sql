-- =====================================================================
-- Maria Clara — correção pontual 3.6.0
-- Determinismo é uma LISTA de verificações. A 0010 criou a coluna com
-- default '{}'::jsonb; resultados ainda pendentes ou encerrados por erro
-- de infraestrutura ficavam com objeto e derrubavam a renderização da
-- homologação (`(determinismo ?? []).map is not a function`).
--
-- Correção não destrutiva: troca apenas o default e converte o placeholder
-- vazio (`{}`) para `[]`. Nenhuma linha, conversa ou resultado é excluído.
-- =====================================================================

alter table homologacao_resultados
  alter column determinismo set default '[]'::jsonb;

update homologacao_resultados
  set determinismo = '[]'::jsonb
  where determinismo is null or jsonb_typeof(determinismo) <> 'array';

alter table homologacao_auditorias
  alter column determinismo set default '[]'::jsonb;

update homologacao_auditorias
  set determinismo = '[]'::jsonb
  where determinismo is null or jsonb_typeof(determinismo) <> 'array';
