import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, inteligenciaRepo } from '@maria-clara/db';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';

const versaoSchema = z.object({
  conteudo: z.string().trim().min(20).max(8_000),
  ativar: z.boolean().optional(),
}).strict();

const objecaoSchema = z.object({
  id: z.string().uuid().nullish(),
  categoria: z.string().trim().min(2).max(80),
  gatilhos: z.array(z.string().trim().min(1).max(80)).max(20),
  orientacao: z.string().trim().min(10).max(4_000),
  exemplo: z.string().trim().max(2_000).nullish(),
  ativo: z.boolean().default(true),
}).strict();

const conhecimentoSchema = z.object({
  id: z.string().uuid().nullish(),
  titulo: z.string().trim().min(3).max(200),
  conteudo: z.string().trim().min(10).max(12_000),
  marca: z.enum(['ton', 'stone']).nullish(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  ativo: z.boolean().default(true),
}).strict();

function naoEncontrado(id: string): never {
  throw new HttpError(404, 'Prompt não encontrado', id, 'urn:maria-clara:nao-encontrado');
}

export async function rotasInteligencia(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/ia/prompts', { preHandler: autenticar }, async () => {
    return { prompts: await inteligenciaRepo.listarPrompts() };
  });

  app.get('/api/v1/ia/conjuntos', { preHandler: autenticar }, async () => {
    return { conjuntos: await inteligenciaRepo.listarConjuntos() };
  });

  app.post('/api/v1/ia/conjuntos/:id/versoes', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const dados = z.object({
      blocos: z.array(z.object({ nome: z.string().min(2).max(80), conteudo: z.string().min(20).max(20_000) })).min(1).max(10),
    }).strict().parse(request.body);
    const versao = await inteligenciaRepo.criarConjuntoVersao(id, dados.blocos, request.perfil.id);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'conjunto.versao_criada', entidade: 'conjuntos_prompt_versoes',
      entidadeId: versao.id!, dados: { conjuntoId: id, versao: versao.versao }, ip: request.ip,
    });
    return reply.status(201).send({ versao });
  });

  app.post('/api/v1/ia/conjuntos/:id/versoes/:versaoId/publicar', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id, versaoId } = request.params as { id: string; versaoId: string };
    const versao = await inteligenciaRepo.publicarConjuntoVersao(id, versaoId);
    if (!versao) throw new HttpError(404, 'Versão de conjunto não encontrada', versaoId, 'urn:maria-clara:nao-encontrado');
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'conjunto.versao_publicada', entidade: 'conjuntos_prompt_versoes',
      entidadeId: versaoId, dados: { conjuntoId: id, versao: versao.versao }, ip: request.ip,
    });
    return { versao };
  });

  app.get('/api/v1/ia/prompts/:id/versoes', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    if (!await inteligenciaRepo.buscarPrompt(id)) naoEncontrado(id);
    return { versoes: await inteligenciaRepo.listarVersoes(id) };
  });

  app.post('/api/v1/ia/prompts/:id/versoes', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const dados = versaoSchema.parse(request.body);
    if (!await inteligenciaRepo.buscarPrompt(id)) naoEncontrado(id);
    const versao = await inteligenciaRepo.criarVersao(id, dados.conteudo, request.perfil.id, dados.ativar ?? false);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'prompt.versao_criada', entidade: 'prompt_versoes',
      entidadeId: versao.id, dados: { promptId: id, versao: versao.versao, ativo: versao.ativo }, ip: request.ip,
    });
    return reply.status(201).send({ versao });
  });

  app.post('/api/v1/ia/prompts/:id/versoes/:versaoId/ativar', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id, versaoId } = request.params as { id: string; versaoId: string };
    const versao = await inteligenciaRepo.ativarVersao(id, versaoId);
    if (!versao) throw new HttpError(404, 'Versão não encontrada', versaoId, 'urn:maria-clara:nao-encontrado');
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'prompt.versao_ativada', entidade: 'prompt_versoes',
      entidadeId: versaoId, dados: { promptId: id, versao: versao.versao }, ip: request.ip,
    });
    return { versao };
  });

  app.post('/api/v1/ia/prompts/:id/versoes/:versaoId/restaurar', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const { id, versaoId } = request.params as { id: string; versaoId: string };
    const original = await inteligenciaRepo.buscarVersao(versaoId);
    if (!original || original.prompt_id !== id) {
      throw new HttpError(404, 'Versão não encontrada', versaoId, 'urn:maria-clara:nao-encontrado');
    }
    const versao = await inteligenciaRepo.criarVersao(id, original.conteudo, request.perfil.id, true);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'prompt.versao_restaurada', entidade: 'prompt_versoes',
      entidadeId: versao.id, dados: { promptId: id, origem: versaoId, novaVersao: versao.versao }, ip: request.ip,
    });
    return reply.status(201).send({ versao });
  });

  app.get('/api/v1/ia/objecoes', { preHandler: autenticar }, async () => {
    return { objecoes: await inteligenciaRepo.listarObjecoes() };
  });

  app.post('/api/v1/ia/objecoes', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const dados = objecaoSchema.parse(request.body);
    const objecao = await inteligenciaRepo.salvarObjecao({
      ...dados, exemplo: dados.exemplo ?? null,
    });
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'objecao.salva', entidade: 'objecoes',
      entidadeId: String(objecao.id), dados: { categoria: dados.categoria }, ip: request.ip,
    });
    return reply.status(201).send({ objecao });
  });

  app.get('/api/v1/ia/conhecimento', { preHandler: autenticar }, async () => {
    return { conhecimentos: await inteligenciaRepo.listarConhecimento() };
  });

  app.post('/api/v1/ia/conhecimento', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const dados = conhecimentoSchema.parse(request.body);
    const conhecimento = await inteligenciaRepo.salvarConhecimento({
      ...dados, marca: dados.marca ?? null,
    });
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'conhecimento.salvo', entidade: 'base_conhecimento',
      entidadeId: String(conhecimento.id), dados: { titulo: dados.titulo }, ip: request.ip,
    });
    return reply.status(201).send({ conhecimento });
  });
}
