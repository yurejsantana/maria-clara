import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, treinamentoRepo } from '@maria-clara/db';
import {
  atualizarExemploTreinamentoSchema,
  exemploTreinamentoSchema,
  statusTreinamentoSchema,
} from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import { exemploTreinamentoParaJson } from '../serializadores';

export async function rotasTreinamento(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/treinamento/exemplos', { preHandler: autenticar }, async (request) => {
    const query = request.query as {
      status?: 'rascunho' | 'aprovado' | 'inativo';
      marca?: string;
      fluxo?: string;
      categoria?: string;
      termo?: string;
    };
    const exemplos = await treinamentoRepo.listar({
      status: query.status,
      marca: query.marca,
      fluxo: query.fluxo,
      categoria: query.categoria,
    });
    const termo = query.termo?.trim().toLowerCase();
    const filtrados = termo
      ? exemplos.filter((item) =>
          `${item.mensagem_cliente} ${item.resposta_desejada} ${item.explicacao ?? ''} ${item.categoria} ${item.tags.join(' ')}`
            .toLowerCase()
            .includes(termo))
      : exemplos;
    return { exemplos: filtrados.map(exemploTreinamentoParaJson) };
  });

  app.post('/api/v1/treinamento/exemplos', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const dados = exemploTreinamentoSchema.parse(request.body);
    const exemplo = await treinamentoRepo.criar({
      ...dados,
      atorId: request.perfil.id,
    });
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'treinamento.exemplo_criado',
      entidade: 'exemplos_treinamento',
      entidadeId: exemplo.id,
      dados: {
        categoria: exemplo.categoria,
        marca: exemplo.marca,
        fluxo: exemplo.fluxo,
        status: exemplo.status,
        origem: exemplo.origem,
      },
      ip: request.ip,
    });
    return reply.status(201).send({ exemplo: exemploTreinamentoParaJson(exemplo) });
  });

  app.put('/api/v1/treinamento/exemplos/:id', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const dados = atualizarExemploTreinamentoSchema.parse(request.body);
    const anterior = await treinamentoRepo.buscar(id);
    if (!anterior) {
      throw new HttpError(404, 'Exemplo de treinamento não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    const exemplo = await treinamentoRepo.atualizar(id, dados, request.perfil.id);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'treinamento.exemplo_atualizado',
      entidade: 'exemplos_treinamento',
      entidadeId: id,
      dados: { versaoAnterior: anterior.versao, versaoNova: exemplo?.versao, status: exemplo?.status },
      ip: request.ip,
    });
    return { exemplo: exemplo && exemploTreinamentoParaJson(exemplo) };
  });

  app.patch('/api/v1/treinamento/exemplos/:id/status', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const dados = statusTreinamentoSchema.parse(request.body);
    const exemplo = await treinamentoRepo.atualizar(id, { status: dados.status }, request.perfil.id);
    if (!exemplo) {
      throw new HttpError(404, 'Exemplo de treinamento não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: `treinamento.exemplo_${dados.status}`,
      entidade: 'exemplos_treinamento',
      entidadeId: id,
      dados: { status: exemplo.status, versao: exemplo.versao, motivo: dados.motivo ?? null },
      ip: request.ip,
    });
    return { exemplo: exemploTreinamentoParaJson(exemplo) };
  });

  app.get('/api/v1/treinamento/exemplos/:id/versoes', { preHandler: autenticar }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const versoes = await treinamentoRepo.listarVersoes(id);
    return {
      versoes: versoes.map((v) => ({
        id: v.id,
        exemploId: v.exemplo_id,
        versao: v.versao,
        status: v.status,
        dados: v.dados,
        criadoPor: v.criado_por,
        criadoEm: v.criado_em,
      })),
    };
  });
}
