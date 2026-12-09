import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { avaliarComercial, type FatosComerciais } from '../comercial/servico';
import { inteligenciaRepo } from '@maria-clara/db';
import { autenticar } from '../auth/middleware';
import { HttpError } from '../errors';
import { chaveOpenAIConfigurada, parametrosIA, processarTurno, validarRascunho } from '../ia/servico';

const criarSessaoSchema = z.object({
  nome: z.string().trim().min(2).max(100),
  promptVersaoId: z.string().uuid().nullish(),
  conjuntoVersaoId: z.string().uuid().nullish(),
  modo: z.enum(['simulado', 'openai']).default('simulado'),
  modelo: z.string().trim().max(100).nullish(),
  promptRascunho: z.record(z.string(), z.string()).nullish(),
}).strict();

const mensagemSchema = z.object({ mensagem: z.string().trim().min(1).max(4_000) }).strict();
const avaliacaoSchema = z.object({
  mensagemId: z.string().uuid().nullish(),
  avaliacao: z.enum(['satisfatoria', 'insatisfatoria']),
  observacoes: z.string().trim().max(2_000).nullish(),
}).strict();

export async function rotasLaboratorio(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/laboratorio/sessoes', { preHandler: autenticar }, async () => {
    const [sessoes, uso, usoSimulado, usoReal, parametros] = await Promise.all([
      inteligenciaRepo.listarSessoes(), inteligenciaRepo.usoMensal(),
      inteligenciaRepo.usoMensal('simulado'), inteligenciaRepo.usoMensal('openai'), parametrosIA(),
    ]);
    return {
      sessoes,
      uso,
      usoSimulado,
      usoReal,
      parametros: { ...parametros, openaiConfigurada: chaveOpenAIConfigurada() },
    };
  });

  app.post('/api/v1/laboratorio/sessoes', { preHandler: autenticar }, async (request, reply) => {
    const dados = criarSessaoSchema.parse(request.body);
    if (dados.promptVersaoId && !await inteligenciaRepo.buscarVersao(dados.promptVersaoId)) {
      throw new HttpError(404, 'Versão de prompt não encontrada', dados.promptVersaoId, 'urn:maria-clara:nao-encontrado');
    }
    if (dados.conjuntoVersaoId && !await inteligenciaRepo.buscarConjuntoVersao(dados.conjuntoVersaoId)) {
      throw new HttpError(404, 'Versão de conjunto não encontrada', dados.conjuntoVersaoId, 'urn:maria-clara:nao-encontrado');
    }
    if (dados.modo === 'openai' && !chaveOpenAIConfigurada()) {
      throw new HttpError(422, 'OpenAI não configurada', 'Use o modo simulado ou configure a chave somente no backend', 'urn:maria-clara:ia-nao-configurada');
    }
    const parametros = await parametrosIA();
    const rascunho = validarRascunho(dados.promptRascunho ?? null);
    const sessao = await inteligenciaRepo.criarSessao({
      nome: dados.nome,
      promptVersaoId: dados.promptVersaoId ?? null,
      conjuntoVersaoId: dados.conjuntoVersaoId ?? null,
      criadoPor: request.perfil.id,
      modo: dados.modo,
      modelo: dados.modelo ?? parametros.modelo,
      promptRascunho: rascunho,
    });
    return reply.status(201).send({ sessao, mensagens: [] });
  });

  app.get('/api/v1/laboratorio/sessoes/:id', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    const sessao = await inteligenciaRepo.buscarSessao(id);
    if (!sessao) throw new HttpError(404, 'Sessão não encontrada', id, 'urn:maria-clara:nao-encontrado');
    const [mensagens, avaliacoes, parametros] = await Promise.all([
      inteligenciaRepo.listarMensagens(id),
      inteligenciaRepo.listarAvaliacoes(id),
      parametrosIA(),
    ]);
    const avaliacao = await avaliarComercial((sessao.memoria ?? {}) as FatosComerciais);
    return {
      sessao,
      mensagens,
      avaliacoes,
      avaliacao,
      parametros: { ...parametros, openaiConfigurada: chaveOpenAIConfigurada() },
    };
  });

  app.post('/api/v1/laboratorio/sessoes/:id/mensagens', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    const { mensagem } = mensagemSchema.parse(request.body);
    return processarTurno(id, mensagem, request.perfil.id);
  });

  app.post('/api/v1/laboratorio/sessoes/:id/reiniciar', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    if (!await inteligenciaRepo.buscarSessao(id)) {
      throw new HttpError(404, 'Sessão não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }
    await inteligenciaRepo.reiniciarSessao(id);
    return { ok: true, sessao: await inteligenciaRepo.buscarSessao(id), mensagens: [] };
  });

  app.post('/api/v1/laboratorio/sessoes/:id/avaliacao', { preHandler: autenticar }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const dados = avaliacaoSchema.parse(request.body);
    if (!await inteligenciaRepo.buscarSessao(id)) {
      throw new HttpError(404, 'Sessão não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }
    await inteligenciaRepo.avaliarSessao({
      sessaoId: id, mensagemId: dados.mensagemId ?? null,
      avaliacao: dados.avaliacao, observacoes: dados.observacoes ?? null, criadoPor: request.perfil.id,
    });
    return reply.status(201).send({ ok: true });
  });
}
