import { query } from '../client';

export interface ExecucaoHomologacaoRow {
  id: string;
  nome: string;
  modalidade: string;
  status: string;
  configuracao: Record<string, unknown>;
  resumo: Record<string, unknown>;
  total_cenarios: number;
  executados: number;
  aprovados: number;
  reprovados: number;
  inconclusivos: number;
  erros: number;
  tokens_entrada: string;
  tokens_saida: string;
  custo_estimado: string;
  execucao_origem_id: string | null;
  versoes_comerciais: unknown[];
  iniciado_em: Date | null;
  concluido_em: Date | null;
  criado_por: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface ResultadoHomologacaoRow {
  id: string;
  execucao_id: string;
  cenario_id: string;
  categoria: string;
  repeticao: number;
  status: string;
  nota: string | null;
  aprovado: boolean | null;
  conversa: unknown;
  ferramentas: unknown;
  determinismo: unknown;
  auditoria: unknown;
  diagnostico: unknown;
  auditoria_versao: number;
  motivo_inconclusao: string | null;
  auditoria_bruta: string | null;
  classificacao_falha: string | null;
  tokens_entrada: string;
  tokens_saida: string;
  custo_estimado: string;
  erro: string | null;
  iniciado_em: Date | null;
  concluido_em: Date | null;
}

export interface AuditoriaVersaoRow {
  id: string;
  resultado_id: string;
  versao: number;
  status: string;
  nota: string | null;
  aprovado: boolean | null;
  determinismo: unknown;
  auditoria: unknown;
  auditoria_bruta: string | null;
  motivo_inconclusao: string | null;
  classificacao_falha: string | null;
  modelo_auditor: string | null;
  tokens_entrada: string;
  tokens_saida: string;
  custo_estimado: string;
  criado_por: string | null;
  criado_em: Date;
}

export async function criarExecucao(dados: {
  nome: string;
  modalidade: string;
  configuracao: Record<string, unknown>;
  totalCenarios: number;
  criadoPor: string | null;
  execucaoOrigemId?: string | null;
  versoesComerciais?: unknown[];
}): Promise<ExecucaoHomologacaoRow> {
  const { rows } = await query<ExecucaoHomologacaoRow>(
    `insert into homologacao_execucoes
       (nome, modalidade, configuracao, total_cenarios, criado_por, execucao_origem_id, versoes_comerciais)
     values ($1, $2, $3::jsonb, $4, $5, $6, $7::jsonb) returning *`,
    [
      dados.nome,
      dados.modalidade,
      JSON.stringify(dados.configuracao),
      dados.totalCenarios,
      dados.criadoPor,
      dados.execucaoOrigemId ?? null,
      JSON.stringify(dados.versoesComerciais ?? []),
    ],
  );
  return rows[0]!;
}

export async function buscarExecucao(id: string): Promise<ExecucaoHomologacaoRow | null> {
  const { rows } = await query<ExecucaoHomologacaoRow>('select * from homologacao_execucoes where id = $1', [id]);
  return rows[0] ?? null;
}

export async function listarExecucoes(limite = 50): Promise<ExecucaoHomologacaoRow[]> {
  const { rows } = await query<ExecucaoHomologacaoRow>(
    'select * from homologacao_execucoes order by criado_em desc limit $1',
    [Math.min(Math.max(limite, 1), 100)],
  );
  return rows;
}

export async function atualizarExecucao(id: string, dados: {
  status?: string;
  resumo?: Record<string, unknown>;
  executados?: number;
  aprovados?: number;
  reprovados?: number;
  inconclusivos?: number;
  erros?: number;
  tokensEntrada?: number;
  tokensSaida?: number;
  custoEstimado?: number;
  versoesComerciais?: unknown[];
  iniciadoEm?: Date | null;
  concluidoEm?: Date | null;
}): Promise<ExecucaoHomologacaoRow | null> {
  const { rows } = await query<ExecucaoHomologacaoRow>(
    `update homologacao_execucoes set
       status = coalesce($2, status), resumo = coalesce($3::jsonb, resumo),
       executados = coalesce($4, executados), aprovados = coalesce($5, aprovados),
       reprovados = coalesce($6, reprovados), inconclusivos = coalesce($7, inconclusivos),
       erros = coalesce($8, erros), tokens_entrada = coalesce($9, tokens_entrada),
       tokens_saida = coalesce($10, tokens_saida), custo_estimado = coalesce($11, custo_estimado),
       versoes_comerciais = coalesce($12::jsonb, versoes_comerciais),
       iniciado_em = coalesce($13, iniciado_em), concluido_em = coalesce($14, concluido_em),
       atualizado_em = now()
     where id = $1 returning *`,
    [
      id, dados.status ?? null, dados.resumo ? JSON.stringify(dados.resumo) : null,
      dados.executados ?? null, dados.aprovados ?? null, dados.reprovados ?? null,
      dados.inconclusivos ?? null, dados.erros ?? null, dados.tokensEntrada ?? null,
      dados.tokensSaida ?? null, dados.custoEstimado ?? null,
      dados.versoesComerciais ? JSON.stringify(dados.versoesComerciais) : null,
      dados.iniciadoEm ?? null, dados.concluidoEm ?? null,
    ],
  );
  return rows[0] ?? null;
}

export async function criarResultado(dados: {
  execucaoId: string;
  cenarioId: string;
  categoria: string;
  repeticao: number;
  status?: string;
}): Promise<ResultadoHomologacaoRow> {
  const { rows } = await query<ResultadoHomologacaoRow>(
    `insert into homologacao_resultados (execucao_id, cenario_id, categoria, repeticao, status, determinismo)
     values ($1, $2, $3, $4, $5, '[]'::jsonb)
     on conflict (execucao_id, cenario_id, repeticao) do update set status = excluded.status
     returning *`,
    [dados.execucaoId, dados.cenarioId, dados.categoria, dados.repeticao, dados.status ?? 'pendente'],
  );
  return rows[0]!;
}

export async function atualizarResultado(id: string, dados: {
  status: string;
  nota?: number | null;
  aprovado?: boolean | null;
  conversa?: unknown;
  ferramentas?: unknown;
  determinismo?: unknown;
  auditoria?: unknown;
  diagnostico?: unknown;
  auditoriaVersao?: number;
  motivoInconclusao?: string | null;
  auditoriaBruta?: string | null;
  classificacaoFalha?: string | null;
  tokensEntrada?: number;
  tokensSaida?: number;
  custoEstimado?: number;
  erro?: string | null;
  iniciadoEm?: Date | null;
  concluidoEm?: Date | null;
}): Promise<ResultadoHomologacaoRow | null> {
  const { rows } = await query<ResultadoHomologacaoRow>(
    `update homologacao_resultados set
       status = $2, nota = $3, aprovado = $4, conversa = coalesce($5::jsonb, conversa),
       ferramentas = coalesce($6::jsonb, ferramentas), determinismo = coalesce($7::jsonb, determinismo),
       auditoria = coalesce($8::jsonb, auditoria), diagnostico = coalesce($9::jsonb, diagnostico),
       auditoria_versao = coalesce($10, auditoria_versao),
       motivo_inconclusao = $11,
       auditoria_bruta = coalesce($12, auditoria_bruta),
       classificacao_falha = $13,
       tokens_entrada = coalesce($14, tokens_entrada), tokens_saida = coalesce($15, tokens_saida),
       custo_estimado = coalesce($16, custo_estimado), erro = $17,
       iniciado_em = coalesce($18, iniciado_em), concluido_em = coalesce($19, concluido_em)
     where id = $1 returning *`,
    [
      id, dados.status, dados.nota ?? null, dados.aprovado ?? null,
      dados.conversa !== undefined ? JSON.stringify(dados.conversa) : null,
      dados.ferramentas !== undefined ? JSON.stringify(dados.ferramentas) : null,
      dados.determinismo !== undefined
        ? JSON.stringify(Array.isArray(dados.determinismo) ? dados.determinismo : [])
        : null,
      dados.auditoria !== undefined ? JSON.stringify(dados.auditoria) : null,
      dados.diagnostico !== undefined ? JSON.stringify(dados.diagnostico) : null,
      dados.auditoriaVersao ?? null,
      dados.motivoInconclusao ?? null,
      dados.auditoriaBruta ?? null,
      dados.classificacaoFalha ?? null,
      dados.tokensEntrada ?? null, dados.tokensSaida ?? null, dados.custoEstimado ?? null,
      dados.erro ?? null, dados.iniciadoEm ?? null, dados.concluidoEm ?? null,
    ],
  );
  return rows[0] ?? null;
}

export async function registrarAuditoriaVersao(dados: {
  resultadoId: string;
  status: string;
  nota: number | null;
  aprovado: boolean | null;
  determinismo: unknown;
  auditoria: unknown;
  auditoriaBruta?: string | null;
  motivoInconclusao?: string | null;
  classificacaoFalha?: string | null;
  modeloAuditor?: string | null;
  tokensEntrada?: number;
  tokensSaida?: number;
  custoEstimado?: number;
  criadoPor?: string | null;
}): Promise<AuditoriaVersaoRow> {
  const proxima = await query<{ versao: number }>(
    'select coalesce(max(versao), 0) + 1 as versao from homologacao_auditorias where resultado_id = $1',
    [dados.resultadoId],
  );
  const versao = proxima.rows[0]!.versao;
  const { rows } = await query<AuditoriaVersaoRow>(
    `insert into homologacao_auditorias (
       resultado_id, versao, status, nota, aprovado, determinismo, auditoria,
       auditoria_bruta, motivo_inconclusao, classificacao_falha, modelo_auditor,
       tokens_entrada, tokens_saida, custo_estimado, criado_por
     ) values (
       $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15
     ) returning *`,
    [
      dados.resultadoId, versao, dados.status, dados.nota, dados.aprovado,
      JSON.stringify(Array.isArray(dados.determinismo) ? dados.determinismo : []),
      JSON.stringify(dados.auditoria ?? {}),
      dados.auditoriaBruta ?? null, dados.motivoInconclusao ?? null,
      dados.classificacaoFalha ?? null, dados.modeloAuditor ?? null,
      dados.tokensEntrada ?? 0, dados.tokensSaida ?? 0, dados.custoEstimado ?? 0,
      dados.criadoPor ?? null,
    ],
  );
  return rows[0]!;
}

export async function listarAuditoriasResultado(resultadoId: string): Promise<AuditoriaVersaoRow[]> {
  const { rows } = await query<AuditoriaVersaoRow>(
    'select * from homologacao_auditorias where resultado_id = $1 order by versao desc',
    [resultadoId],
  );
  return rows;
}

export async function listarResultados(execucaoId: string): Promise<ResultadoHomologacaoRow[]> {
  const { rows } = await query<ResultadoHomologacaoRow>(
    'select * from homologacao_resultados where execucao_id = $1 order by categoria, cenario_id, repeticao',
    [execucaoId],
  );
  return rows;
}

export async function buscarResultado(id: string): Promise<ResultadoHomologacaoRow | null> {
  const { rows } = await query<ResultadoHomologacaoRow>('select * from homologacao_resultados where id = $1', [id]);
  return rows[0] ?? null;
}

export async function resumoPorCategoria(execucaoId: string): Promise<Array<Record<string, unknown>>> {
  const { rows } = await query<Record<string, unknown>>(
    `select categoria, count(*)::int as total,
       count(*) filter (where status = 'aprovado')::int as aprovados,
       count(*) filter (where status = 'reprovado')::int as reprovados,
       count(*) filter (where status = 'inconclusivo')::int as inconclusivos,
       round(avg(nota)::numeric, 2) as nota_media
     from homologacao_resultados where execucao_id = $1 group by categoria order by categoria`,
    [execucaoId],
  );
  return rows;
}

export async function listarExecucoesRetomaveis(): Promise<ExecucaoHomologacaoRow[]> {
  const { rows } = await query<ExecucaoHomologacaoRow>(
    `select * from homologacao_execucoes
     where status in ('pendente', 'em_andamento', 'pausada') order by criado_em`,
  );
  return rows;
}
