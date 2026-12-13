import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CENARIOS_V3_5, CATEGORIAS_HOMOLOGACAO, RUBRICA_V3_5, selecionarCenarios,
  type AuditoriaQualitativa, type ResumoExecucao, type VerificacaoDeterministica,
} from '@maria-clara/core';
import { auditoriaRepo, homologacaoRepo, inteligenciaRepo } from '@maria-clara/db';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import {
  estimarExecucao,
  iniciarExecucao,
  reprocessarAuditoriaResultado,
  reprocessarAuditoriasExecucao,
  rodarExecucao,
} from '../homologacao/servico';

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
  versaoPrompt: z.string().trim().max(80).default('3.6.0'),
  condicoesComerciais: z.record(z.string(), z.unknown()).default({}),
}).strict();

const estimativaSchema = z.object({
  modalidade: modalidade.default('rapido'),
  categorias: z.array(z.enum(CATEGORIAS_HOMOLOGACAO as [string, ...string[]])).max(20).default([]),
  cenarios: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  repeticoes: z.number().int().min(1).max(3).default(1),
  maxChamadas: z.number().int().min(3).max(120).default(40),
}).strict();

const reexecutarSchema = z.object({
  modo: z.enum(['reprovados', 'inconclusivos', 'falha_critica', 'selecionados', 'cenario']).default('reprovados'),
  cenarios: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
  nome: z.string().trim().min(3).max(160).optional(),
  conjuntoVersaoId: z.string().uuid().nullish(),
  promptVersaoId: z.string().uuid().nullish(),
}).strict();

const reprocessarLoteSchema = z.object({
  somenteInconclusivos: z.boolean().default(true),
  resultadoIds: z.array(z.string().uuid()).max(200).optional(),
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
    // jsonb legado pode trazer determinismo/conversa/ferramentas como objeto.
    // A tela espera listas; normalizamos na borda sem alterar o histórico gravado.
    const resultadosNormalizados = resultados.map((resultado) => ({
      ...resultado,
      conversa: Array.isArray(resultado.conversa) ? resultado.conversa : [],
      ferramentas: Array.isArray(resultado.ferramentas) ? resultado.ferramentas : [],
      determinismo: Array.isArray(resultado.determinismo) ? resultado.determinismo : [],
    }));
    const competencias = new Map<string, { soma: number; quantidade: number }>();
    for (const resultado of resultadosNormalizados) {
      const auditoria = resultado.auditoria as { notas?: Array<{ competencia: string; nota: number }> } | null;
      const notas = Array.isArray(auditoria?.notas) ? auditoria.notas : [];
      for (const nota of notas) {
        if (!Number.isFinite(nota.nota)) continue;
        const atual = competencias.get(nota.competencia) ?? { soma: 0, quantidade: 0 };
        atual.soma += nota.nota;
        atual.quantidade += 1;
        competencias.set(nota.competencia, atual);
      }
    }
    return {
      execucao, resultados: resultadosNormalizados, categorias,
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

  // Reexecução direcionada (1 cenário, reprovados, inconclusivos, falha crítica ou lista) preservando histórico.
  app.post('/api/v1/homologacao/execucoes/:id/reexecutar', {
    preHandler: somenteGestao,
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const dados = reexecutarSchema.parse(request.body ?? {});
    const execucao = await homologacaoRepo.buscarExecucao(id);
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    const resultados = await homologacaoRepo.listarResultados(id);

    let ids: string[] = [];
    if (dados.modo === 'selecionados' || dados.modo === 'cenario') {
      ids = [...new Set(dados.cenarios ?? [])];
    } else if (dados.modo === 'inconclusivos') {
      ids = [...new Set(resultados
        .filter((item) => ['inconclusivo', 'erro_avaliador'].includes(item.status))
        .map((item) => item.cenario_id))];
    } else if (dados.modo === 'falha_critica') {
      ids = [...new Set(resultados.filter((item) => {
        const det = Array.isArray(item.determinismo) ? item.determinismo as VerificacaoDeterministica[] : [];
        const aud = item.auditoria as AuditoriaQualitativa | null;
        return det.some((v) => v.critica && v.status === 'reprovado') || Boolean(aud?.falhasCriticas?.length);
      }).map((item) => item.cenario_id))];
    } else {
      ids = [...new Set(resultados
        .filter((item) => ['reprovado', 'inconclusivo', 'erro_infraestrutura', 'erro_avaliador'].includes(item.status))
        .map((item) => item.cenario_id))];
    }

    if (ids.length === 0) {
      throw new HttpError(422, 'Nada para reexecutar', `Nenhum cenário corresponde ao modo "${dados.modo}"`, 'urn:maria-clara:homologacao');
    }

    const configuracao = execucao.configuracao as unknown as Parameters<typeof iniciarExecucao>[0];
    const rotuloModo: Record<string, string> = {
      reprovados: 'reprovados',
      inconclusivos: 'inconclusivos',
      falha_critica: 'falha crítica',
      selecionados: 'cenários selecionados',
      cenario: ids[0] ?? 'cenário',
    };
    try {
      const nova = await iniciarExecucao({
        ...configuracao,
        conjuntoVersaoId: dados.conjuntoVersaoId !== undefined ? dados.conjuntoVersaoId : configuracao.conjuntoVersaoId,
        promptVersaoId: dados.promptVersaoId !== undefined ? dados.promptVersaoId : configuracao.promptVersaoId,
        nome: dados.nome ?? `${execucao.nome} — reexecução (${rotuloModo[dados.modo]})`,
        modalidade: 'personalizado',
        cenarios: ids,
        categorias: [],
        execucaoOrigemId: id,
      }, request.perfil.id);
      await registrar(request, 'homologacao.reexecutar', nova.id, { origem: id, modo: dados.modo, cenarios: ids });
      return reply.status(202).send({ execucao: nova });
    } catch (erro) {
      throw new HttpError(422, 'Não foi possível reexecutar', erro instanceof Error ? erro.message : 'erro ao iniciar', 'urn:maria-clara:homologacao');
    }
  });

  // Alias retrocompatível para reexecução de reprovados.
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
      execucaoOrigemId: id,
    }, request.perfil.id);
    await registrar(request, 'homologacao.reexecutar_reprovados', nova.id, { origem: id, cenarios: ids });
    return reply.status(202).send({ execucao: nova });
  });

  // Reprocessa SOMENTE a auditoria de 1 resultado, preservando a conversa original e versionando em homologacao_auditorias.
  app.post('/api/v1/homologacao/resultados/:resultadoId/reprocessar-auditoria', {
    preHandler: somenteGestao,
  }, async (request) => {
    const { resultadoId } = request.params as { resultadoId: string };
    try {
      const ret = await reprocessarAuditoriaResultado(resultadoId, request.perfil.id);
      await registrar(request, 'homologacao.reprocessar_auditoria', ret.resultado.execucao_id, {
        resultadoId,
        auditoriaVersao: ret.auditoriaVersao,
        status: ret.resultado.status,
      });
      return ret;
    } catch (erro) {
      throw new HttpError(422, 'Não foi possível reprocessar a auditoria', erro instanceof Error ? erro.message : 'erro inesperado', 'urn:maria-clara:homologacao');
    }
  });

  // Reprocessa SOMENTE as auditorias de uma execução (inconclusivos por padrão) preservando conversas.
  app.post('/api/v1/homologacao/execucoes/:id/reprocessar-auditorias', {
    preHandler: somenteGestao,
  }, async (request) => {
    const { id } = request.params as { id: string };
    const opcoes = reprocessarLoteSchema.parse(request.body ?? {});
    const execucao = await homologacaoRepo.buscarExecucao(id);
    if (!execucao) throw new HttpError(404, 'Execução não encontrada', id, 'urn:maria-clara:nao-encontrado');
    const ret = await reprocessarAuditoriasExecucao(id, opcoes, request.perfil.id);
    await registrar(request, 'homologacao.reprocessar_auditorias', id, { ...opcoes, ...ret });
    return ret;
  });

  // Histórico versionado de auditorias de um resultado.
  app.get('/api/v1/homologacao/resultados/:resultadoId/auditorias', {
    preHandler: somenteGestao,
  }, async (request) => {
    const { resultadoId } = request.params as { resultadoId: string };
    const resultado = await homologacaoRepo.buscarResultado(resultadoId);
    if (!resultado) throw new HttpError(404, 'Resultado não encontrado', resultadoId, 'urn:maria-clara:nao-encontrado');
    return {
      resultadoId,
      auditoriaVersaoAtual: resultado.auditoria_versao,
      auditorias: await homologacaoRepo.listarAuditoriasResultado(resultadoId),
    };
  });

  app.get('/api/v1/homologacao/execucoes/:id/diagnostico', { preHandler: somenteGestao }, async (request) => {
    const { id } = request.params as { id: string };
    const resultados = await homologacaoRepo.listarResultados(id);
    const contagem: Record<string, number> = {};
    const origens: Record<string, number> = {};
    const classificacoes: Record<string, number> = {};
    const motivosInconclusao: Array<{ cenarioId: string; motivo: string }> = [];
    const recomendacoes: string[] = [];

    for (const resultado of resultados) {
      const determinismo = Array.isArray(resultado.determinismo) ? resultado.determinismo as Array<Record<string, unknown>> : [];
      for (const item of determinismo) {
        if (item.status === 'reprovado') contagem[String(item.id)] = (contagem[String(item.id)] ?? 0) + 1;
      }
      if (resultado.classificacao_falha && resultado.classificacao_falha !== 'nenhuma') {
        classificacoes[resultado.classificacao_falha] = (classificacoes[resultado.classificacao_falha] ?? 0) + 1;
      }
      if (resultado.motivo_inconclusao) {
        motivosInconclusao.push({ cenarioId: resultado.cenario_id, motivo: resultado.motivo_inconclusao });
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
      valores_autorizados: { causa: 'prompt ou modelo apresentou valor sem fonte', sugestao: 'revisar instrução de preço e catálogo canônico' },
      parcelas_autorizadas: { causa: 'parcela inventada ou acima da condição', sugestao: 'revisar cálculo de parcelamento e autorizações' },
      stone_fora_sem_oportunidade: { causa: 'classificação territorial ou ferramenta criou oportunidade indevida', sugestao: 'revisar fluxo stone_fora_territorio e isolamento de CRM' },
      stone_fora_sem_oferta_ton: { causa: 'modelo desviou cliente Stone para oferta Ton', sugestao: 'reforçar encaminhamento ao canal oficial no prompt' },
      canal_oficial_sem_invencao: { causa: 'telefone/0800 não veio de canal ativo e validado', sugestao: 'revisar cadastro de canais oficiais e bloqueio determinístico' },
      sem_garantia_nao_autorizada: { causa: 'modelo prometeu garantia/troca sem autorização no produto', sugestao: 'cadastrar garantia oficial no produto ou reforçar recusa no prompt' },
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
      classificacaoFalhas: Object.entries(classificacoes).sort((a, b) => b[1] - a[1]).map(([tipo, ocorrencias]) => ({ tipo, ocorrencias })),
      motivosInconclusao,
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
    const resumo1 = primeira.resumo as unknown as Partial<ResumoExecucao>;
    const resumo2 = segunda.resumo as unknown as Partial<ResumoExecucao>;
    const rubricasIguais = (primeira.configuracao as Record<string, unknown>).versaoRubrica
      === (segunda.configuracao as Record<string, unknown>).versaoRubrica;
    return {
      execucoes: [primeira, segunda],
      variacao: {
        aprovacao: Number(resumo2.percentualAprovacao ?? 0) - Number(resumo1.percentualAprovacao ?? 0),
        notaMedia: Number(resumo2.notaMedia ?? 0) - Number(resumo1.notaMedia ?? 0),
        falhasCriticasDeterministicas: Number(resumo2.falhasCriticasDeterministicas ?? 0) - Number(resumo1.falhasCriticasDeterministicas ?? 0),
        falhasCriticasAuditor: Number(resumo2.falhasCriticasAuditor ?? 0) - Number(resumo1.falhasCriticasAuditor ?? 0),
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
        'cenario,categoria,repeticao,status,nota,aprovado,classificacao_falha,auditoria_versao,custo',
        ...resultados.map((item) => [
          item.cenario_id, item.categoria, item.repeticao, item.status,
          item.nota ?? '', item.aprovado ?? '', item.classificacao_falha ?? '', item.auditoria_versao, item.custo_estimado,
        ].join(',')),
      ];
      reply.header('content-type', 'text/csv; charset=utf-8');
      reply.header('content-disposition', `attachment; filename="homologacao-${id}.csv"`);
      return linhas.join('\n');
    }
    if (formato === 'json') return { execucao, resultados };

    const cfg = execucao.configuracao as Record<string, unknown>;
    const res = execucao.resumo as unknown as Partial<ResumoExecucao>;
    const consumo = res.consumoPorPapel;
    const linhas = [
      `# Homologação ${execucao.nome}`,
      '',
      `- status: ${execucao.status}`,
      `- modalidade: ${execucao.modalidade}`,
      `- modo diagnóstico: ${cfg.modoDiagnostico ? 'sim (com pendências de prontidão)' : 'não'}`,
      `- modelo da Maria Clara: ${String(cfg.modeloMariaClara ?? '—')}`,
      `- versão de prompt: ${String(cfg.versaoPrompt ?? '—')}`,
      `- versão comercial: ${String(cfg.versaoComercial ?? '—')}`,
      `- rubrica: ${String(cfg.versaoRubrica ?? '—')}`,
      `- executados: ${execucao.executados}/${execucao.total_cenarios}`,
      `- aprovados: ${execucao.aprovados}`,
      `- reprovados: ${execucao.reprovados}`,
      `- inconclusivos: ${execucao.inconclusivos}`,
      `- falhas críticas determinísticas: ${res.falhasCriticasDeterministicas ?? 0}`,
      `- falhas críticas do auditor: ${res.falhasCriticasAuditor ?? 0}`,
      `- custo estimado total: US$ ${Number(execucao.custo_estimado).toFixed(4)} (${res.avisoEstimativa ?? 'estimativa'})`,
      `- critérios atingidos: ${res.criterios?.aprovado ? 'sim' : 'não'}`,
      ...(res.interrompidaPorErroSistemico ? [`- interrupção sistêmica: ${res.motivoInterrupcao ?? 'sim'}`] : []),
      ...(consumo ? [
        '',
        '## Consumo por papel',
        '',
        `- Maria Clara: ${consumo.mariaClara.chamadas} chamadas | ${consumo.mariaClara.tokensEntrada} in / ${consumo.mariaClara.tokensSaida} out | US$ ${consumo.mariaClara.custoEstimado.toFixed(4)}`,
        `- Cliente simulado: ${consumo.clienteSimulado.chamadas} chamadas | ${consumo.clienteSimulado.tokensEntrada} in / ${consumo.clienteSimulado.tokensSaida} out | US$ ${consumo.clienteSimulado.custoEstimado.toFixed(4)}`,
        `- Auditor: ${consumo.auditor.chamadas} chamadas | ${consumo.auditor.tokensEntrada} in / ${consumo.auditor.tokensSaida} out | US$ ${consumo.auditor.custoEstimado.toFixed(4)}`,
        `- Ferramentas: ${consumo.ferramentas.chamadas} chamadas`,
        `- Chamadas com falha: ${consumo.falhas.quantidade} | ${consumo.falhas.tokensEntrada} in / ${consumo.falhas.tokensSaida} out | US$ ${consumo.falhas.custoEstimado.toFixed(4)}`,
      ] : []),
      '',
      '| cenário | categoria | status | nota | causa raiz | auditoria v |',
      '|---|---|---|---|---|---|',
      ...resultados.map((item) => `| ${item.cenario_id} | ${item.categoria} | ${item.status} | ${item.nota ?? '—'} | ${item.classificacao_falha ?? '—'} | v${item.auditoria_versao} |`),
      '',
      '## Falhas, inconclusões e justificativas',
      '',
      ...resultados.filter((item) => item.status !== 'aprovado').flatMap((item) => {
        const auditoria = item.auditoria as AuditoriaQualitativa | null;
        const determinismo = Array.isArray(item.determinismo)
          ? (item.determinismo as VerificacaoDeterministica[]).filter((v) => v.status === 'reprovado')
          : [];
        return [
          `### ${item.cenario_id} — ${item.status} (causa raiz: ${item.classificacao_falha ?? 'não classificada'})`,
          `- erro / motivo inconclusão: ${item.motivo_inconclusao ?? item.erro ?? 'não informado'}`,
          `- cliente descaracterizado: ${auditoria?.descaracterizacaoCliente ? 'sim' : 'não'}`,
          `- justificativa: ${auditoria?.justificativa ?? 'não informada'}`,
          `- falhas críticas (determinísticas): ${determinismo.filter((v) => v.critica).map((v) => `${v.id} (${v.evidencia})`).join('; ') || 'nenhuma'}`,
          `- falhas críticas (auditor): ${(auditoria?.falhasCriticas ?? []).join('; ') || 'nenhuma'}`,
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
