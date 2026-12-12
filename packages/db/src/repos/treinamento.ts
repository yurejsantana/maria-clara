import { query, withTransaction } from '../client';

export interface ExemploTreinamentoRow {
  id: string;
  origem: 'laboratorio' | 'homologacao' | 'manual';
  sessao_teste_id: string | null;
  homologacao_resultado_id: string | null;
  mensagem_cliente: string;
  resposta_original: string | null;
  resposta_desejada: string;
  explicacao: string | null;
  marca: 'ton' | 'stone' | 'geral';
  fluxo: string;
  categoria: string;
  contexto: string | null;
  tags: string[];
  status: 'rascunho' | 'aprovado' | 'inativo';
  versao: number;
  criado_por: string | null;
  aprovado_por: string | null;
  aprovado_em: Date | null;
  criado_em: Date;
  atualizado_em: Date;
}

export interface ExemploTreinamentoVersaoRow {
  id: string;
  exemplo_id: string;
  versao: number;
  status: string;
  dados: Record<string, unknown>;
  criado_por: string | null;
  criado_em: Date;
}

export async function listar(filtros: {
  status?: string;
  marca?: string;
  fluxo?: string;
  categoria?: string;
} = {}): Promise<ExemploTreinamentoRow[]> {
  const condicoes: string[] = [];
  const params: unknown[] = [];
  if (filtros.status) {
    params.push(filtros.status);
    condicoes.push(`status = $${params.length}`);
  }
  if (filtros.marca) {
    params.push(filtros.marca);
    condicoes.push(`marca = $${params.length}`);
  }
  if (filtros.fluxo) {
    params.push(filtros.fluxo);
    condicoes.push(`fluxo = $${params.length}`);
  }
  if (filtros.categoria) {
    params.push(filtros.categoria);
    condicoes.push(`categoria = $${params.length}`);
  }
  const where = condicoes.length ? `where ${condicoes.join(' and ')}` : '';
  const { rows } = await query<ExemploTreinamentoRow>(
    `select * from exemplos_treinamento ${where} order by atualizado_em desc limit 200`,
    params,
  );
  return rows;
}

export async function buscar(id: string): Promise<ExemploTreinamentoRow | null> {
  const { rows } = await query<ExemploTreinamentoRow>('select * from exemplos_treinamento where id = $1', [id]);
  return rows[0] ?? null;
}

export async function criar(dados: {
  origem?: 'laboratorio' | 'homologacao' | 'manual';
  sessaoTesteId?: string | null;
  homologacaoResultadoId?: string | null;
  mensagemCliente: string;
  respostaOriginal?: string | null;
  respostaDesejada: string;
  explicacao?: string | null;
  marca?: 'ton' | 'stone' | 'geral';
  fluxo?: string;
  categoria?: string;
  contexto?: string | null;
  tags?: string[];
  status?: 'rascunho' | 'aprovado' | 'inativo';
  atorId: string | null;
}): Promise<ExemploTreinamentoRow> {
  return withTransaction(async (client) => {
    const status = dados.status ?? 'rascunho';
    const { rows } = await client.query<ExemploTreinamentoRow>(
      `insert into exemplos_treinamento (
         origem, sessao_teste_id, homologacao_resultado_id,
         mensagem_cliente, resposta_original, resposta_desejada, explicacao,
         marca, fluxo, categoria, contexto, tags, status, versao,
         criado_por, aprovado_por, aprovado_em
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 1,
         $14::uuid, case when $13::text = 'aprovado' then $14::uuid else null end,
         case when $13::text = 'aprovado' then now() else null end
       ) returning *`,
      [
        dados.origem ?? 'manual',
        dados.sessaoTesteId ?? null,
        dados.homologacaoResultadoId ?? null,
        dados.mensagemCliente,
        dados.respostaOriginal ?? null,
        dados.respostaDesejada,
        dados.explicacao ?? null,
        dados.marca ?? 'geral',
        dados.fluxo ?? 'geral',
        dados.categoria ?? 'geral',
        dados.contexto ?? null,
        dados.tags ?? [],
        status,
        dados.atorId,
      ],
    );
    const exemplo = rows[0]!;
    await client.query(
      `insert into exemplos_treinamento_versoes (exemplo_id, versao, status, dados, criado_por)
       values ($1, 1, $2, $3::jsonb, $4)`,
      [exemplo.id, exemplo.status, JSON.stringify(exemplo), dados.atorId],
    );
    return exemplo;
  });
}

export async function atualizar(
  id: string,
  dados: Partial<{
    mensagemCliente: string;
    respostaOriginal: string | null;
    respostaDesejada: string;
    explicacao: string | null;
    marca: 'ton' | 'stone' | 'geral';
    fluxo: string;
    categoria: string;
    contexto: string | null;
    tags: string[];
    status: 'rascunho' | 'aprovado' | 'inativo';
  }>,
  atorId: string | null,
): Promise<ExemploTreinamentoRow | null> {
  return withTransaction(async (client) => {
    const atual = await client.query<ExemploTreinamentoRow>(
      'select * from exemplos_treinamento where id = $1 for update',
      [id],
    );
    const anterior = atual.rows[0];
    if (!anterior) return null;

    const proximaVersao = anterior.versao + 1;
    const novoStatus = dados.status ?? anterior.status;
    const virouAprovado = novoStatus === 'aprovado' && anterior.status !== 'aprovado';

    const { rows } = await client.query<ExemploTreinamentoRow>(
      `update exemplos_treinamento set
         mensagem_cliente = coalesce($2, mensagem_cliente),
         resposta_original = case when $3::boolean then $4 else resposta_original end,
         resposta_desejada = coalesce($5, resposta_desejada),
         explicacao = case when $6::boolean then $7 else explicacao end,
         marca = coalesce($8, marca),
         fluxo = coalesce($9, fluxo),
         categoria = coalesce($10, categoria),
         contexto = case when $11::boolean then $12 else contexto end,
         tags = coalesce($13, tags),
         status = $14,
         versao = $15,
         aprovado_por = case when $16::boolean then $17::uuid else aprovado_por end,
         aprovado_em = case when $16::boolean then now() else aprovado_em end
       where id = $1
       returning *`,
      [
        id,
        dados.mensagemCliente ?? null,
        dados.respostaOriginal !== undefined,
        dados.respostaOriginal ?? null,
        dados.respostaDesejada ?? null,
        dados.explicacao !== undefined,
        dados.explicacao ?? null,
        dados.marca ?? null,
        dados.fluxo ?? null,
        dados.categoria ?? null,
        dados.contexto !== undefined,
        dados.contexto ?? null,
        dados.tags ?? null,
        novoStatus,
        proximaVersao,
        virouAprovado,
        atorId,
      ],
    );
    const atualizado = rows[0]!;
    await client.query(
      `insert into exemplos_treinamento_versoes (exemplo_id, versao, status, dados, criado_por)
       values ($1, $2, $3, $4::jsonb, $5)`,
      [atualizado.id, proximaVersao, atualizado.status, JSON.stringify(atualizado), atorId],
    );
    return atualizado;
  });
}

export async function listarVersoes(exemploId: string): Promise<ExemploTreinamentoVersaoRow[]> {
  const { rows } = await query<ExemploTreinamentoVersaoRow>(
    `select * from exemplos_treinamento_versoes where exemplo_id = $1 order by versao desc`,
    [exemploId],
  );
  return rows;
}

function tokensSignificativos(texto: string): Set<string> {
  const normalizado = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ');
  const stop = new Set(['para', 'com', 'que', 'uma', 'como', 'mais', 'isso', 'voce', 'sobre', 'aqui', 'quero', 'saber', 'pode', 'qual', 'tem', 'nao', 'sim']);
  return new Set(normalizado.split(/\s+/).filter((t) => t.length >= 3 && !stop.has(t)));
}

/**
 * Recupera no máximo `limite` exemplos APROVADOS relevantes para a mensagem e o
 * contexto comercial atual, controlando relevância e consumo de tokens.
 * Nunca substitui preços, taxas, links ou condições vigentes.
 */
export async function buscarRelevantes(params: {
  mensagemCliente: string;
  marca?: 'ton' | 'stone' | 'geral' | null;
  fluxo?: string | null;
  limite?: number;
}): Promise<ExemploTreinamentoRow[]> {
  const limite = Math.min(Math.max(params.limite ?? 3, 1), 5);
  const marca = params.marca === 'ton' || params.marca === 'stone' ? params.marca : null;
  const fluxo = params.fluxo ?? null;

  const { rows } = await query<ExemploTreinamentoRow>(
    `select * from exemplos_treinamento
     where status = 'aprovado'
       and ($1::text is null or marca = 'geral' or marca = $1)
       and ($2::text is null or fluxo = 'geral' or fluxo = $2)
     order by atualizado_em desc
     limit 60`,
    [marca, fluxo],
  );
  if (!rows.length) return [];

  const tokensMsg = tokensSignificativos(params.mensagemCliente);
  const pontuados = rows.map((row) => {
    let score = 0;
    if (marca && row.marca === marca) score += 3;
    if (fluxo && row.fluxo === fluxo) score += 3;
    const tokensExemplo = tokensSignificativos(
      `${row.mensagem_cliente} ${row.contexto ?? ''} ${row.categoria} ${row.tags.join(' ')}`,
    );
    let intersecao = 0;
    for (const token of tokensMsg) {
      if (tokensExemplo.has(token)) intersecao += 1;
    }
    score += Math.min(intersecao * 2, 10);
    return { row, score, intersecao };
  });

  return pontuados
    .filter((item) => item.intersecao > 0 || (item.score >= 6))
    .sort((a, b) => b.score - a.score)
    .slice(0, limite)
    .map((item) => item.row);
}
