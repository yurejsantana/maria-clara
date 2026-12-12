import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../client';

export interface PromptRow {
  id: string; nome: string; escopo: string; descricao: string | null; ativo: boolean;
  versao_id: string | null; versao: number | null; conteudo: string | null; versao_criada_em: Date | null;
}
export interface PromptVersaoRow {
  id: string; prompt_id: string; versao: number; conteudo: string; ativo: boolean;
  criado_por: string | null; criado_em: Date; autor_nome?: string | null;
}
export interface SessaoTesteRow {
  id: string; nome: string; lead_id: string; prompt_versao_id: string | null; criado_por: string | null;
  conjunto_versao_id: string | null;
  criado_em: Date; encerrado_em: Date | null; modo: 'simulado' | 'openai'; modelo: string | null;
  prompt_rascunho: Record<string, string> | null; memoria: Record<string, unknown>; resumo: string | null;
  tokens_entrada: number; tokens_saida: number; custo_estimado: string; avaliacao: string | null;
  observacoes: string | null; atualizado_em: Date; lead?: Record<string, unknown>;
  prompt_nome?: string | null; prompt_versao?: number | null;
  conjunto_codigo?: string | null; conjunto_versao?: number | null;
}

export interface ConjuntoPromptRow {
  id: string; codigo: string; nome: string; descricao: string | null; ativo: boolean;
  versao_id: string | null; versao: number | null; blocos: Array<{ nome: string; conteudo: string }> | null;
  publicado: boolean | null; criado_em: Date | null;
}
export interface MensagemTesteRow {
  id: string; sessao_id: string; ordem: number; papel: string; conteudo: string; partes: unknown;
  midias: unknown;
  ferramentas: unknown; bloqueios: unknown; correcoes: number; tokens_entrada: number;
  tokens_saida: number; custo_estimado: string; modelo: string | null; simulado: boolean;
  diagnostico: Record<string, unknown>; criado_em: Date;
}

const COLUNAS_PROMPT = `p.id, p.nome, p.escopo, p.descricao, p.ativo,
  v.id as versao_id, v.versao, v.conteudo, v.criado_em as versao_criada_em`;

export async function listarPrompts(): Promise<PromptRow[]> {
  const { rows } = await query<PromptRow>(
    `select ${COLUNAS_PROMPT} from prompts p
     left join prompt_versoes v on v.prompt_id = p.id and v.ativo
     where p.ativo order by p.escopo, p.nome`,
  );
  return rows;
}

export async function buscarPrompt(id: string): Promise<PromptRow | null> {
  const { rows } = await query<PromptRow>(
    `select ${COLUNAS_PROMPT} from prompts p
     left join prompt_versoes v on v.prompt_id = p.id and v.ativo where p.id = $1`, [id],
  );
  return rows[0] ?? null;
}

export async function listarVersoes(promptId: string): Promise<PromptVersaoRow[]> {
  const { rows } = await query<PromptVersaoRow>(
    `select v.id, v.prompt_id, v.versao, v.conteudo, v.ativo, v.criado_por, v.criado_em, pf.nome as autor_nome
     from prompt_versoes v left join perfis pf on pf.id = v.criado_por
     where v.prompt_id = $1 order by v.versao desc`, [promptId],
  );
  return rows;
}

export async function buscarVersao(id: string): Promise<(PromptVersaoRow & { prompt_nome: string }) | null> {
  const { rows } = await query<PromptVersaoRow & { prompt_nome: string }>(
    `select v.id, v.prompt_id, v.versao, v.conteudo, v.ativo, v.criado_por, v.criado_em, p.nome as prompt_nome
     from prompt_versoes v join prompts p on p.id = v.prompt_id where v.id = $1`, [id],
  );
  return rows[0] ?? null;
}

export async function listarConjuntos(): Promise<ConjuntoPromptRow[]> {
  const { rows } = await query<ConjuntoPromptRow>(
    `select c.id, c.codigo, c.nome, c.descricao, c.ativo,
       v.id as versao_id, v.versao, v.blocos, v.publicado, v.criado_em
     from conjuntos_prompt c
     left join conjuntos_prompt_versoes v on v.conjunto_id = c.id
       and (v.publicado or v.versao = (select max(v2.versao) from conjuntos_prompt_versoes v2 where v2.conjunto_id = c.id))
     where c.ativo order by c.nome, v.versao desc`,
  );
  return rows;
}

export async function listarTodasVersoesConjuntos(): Promise<ConjuntoPromptRow[]> {
  const { rows } = await query<ConjuntoPromptRow>(
    `select c.id, c.codigo, c.nome, c.descricao, c.ativo,
       v.id as versao_id, v.versao, v.blocos, v.publicado, v.criado_em
     from conjuntos_prompt c
     left join conjuntos_prompt_versoes v on v.conjunto_id = c.id
     where c.ativo
     order by c.codigo, v.versao desc`,
  );
  return rows;
}

export async function buscarConjuntoVersao(id: string): Promise<(ConjuntoPromptRow & { codigo: string; blocos: Array<{ nome: string; conteudo: string }> }) | null> {
  const { rows } = await query<ConjuntoPromptRow & { codigo: string; blocos: Array<{ nome: string; conteudo: string }> }>(
    `select c.id, c.codigo, c.nome, c.descricao, c.ativo, v.id as versao_id, v.versao, v.blocos, v.publicado, v.criado_em
     from conjuntos_prompt_versoes v join conjuntos_prompt c on c.id = v.conjunto_id where v.id = $1`, [id],
  );
  return rows[0] ?? null;
}

export async function criarConjuntoVersao(
  conjuntoId: string,
  blocos: Array<{ nome: string; conteudo: string }>,
  criadoPor: string | null,
): Promise<ConjuntoPromptRow> {
  return withTransaction(async (client) => {
    const conjunto = await client.query('select id from conjuntos_prompt where id = $1 and ativo', [conjuntoId]);
    if (!conjunto.rowCount) throw new Error('CONJUNTO_NAO_ENCONTRADO');
    const proxima = await client.query<{ proxima: number }>(
      'select coalesce(max(versao), 0) + 1 as proxima from conjuntos_prompt_versoes where conjunto_id = $1', [conjuntoId],
    );
    const { rows } = await client.query<ConjuntoPromptRow>(
      `insert into conjuntos_prompt_versoes (conjunto_id, versao, blocos, publicado, criado_por)
       values ($1, $2, $3::jsonb, false, $4) returning id, versao, blocos, publicado, criado_em`,
      [conjuntoId, proxima.rows[0]?.proxima ?? 1, JSON.stringify(blocos), criadoPor],
    );
    return rows[0]!;
  });
}

export async function publicarConjuntoVersao(conjuntoId: string, versaoId: string): Promise<ConjuntoPromptRow | null> {
  return withTransaction(async (client) => {
    const alvo = await client.query<ConjuntoPromptRow>(
      'select id, versao, blocos, publicado, criado_em from conjuntos_prompt_versoes where id = $1 and conjunto_id = $2',
      [versaoId, conjuntoId],
    );
    if (!alvo.rowCount) return null;
    await client.query('update conjuntos_prompt_versoes set publicado = false where conjunto_id = $1 and publicado', [conjuntoId]);
    const { rows } = await client.query<ConjuntoPromptRow>(
      `update conjuntos_prompt_versoes set publicado = true, publicado_em = now()
       where id = $1 returning id, versao, blocos, publicado, criado_em`, [versaoId],
    );
    return rows[0]!;
  });
}

export async function garantirConjuntoV3(blocos: Array<{ nome: string; conteudo: string }>): Promise<void> {
  const conjunto = await query<{ id: string }>(
    `insert into conjuntos_prompt (codigo, nome, descricao)
     values ('v3_comercial', 'V3 — inteligência comercial', 'Candidato à homologação; não publicado automaticamente.')
     on conflict (codigo) do update set nome = excluded.nome returning id`,
  );
  const id = conjunto.rows[0]?.id;
  if (!id) return;
  const existente = await query<{ id: string; versao: number; blocos: unknown }>(
    'select id, versao, blocos from conjuntos_prompt_versoes where conjunto_id = $1 order by versao desc limit 1',
    [id],
  );
  if (!existente.rowCount) {
    await query(
      `insert into conjuntos_prompt_versoes (conjunto_id, versao, blocos, publicado)
       values ($1, 1, $2::jsonb, false)`, [id, JSON.stringify(blocos)],
    );
    return;
  }
  const ultima = existente.rows[0]!;
  if (JSON.stringify(ultima.blocos) !== JSON.stringify(blocos)) {
    await query(
      `insert into conjuntos_prompt_versoes (conjunto_id, versao, blocos, publicado)
       values ($1, $2, $3::jsonb, false)`,
      [id, ultima.versao + 1, JSON.stringify(blocos)],
    );
  }
}

export async function criarVersao(
  promptId: string,
  conteudo: string,
  criadoPor: string | null,
  ativar = false,
): Promise<PromptVersaoRow> {
  return withTransaction(async (client) => {
    const prompt = await client.query('select id from prompts where id = $1 and ativo', [promptId]);
    if (!prompt.rowCount) throw new Error('PROMPT_NAO_ENCONTRADO');
    const proxima = await client.query<{ proxima: number }>(
      'select coalesce(max(versao), 0) + 1 as proxima from prompt_versoes where prompt_id = $1', [promptId],
    );
    const versao = proxima.rows[0]?.proxima ?? 1;
    if (ativar) {
      await client.query('update prompt_versoes set ativo = false where prompt_id = $1 and ativo', [promptId]);
    }
    const { rows } = await client.query<PromptVersaoRow>(
      `insert into prompt_versoes (prompt_id, versao, conteudo, ativo, criado_por)
       values ($1, $2, $3, $4, $5) returning id, prompt_id, versao, conteudo, ativo, criado_por, criado_em`,
      [promptId, versao, conteudo.trim(), ativar, criadoPor],
    );
    return rows[0]!;
  });
}

export async function ativarVersao(promptId: string, versaoId: string): Promise<PromptVersaoRow | null> {
  return withTransaction(async (client) => {
    const alvo = await client.query<PromptVersaoRow>(
      'select id, prompt_id, versao, conteudo, ativo, criado_por, criado_em from prompt_versoes where id = $1 and prompt_id = $2',
      [versaoId, promptId],
    );
    if (!alvo.rowCount) return null;
    await client.query('update prompt_versoes set ativo = false where prompt_id = $1 and ativo', [promptId]);
    const { rows } = await client.query<PromptVersaoRow>(
      'update prompt_versoes set ativo = true where id = $1 returning id, prompt_id, versao, conteudo, ativo, criado_por, criado_em',
      [versaoId],
    );
    return rows[0]!;
  });
}

export async function criarLeadTeste(nome: string): Promise<string> {
  const { rows } = await query<{ id: string }>(
    `insert into leads (telefone, nome, origem, is_teste, status_ia, atribuicao)
     values ($1, $2, 'teste', true, 'pausada', '{"laboratorio":true}'::jsonb) returning id`,
    [`teste:${randomUUID()}`, nome.slice(0, 200)],
  );
  return rows[0]!.id;
}

export async function criarSessao(dados: {
  nome: string; promptVersaoId: string | null; criadoPor: string | null;
  modo: 'simulado' | 'openai'; modelo: string | null; promptRascunho: Record<string, string> | null;
  conjuntoVersaoId?: string | null;
}): Promise<SessaoTesteRow> {
  const leadId = await criarLeadTeste(dados.nome);
  const { rows } = await query<SessaoTesteRow>(
    `insert into sessoes_teste (nome, lead_id, prompt_versao_id, conjunto_versao_id, criado_por, modo, modelo, prompt_rascunho)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [dados.nome, leadId, dados.promptVersaoId, dados.conjuntoVersaoId ?? null, dados.criadoPor,
      dados.modo, dados.modelo, dados.promptRascunho ? JSON.stringify(dados.promptRascunho) : null],
  );
  return rows[0]!;
}

export async function listarSessoes(limite = 30): Promise<SessaoTesteRow[]> {
  const { rows } = await query<SessaoTesteRow>(
    `select s.*, l.nome as lead_nome, l.cidade as lead_cidade, l.perfil as lead_perfil,
       p.nome as prompt_nome, v.versao as prompt_versao
       , cv.versao as conjunto_versao, cp.codigo as conjunto_codigo
     from sessoes_teste s join leads l on l.id = s.lead_id
     left join prompt_versoes v on v.id = s.prompt_versao_id
     left join prompts p on p.id = v.prompt_id
     left join conjuntos_prompt_versoes cv on cv.id = s.conjunto_versao_id
     left join conjuntos_prompt cp on cp.id = cv.conjunto_id
     order by s.criado_em desc limit $1`, [Math.min(Math.max(limite, 1), 100)],
  );
  return rows;
}

export async function buscarSessao(id: string): Promise<SessaoTesteRow | null> {
  const { rows } = await query<SessaoTesteRow>(
    `select s.*, l.nome as lead_nome, l.cidade as lead_cidade, l.perfil as lead_perfil,
       p.nome as prompt_nome, v.versao as prompt_versao
       , cv.versao as conjunto_versao, cp.codigo as conjunto_codigo
     from sessoes_teste s join leads l on l.id = s.lead_id
     left join prompt_versoes v on v.id = s.prompt_versao_id
     left join prompts p on p.id = v.prompt_id
     left join conjuntos_prompt_versoes cv on cv.id = s.conjunto_versao_id
     left join conjuntos_prompt cp on cp.id = cv.conjunto_id where s.id = $1`, [id],
  );
  return rows[0] ?? null;
}

export async function listarMensagens(sessaoId: string): Promise<MensagemTesteRow[]> {
  const { rows } = await query<MensagemTesteRow>(
    'select * from mensagens_teste where sessao_id = $1 order by ordem', [sessaoId],
  );
  return rows;
}

export async function proximaOrdem(sessaoId: string): Promise<number> {
  const { rows } = await query<{ ordem: number }>(
    'select coalesce(max(ordem), 0) + 1 as ordem from mensagens_teste where sessao_id = $1', [sessaoId],
  );
  return rows[0]?.ordem ?? 1;
}

export async function inserirMensagem(dados: {
  sessaoId: string; ordem: number; papel: 'cliente' | 'maria_clara' | 'sistema'; conteudo: string;
  partes?: unknown; midias?: unknown; ferramentas?: unknown; bloqueios?: unknown; correcoes?: number;
  tokensEntrada?: number; tokensSaida?: number; custoEstimado?: number; modelo?: string | null;
  simulado?: boolean; diagnostico?: Record<string, unknown>;
}): Promise<MensagemTesteRow> {
  const { rows } = await query<MensagemTesteRow>(
    `insert into mensagens_teste
      (sessao_id, ordem, papel, conteudo, partes, midias, ferramentas, bloqueios, correcoes, tokens_entrada, tokens_saida, custo_estimado, modelo, simulado, diagnostico)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15::jsonb) returning *`,
    [dados.sessaoId, dados.ordem, dados.papel, dados.conteudo, JSON.stringify(dados.partes ?? []),
      JSON.stringify(dados.midias ?? []), JSON.stringify(dados.ferramentas ?? []),
      JSON.stringify(dados.bloqueios ?? []), dados.correcoes ?? 0,
      dados.tokensEntrada ?? 0, dados.tokensSaida ?? 0, dados.custoEstimado ?? 0, dados.modelo ?? null,
      dados.simulado ?? true, JSON.stringify(dados.diagnostico ?? {})],
  );
  return rows[0]!;
}

export async function atualizarSessao(id: string, dados: {
  memoria?: Record<string, unknown>; resumo?: string | null; tokensEntrada?: number; tokensSaida?: number;
  custoEstimado?: number; modelo?: string | null;
}): Promise<void> {
  await query(
    `update sessoes_teste set
      memoria = coalesce($2::jsonb, memoria), resumo = coalesce($3, resumo),
      tokens_entrada = coalesce($4, tokens_entrada), tokens_saida = coalesce($5, tokens_saida),
      custo_estimado = coalesce($6, custo_estimado), modelo = coalesce($7, modelo)
     where id = $1`,
    [id, dados.memoria === undefined ? null : JSON.stringify(dados.memoria), dados.resumo ?? null,
      dados.tokensEntrada ?? null, dados.tokensSaida ?? null, dados.custoEstimado ?? null, dados.modelo ?? null],
  );
}

export async function reiniciarSessao(id: string): Promise<void> {
  await query(
    `update sessoes_teste set memoria = '{}'::jsonb, resumo = null, tokens_entrada = 0,
      tokens_saida = 0, custo_estimado = 0, avaliacao = null, observacoes = null where id = $1`, [id],
  );
  await query('delete from mensagens_teste where sessao_id = $1', [id]);
}

export async function avaliarSessao(dados: {
  sessaoId: string; mensagemId: string | null; avaliacao: 'satisfatoria' | 'insatisfatoria';
  observacoes: string | null; criadoPor: string | null;
}): Promise<void> {
  await query(
    `insert into avaliacoes_laboratorio (sessao_id, mensagem_id, avaliacao, observacoes, criado_por)
     values ($1, $2, $3, $4, $5)`,
    [dados.sessaoId, dados.mensagemId, dados.avaliacao, dados.observacoes, dados.criadoPor],
  );
  await query('update sessoes_teste set avaliacao = $2, observacoes = $3 where id = $1',
    [dados.sessaoId, dados.avaliacao, dados.observacoes]);
}

export async function listarAvaliacoes(sessaoId: string): Promise<Record<string, unknown>[]> {
  const { rows } = await query('select * from avaliacoes_laboratorio where sessao_id = $1 order by criado_em desc', [sessaoId]);
  return rows;
}

export async function usoMensal(modo?: 'simulado' | 'openai'): Promise<{ custo: number; sessoes: number; tokensEntrada: number; tokensSaida: number }> {
  const { rows } = await query<{ custo: string; sessoes: string; entrada: string; saida: string }>(
    `select coalesce(sum(m.custo_estimado), 0)::text as custo,
       count(distinct s.id)::text as sessoes,
       coalesce(sum(m.tokens_entrada), 0)::text as entrada,
       coalesce(sum(m.tokens_saida), 0)::text as saida
     from mensagens_teste m join sessoes_teste s on s.id = m.sessao_id
     where s.criado_em >= date_trunc('month', now())
       and ($1::text is null or s.modo = $1)`,
    [modo ?? null],
  );
  const row = rows[0];
  return {
    custo: Number(row?.custo ?? 0), sessoes: Number(row?.sessoes ?? 0),
    tokensEntrada: Number(row?.entrada ?? 0), tokensSaida: Number(row?.saida ?? 0),
  };
}

export async function listarObjecoes(): Promise<Record<string, unknown>[]> {
  const { rows } = await query('select * from objecoes order by categoria, atualizado_em desc');
  return rows;
}

export async function salvarObjecao(dados: {
  id?: string | null; categoria: string; gatilhos: string[]; orientacao: string; exemplo: string | null; ativo: boolean;
}): Promise<Record<string, unknown>> {
  if (dados.id) {
    const { rows } = await query(
      `update objecoes set categoria = $2, gatilhos = $3, orientacao = $4, exemplo = $5, ativo = $6,
       atualizado_em = now() where id = $1 returning *`,
      [dados.id, dados.categoria, dados.gatilhos, dados.orientacao, dados.exemplo, dados.ativo],
    );
    return rows[0]!;
  }
  const { rows } = await query(
    `insert into objecoes (categoria, gatilhos, orientacao, exemplo, ativo) values ($1,$2,$3,$4,$5) returning *`,
    [dados.categoria, dados.gatilhos, dados.orientacao, dados.exemplo, dados.ativo],
  );
  return rows[0]!;
}

export async function listarConhecimento(): Promise<Record<string, unknown>[]> {
  const { rows } = await query('select * from base_conhecimento order by atualizado_em desc');
  return rows;
}

export async function buscarConhecimento(termo: string, marca?: string | null): Promise<Record<string, unknown>[]> {
  const limpo = termo.trim().slice(0, 100);
  const marcaValida = marca === 'ton' || marca === 'stone' ? marca : null;
  const padrao = `%${limpo}%`;
  const { rows } = await query(
    `select id, titulo, conteudo, marca, tags from base_conhecimento
     where ativo
       and (
         $1 = ''
         or titulo ilike $2
         or conteudo ilike $2
         or exists (select 1 from unnest(tags) as t where t ilike $2)
         or busca @@ plainto_tsquery('portuguese', $1)
       )
       and ($3::marca is null or marca is null or marca = $3::marca)
     order by
       case when $3::marca is not null and marca = $3::marca then 0 else 1 end,
       atualizado_em desc
     limit 10`,
    [limpo, padrao, marcaValida],
  );
  return rows;
}

export async function salvarConhecimento(dados: {
  id?: string | null; titulo: string; conteudo: string; marca: 'ton' | 'stone' | null;
  tags: string[]; ativo: boolean;
}): Promise<Record<string, unknown>> {
  if (dados.id) {
    const { rows } = await query(
      `update base_conhecimento set titulo = $2, conteudo = $3, marca = $4, tags = $5, ativo = $6,
       atualizado_em = now() where id = $1 returning *`,
      [dados.id, dados.titulo, dados.conteudo, dados.marca, dados.tags, dados.ativo],
    );
    return rows[0]!;
  }
  const { rows } = await query(
    `insert into base_conhecimento (titulo, conteudo, marca, tags, ativo) values ($1,$2,$3,$4,$5) returning *`,
    [dados.titulo, dados.conteudo, dados.marca, dados.tags, dados.ativo],
  );
  return rows[0]!;
}
