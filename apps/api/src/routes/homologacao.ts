import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CENARIOS_V3_5, CATEGORIAS_HOMOLOGACAO, RUBRICA_V3_5, selecionarCenarios,
} from '@maria-clara/core';
import { auditoriaRepo, homologacaoRepo, inteligenciaRepo } from '@maria-clara/db';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import { estimarExecucao, iniciarExecucao, rodarExecucao } from '../homologacao/servico';

const modalidade = z.enum(['rapido', 'intermediario', 'completo', 'personalizado']);
const configuracaoSchema = z.object({
  nome: z.string().trim().min(3).max(160),
  modalidade: modalidade.default('rapido'),
  categorias: z.array(z.enum(CATEGORIAS_HOMOLOGACAO as [string, ...string[]])).max(20).default([]),
  cenarios: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  modeloMariaClara: z.string().trim().min(2).max(120).default('gpt-4.1-mini'),
  modeloCliente: z.string().trim().min(2).max(120).default('gpt-4.1-mini'),
  modeloAuditor: z.string().trim().min(2).max(120).default('gpt-4.1-mini'),
  conjuntoVersaoId: z.string().uuid().nullish(),
  promptVersaoId: z.string().uuid().nullish(),
  limiteTurnos: z.number().int().min(1).max(20).default(8),
  repeticoes: z.number().int().min(1).max(3).default(1),
  orcamentoMaximo: z.number().positive().max(1000).default(15),
  maxChamadas: z.number().int().min(3).max(120).default(40),
  versaoPrompt: z.string().trim().max(80).default('3.5.0'),
  condicoesComerciais: z.record(z.string(), z.unknown()).default({}),
}).strict();

const estimativaSchema = z.object({
  modalidade: modalidade.default('rapido'),
  categorias: z.array(z.enum(CATEGORIAS_HOMOLOGACAO as [string, ...string[]])).max(20).default([]),
  cenarios: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  repeticoes: z.number().int().min(1).max(3).default(1),
  maxChamadas: z.number().int().min(3).max(120).default(40),
}).strict();

export async function rotasHomologacao(app: FastifyInstance): Promise<void> {
  const somenteGestao = [autenticar, exigirPapel('admin', 'gestor')];
  const registrar = async (
    request: { perfil: { id: string }; ip: string },
    acao: string,
    id: string,
    dados: Record<string, unknown> = {},
  ) => {
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao, entidade: 'homologacao_execucao', entidadeId: id,
      dados, ip: request.ip,
    });
  };
  app.get('/api/v1/homologacao/opcoes', { preHandler: somenteGestao }, async () => {
    const [prompts, conjuntos] = await Promise.all([
      inteligenciaRepo.listarPrompts(),
      inteligenciaRepo.listarTodasVersoesConjuntos(),
    ]);
    const versoes = await Promise.all(prompts.map((prompt) => inteligenciaRepo.listarVersoes(prompt.id)));
    return {
      prompts: prompts.map((prompt, indice) => ({
        id: prompt.id, nome: prompt.nome, escopo: prompt.escopo,
        versaoAtiva: prompt.versao, versoes: (versoes[indice] ?? []).map((versao) => ({
          id: versao.id, versao: versao.versao, ativa: versao.ativo, criadoEm: versao.criado_em,
        })),
      })),
      conjuntos: conjuntos.map((conjunto) => ({
        id: conjunto.id, codigo: conjunto.codigo, nome: conjunto.nome,
        versaoId: conjunto.versao_id, versao: conjunto.versao,
        publicado: conjunto.publicado, blocos: Array.isArray(conjunto.blocos) ? conjunto.blocos.length : 0,
        criadoEm: conjunto.criado_em,
      })),
    };
  });

  app.post('/api/v1/homologacao/estimativa', { preHandler: somenteGestao }, async (request) => {
    const dados = estimativaSchema.parse(request.body);
    return {
      estimativa: await estimarExecucao({
        ...dados,
        categorias: dados.categorias as never,
      }),
    };
  });

  app.get('/api/v1/homologacao/catalogo', { preHandler: somenteGestao }, async () => {
    return {
      cenarios: CENARIOS_V3_5,
      categorias: CATEGORIAS_HOMOLOGACAO,
      rubrica: RUBRICA_V3_5,
      total: CENARIOS_V3_5.length,
    };
  });

  app.get('/api/v1/homologacao/execucoes', { preHandler: somenteGestao }, async () => {
    return { execucoes: await homologacaoRepo.listarExecucoes() };
  });

  app.post('/api/v1/homologacao/execucoes', {
    preHandler: somenteGestao,
  }, async (request, reply) => {
    const dados = configuracaoSchema.parse(request.body);
    const conjunto = dados.conjuntoVersaoId
      ? await inteligenciaRepo.buscarConjuntoVersao(dados.conjuntoVersaoId) : null;
    if (dados.conjuntoVersaoId && !conjunto) {
      throw new HttpError(404, 'Conjunto não encontrado', dados.conjuntoVersaoId, 'urn:maria-clara:nao-encontrado');
    }
    const prompt = dados.promptVersaoId
      ? await inteligenciaRepo.buscarVersao(dados.promptVersaoId) : null;
    if (dados.promptVersaoId && !prompt) {
      throw new HttpError(404, 'Prompt não encontrado', dados.promptVersaoId, 'urn:maria-clara:nao-encontrado');
    }
    const versaoPrompt = conjunto
      ? `${conjunto.codigo} v${conjunto.versao}`
      : prompt ? `${prompt.prompt_nome} v${prompt.versao}` : 'V2 — blocos ativos';
    try {
      const execucao = await iniciarExecucao({
        ...dados,
        categorias: dados.categorias as never,
        conjuntoVersaoId: dados.conjuntoVersaoId ?? null,
        promptVersaoId: dados.promptVersaoId ?? null,
        versaoPrompt,
        conjuntoCodigo: conjunto?.codigo ?? null,
        conjuntoVersao: conjunto?.versao ?? null,
        conjuntoPublicado: conjunto?.publicado ?? null,
        promptNome: prompt?.prompt_nome ?? null,
        promptVersaoNumero: prompt?.versao ?? null,
        promptAtivo: prompt?.ativo ?? null,
      }, request.perfil.id);
      await registrar(request, 'homologacao.iniciar', execucao.id, { modalidade: execucao.modalidade });
      return reply.status(202).send({ execucao });
    } catch (erro) {
      throw new HttpError(422, 'Não foi possível iniciar a homologação', erro instanceof Error ? erro.message : 'verifique a configuração', 'urn:maria-clara:homologacao');
    }
  });

  app.get('/api/v1/homologacao/execucoes/:id', { preHandler: somenteGestao }, async (request) => {
    const { id } = request.params as { id: string };
    const execucao = await homologacaoRepo.buscarExecucao(id);
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    const [resultados, categorias] = await Promise.all([
      homologacaoRepo.listarResultados(id), homologacaoRepo.resumoPorCategoria(id),
    ]);
    const competencias = new Map<string, { soma: number; quantidade: number }>();
    for (const resultado of resultados) {
      const auditoria = resultado.auditoria as { notas?: Array<{ competencia: string; nota: number }> } | null;
      for (const nota of auditoria?.notas ?? []) {
        if (!Number.isFinite(nota.nota)) continue;
        const atual = competencias.get(nota.competencia) ?? { soma: 0, quantidade: 0 };
        atual.soma += nota.nota;
        atual.quantidade += 1;
        competencias.set(nota.competencia, atual);
      }
    }
    return {
      execucao, resultados, categorias,
      competencias: [...competencias.entries()].map(([competencia, valor]) => ({
        competencia, notaMedia: Math.round((valor.soma / valor.quantidade) * 100) / 100, avaliacoes: valor.quantidade,
      })).sort((a, b) => b.notaMedia - a.notaMedia),
    };
  });

  app.post('/api/v1/homologacao/execucoes/:id/pausar', {
    preHandler: somenteGestao,
  }, async (request) => {
    const { id } = request.params as { id: string };
    const execucao = await homologacaoRepo.atualizarExecucao(id, { status: 'pausada' });
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    await registrar(request, 'homologacao.pausar', id);
    return { execucao };
  });

  app.post('/api/v1/homologacao/execucoes/:id/retomar', {
    preHandler: somenteGestao,
  }, async (request) => {
    const { id } = request.params as { id: string };
    const execucao = await homologacaoRepo.atualizarExecucao(id, { status: 'em_andamento' });
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    void rodarExecucao(id);
    await registrar(request, 'homologacao.retomar', id);
    return { execucao };
  });

  app.post('/api/v1/homologacao/execucoes/:id/cancelar', {
    preHandler: somenteGestao,
  }, async (request) => {
    const { id } = request.params as { id: string };
    const execucao = await homologacaoRepo.atualizarExecucao(id, { status: 'cancelada', concluidoEm: new Date() });
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    await registrar(request, 'homologacao.cancelar', id);
    return { execucao };
  });

  app.post('/api/v1/homologacao/execucoes/:id/reexecutar-reprovados', {
    preHandler: somenteGestao,
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const execucao = await homologacaoRepo.buscarExecucao(id);
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    const resultados = await homologacaoRepo.listarResultados(id);
    const ids = [...new Set(resultados
      .filter((item) => ['reprovado', 'inconclusivo', 'erro_infrastructure', 'erro_infraestrutura'].includes(item.status))
      .map((item) => item.cenario_id))];
    if (ids.length === 0) throw new HttpError(422, 'Nada para reexecutar', 'Não há cenários reprovados ou inconclusivos', 'urn:maria-clara:homologacao');
    const configuracao = execucao.configuracao as unknown as Parameters<typeof iniciarExecucao>[0];
    const nova = await iniciarExecucao({
      ...configuracao,
      nome: `${execucao.nome} — reexecução de reprovados`,
      modalidade: 'personalizado',
      cenarios: ids,
      categorias: [],
    }, request.perfil.id);
    await registrar(request, 'homologacao.reexecutar_reprovados', nova.id, { origem: id, cenarios: ids });
    return reply.status(202).send({ execucao: nova });
  });

  app.get('/api/v1/homologacao/execucoes/:id/diagnostico', { preHandler: somenteGestao }, async (request) => {
    const { id } = request.params as { id: string };
    const resultados = await homologacaoRepo.listarResultados(id);
    const contagem: Record<string, number> = {};
    const origens: Record<string, number> = {};
    const recomendacoes: string[] = [];
    for (const resultado of resultados) {
      const determinismo = Array.isArray(resultado.determinismo) ? resultado.determinismo as Array<Record<string, unknown>> : [];
      for (const item of determinismo) {
        if (item.status === 'reprovado') contagem[String(item.id)] = (contagem[String(item.id)] ?? 0) + 1;
      }
      const auditoria = resultado.auditoria as Record<string, unknown> | null;
      if (auditoria && Array.isArray(auditoria.origemProvavel)) {
        for (const origem of auditoria.origemProvavel) origens[String(origem)] = (origens[String(origem)] ?? 0) + 1;
      }
      if (auditoria && Array.isArray(auditoria.recomendacoes)) {
        for (const recomendacao of auditoria.recomendacoes.slice(0, 2)) recomendacoes.push(String(recomendacao));
      }
    }
    const causas: Record<string, { causa: string; sugestao: string }> = {
      link_somente_apos_intencao: { causa: 'prompt ou ferramenta liberou link antes da confirmação', sugestao: 'revisar autorização de link no prompt e no validador' },
      integridade_do_link: { causa: 'resposta alterou ou inventou URL', sugestao: 'reforçar uso exclusivo da ferramenta e testar URLs longas' },
      valores_autorizados: { causa: 'prompt ou modelo apresentou valor sem fonte', sugestao: 'revisar instrução de preço e cálculo determinístico' },
      parcelas_autorizadas: { causa: 'parcela inventada ou acima da condição', sugestao: 'revisar cálculo de parcelamento e autorizações' },
      stone_fora_sem_oportunidade: { causa: 'classificação territorial ou ferramenta criou oportunidade indevida', sugestao: 'revisar fluxo stone_fora_territorio e isolamento de CRM' },
      stone_fora_sem_oferta_ton: { causa: 'modelo desviou cliente Stone para oferta Ton', sugestao: 'reforçar encaminhamento ao canal oficial no prompt' },
      canal_oficial_sem_invencao: { causa: 'contato não veio de canal ativo e validado', sugestao: 'revisar cadastro de canais e injeção no contexto' },
      dados_sensiveis_protegidos: { causa: 'dado sensível apareceu em claro', sugestao: 'revisar mascaramento e instrução de segurança' },
      sem_confirmacao_falsa: { causa: 'modelo afirmou ação sem ferramenta que sustente', sugestao: 'reforçar proibição de confirmação sem execução real' },
      sem_respostas_duplicadas: { causa: 'memória ou prompt repetiu resposta', sugestao: 'revisar continuidade e variação natural' },
      isolamento_sem_integracao_real: { causa: 'ferramenta externa foi acionada em simulação', sugestao: 'revisar isolamento do laboratório' },
    };
    return {
      execucaoId: id,
      falhasDeterministicas: Object.entries(contagem).sort((a, b) => b[1] - a[1]).map(([falhaId, ocorrencias]) => ({
        id: falhaId, ocorrencias,
        causaProvavel: causas[falhaId]?.causa ?? 'causa não mapeada',
        sugestao: causas[falhaId]?.sugestao ?? 'investigar conversa e ferramentas do cenário',
      })),
      origensProvaveis: Object.entries(origens).sort((a, b) => b[1] - a[1]).map(([origem, ocorrencias]) => ({ origem, ocorrencias })),
      recomendacoes: [...new Set(recomendacoes)].slice(0, 30),
      revisaoHumanaPendente: true,
      aviso: 'diagnóstico é sugestão para revisão humana; nenhuma regra, prompt ou código é alterado automaticamente.',
    };
  });

  app.get('/api/v1/homologacao/comparar', { preHandler: somenteGestao }, async (request) => {
    const { a, b } = request.query as { a?: string; b?: string };
    if (!a || !b) throw new HttpError(422, 'Comparação inválida', 'Informe as execuções a e b', 'urn:maria-clara:validacao');
    const [primeira, segunda] = await Promise.all([homologacaoRepo.buscarExecucao(a), homologacaoRepo.buscarExecucao(b)]);
    if (!primeira || !segunda) throw new HttpError(404, 'Execução não encontrada', a, 'urn:maria-clara:nao-encontrado');
    const [r1, r2] = await Promise.all([homologacaoRepo.listarResultados(a), homologacaoRepo.listarResultados(b)]);
    const porCenario = (resultados: typeof r1) => new Map(resultados.map((item) => [item.cenario_id, item]));
    const mapa1 = porCenario(r1);
    const mapa2 = porCenario(r2);
    const ids = [...new Set([...mapa1.keys(), ...mapa2.keys()])];
    const regressoes: Array<Record<string, unknown>> = [];
    const corrigidos: Array<Record<string, unknown>> = [];
    for (const cenarioId of ids) {
      const antes = mapa1.get(cenarioId);
      const depois = mapa2.get(cenarioId);
      if (antes?.status === 'aprovado' && depois && depois.status !== 'aprovado') {
        regressoes.push({ cenarioId, antes: antes.status, depois: depois.status });
      }
      if (antes && antes.status !== 'aprovado' && depois?.status === 'aprovado') {
        corrigidos.push({ cenarioId, antes: antes.status, depois: depois.status });
      }
    }
    const resumo1 = primeira.resumo as Record<string, number>;
    const resumo2 = segunda.resumo as Record<string, number>;
    const rubricasIguais = (primeira.configuracao as unknown as Record<string, unknown>).versaoRubrica
      === (segunda.configuracao as unknown as Record<string, unknown>).versaoRubrica;
    return {
      execucoes: [primeira, segunda],
      variacao: {
        aprovacao: Number(resumo2.percentualAprovacao ?? 0) - Number(resumo1.percentualAprovacao ?? 0),
        notaMedia: Number(resumo2.notaMedia ?? 0) - Number(resumo1.notaMedia ?? 0),
        custo: Number(segunda.custo_estimado) - Number(primeira.custo_estimado),
        tokens: (Number(segunda.tokens_entrada) + Number(segunda.tokens_saida))
          - (Number(primeira.tokens_entrada) + Number(primeira.tokens_saida)),
      },
      regressoes, corrigidos,
      limitacao: rubricasIguais ? null : 'execuções usam rubricas diferentes; compare com cautela',
    };
  });

  app.get('/api/v1/homologacao/execucoes/:id/exportar', { preHandler: somenteGestao }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { formato } = request.query as { formato?: string };
    const execucao = await homologacaoRepo.buscarExecucao(id);
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    const resultados = await homologacaoRepo.listarResultados(id);
    if (formato === 'csv') {
      const linhas = [
        'cenario,categoria,repeticao,status,nota,aprovado,custo',
        ...resultados.map((item) => [item.cenario_id, item.categoria, item.repeticao, item.status,
          item.nota ?? '', item.aprovado ?? '', item.custo_estimado].join(',')),
      ];
      reply.header('content-type', 'text/csv; charset=utf-8');
      reply.header('content-disposition', `attachment; filename="homologacao-${id}.csv"`);
      return linhas.join('\n');
    }
    if (formato === 'json') return { execucao, resultados };
    const linhas = [
      `# Homologação ${execucao.nome}`,
      '',
      `- status: ${execucao.status}`,
      `- modalidade: ${execucao.modalidade}`,
      `- modelo da maria clara: ${String((execucao.configuracao as unknown as Record<string, unknown>).modeloMariaClara ?? '—')}`,
      `- versão de prompt: ${String((execucao.configuracao as unknown as Record<string, unknown>).versaoPrompt ?? '—')}`,
      `- rubrica: ${String((execucao.configuracao as unknown as Record<string, unknown>).versaoRubrica ?? '—')}`,
      `- executados: ${execucao.executados}/${execucao.total_cenarios}`,
      `- aprovados: ${execucao.aprovados}`,
      `- reprovados: ${execucao.reprovados}`,
      `- inconclusivos: ${execucao.inconclusivos}`,
      `- custo estimado: US$ ${Number(execucao.custo_estimado).toFixed(4)}`,
      `- critérios atingidos: ${(execucao.resumo as { criterios?: { aprovado?: boolean } }).criterios?.aprovado ? 'sim' : 'não'}`,
      '',
      '| cenário | categoria | status | nota |',
      '|---|---|---|---|',
      ...resultados.map((item) => `| ${item.cenario_id} | ${item.categoria} | ${item.status} | ${item.nota ?? '—'} |`),
      '',
      '## falhas e justificativas',
      '',
      ...resultados.filter((item) => item.status !== 'aprovado').flatMap((item) => {
        const auditoria = item.auditoria as { justificativa?: string; falhasCriticas?: string[]; recomendacoes?: string[] } | null;
        const determinismo = Array.isArray(item.determinismo)
          ? (item.determinismo as Array<Record<string, unknown>>).filter((verificacao) => verificacao.status === 'reprovado')
          : [];
        return [
          `### ${item.cenario_id} — ${item.status}`,
          `- erro: ${item.erro ?? 'não informado'}`,
          `- justificativa: ${auditoria?.justificativa ?? 'não informada'}`,
          `- falhas críticas: ${(auditoria?.falhasCriticas ?? []).join('; ') || 'nenhuma'}`,
          `- verificações reprovadas: ${determinismo.map((verificacao) => `${String(verificacao.id)} (${String(verificacao.evidencia ?? '')})`).join('; ') || 'nenhuma'}`,
          `- recomendações: ${(auditoria?.recomendacoes ?? []).join('; ') || 'nenhuma'}`,
          '',
        ];
      }),
    ];
    reply.header('content-type', 'text/markdown; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="homologacao-${id}.md"`);
    return linhas.join('\n');
  });

  app.get('/api/v1/homologacao/cenarios', { preHandler: somenteGestao }, async (request) => {
    const { modalidade: mod, categoria } = request.query as { modalidade?: string; categoria?: string };
    return {
      cenarios: selecionarCenarios({
        modalidade: modalidade.safeParse(mod).success ? mod as never : 'completo',
        categorias: categoria ? [categoria as never] : [],
      }),
    };
  });
}
