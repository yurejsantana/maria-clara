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
  tokens_entrada: string;
  tokens_saida: string;
  custo_estimado: string;
  erro: string | null;
  iniciado_em: Date | null;
  concluido_em: Date | null;
}

export async function criarExecucao(dados: {
  nome: string;
  modalidade: string;
  configuracao: Record<string, unknown>;
  totalCenarios: number;
  criadoPor: string | null;
}): Promise<ExecucaoHomologacaoRow> {
  const { rows } = await query<ExecucaoHomologacaoRow>(
    `insert into homologacao_execucoes (nome, modalidade, configuracao, total_cenarios, criado_por)
     values ($1, $2, $3::jsonb, $4, $5) returning *`,
    [dados.nome, dados.modalidade, JSON.stringify(dados.configuracao), dados.totalCenarios, dados.criadoPor],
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
       iniciado_em = coalesce($12, iniciado_em), concluido_em = coalesce($13, concluido_em),
       atualizado_em = now()
     where id = $1 returning *`,
    [id, dados.status ?? null, dados.resumo ? JSON.stringify(dados.resumo) : null,
      dados.executados ?? null, dados.aprovados ?? null, dados.reprovados ?? null,
      dados.inconclusivos ?? null, dados.erros ?? null, dados.tokensEntrada ?? null,
      dados.tokensSaida ?? null, dados.custoEstimado ?? null, dados.iniciadoEm ?? null,
      dados.concluidoEm ?? null],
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
    `insert into homologacao_resultados (execucao_id, cenario_id, categoria, repeticao, status)
     values ($1, $2, $3, $4, $5)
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
       tokens_entrada = coalesce($10, tokens_entrada), tokens_saida = coalesce($11, tokens_saida),
       custo_estimado = coalesce($12, custo_estimado), erro = $13,
       iniciado_em = coalesce($14, iniciado_em), concluido_em = coalesce($15, concluido_em)
     where id = $1 returning *`,
    [id, dados.status, dados.nota ?? null, dados.aprovado ?? null,
      dados.conversa !== undefined ? JSON.stringify(dados.conversa) : null,
      dados.ferramentas !== undefined ? JSON.stringify(dados.ferramentas) : null,
      dados.determinismo !== undefined ? JSON.stringify(dados.determinismo) : null,
      dados.auditoria !== undefined ? JSON.stringify(dados.auditoria) : null,
      dados.diagnostico !== undefined ? JSON.stringify(dados.diagnostico) : null,
      dados.tokensEntrada ?? null, dados.tokensSaida ?? null, dados.custoEstimado ?? null,
      dados.erro ?? null, dados.iniciadoEm ?? null, dados.concluidoEm ?? null],
  );
  return rows[0] ?? null;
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
