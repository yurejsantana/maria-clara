import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, catalogoRepo, cuponsRepo, ofertasRepo, produtosRepo } from '@maria-clara/db';
import { cupomSchema } from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import { cupomParaJson } from '../serializadores';

const atualizarCupomSchema = cupomSchema.innerType().partial();
const estadoSchema = z.object({ estado: z.enum(['rascunho', 'publicado', 'inativo']) });

export async function rotasCupons(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/cupons', { preHandler: autenticar }, async (request) => {
    const query = request.query as { ofertaId?: string; produtoId?: string };
    const cupons = query.produtoId
      ? await cuponsRepo.listar({ produtoId: query.produtoId })
      : await cuponsRepo.listar(query.ofertaId);
    return { cupons: cupons.map(cupomParaJson) };
  });

  app.post('/api/v1/cupons', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const dados = cupomSchema.parse(request.body);
    let produtoId = dados.produtoId ?? null;
    let condicaoId = dados.condicaoId ?? null;
    let ofertaId = dados.ofertaId ?? null;

    if (ofertaId) {
      const oferta = await ofertasRepo.buscar(ofertaId);
      if (!oferta) {
        throw new HttpError(404, 'Oferta não encontrada', ofertaId, 'urn:maria-clara:nao-encontrado');
      }
      produtoId = produtoId ?? oferta.produto_id;
    }
    if (condicaoId) {
      const condicao = await catalogoRepo.buscarCondicao(condicaoId);
      if (!condicao) {
        throw new HttpError(404, 'Condição não encontrada', condicaoId, 'urn:maria-clara:nao-encontrado');
      }
      produtoId = produtoId ?? condicao.produto_id;
    }
    if (produtoId) {
      const produto = await produtosRepo.buscar(produtoId);
      if (!produto) {
        throw new HttpError(404, 'Produto não encontrado', produtoId, 'urn:maria-clara:nao-encontrado');
      }
    }

    const cupom = await cuponsRepo.criar({
      ...dados,
      ofertaId,
      produtoId,
      condicaoId,
    });
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'cupom.criado',
      entidade: 'cupons',
      entidadeId: cupom.id,
      dados: { ofertaId, produtoId, condicaoId, codigo: cupom.codigo, valor: cupom.valor },
      ip: request.ip,
    });

    return reply.status(201).send({ cupom: cupomParaJson(cupom) });
  });

  app.put('/api/v1/cupons/:id', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const dados = atualizarCupomSchema.parse(request.body);
    const cupom = await cuponsRepo.atualizar(id, dados);
    if (!cupom) {
      throw new HttpError(404, 'Cupom não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'cupom.atualizado',
      entidade: 'cupons',
      entidadeId: id,
      dados: { novo: cupomParaJson(cupom) },
      ip: request.ip,
    });
    return { cupom: cupomParaJson(cupom) };
  });

  app.patch('/api/v1/cupons/:id/estado', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { estado } = estadoSchema.parse(request.body);
    const cupom = await cuponsRepo.atualizar(id, { estado });
    if (!cupom) {
      throw new HttpError(404, 'Cupom não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: `cupom.${estado}`,
      entidade: 'cupons',
      entidadeId: id,
      dados: { estado },
      ip: request.ip,
    });
    return { cupom: cupomParaJson(cupom) };
  });

  app.delete('/api/v1/cupons/:id', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const removido = await cuponsRepo.excluir(id);
    if (!removido) {
      throw new HttpError(404, 'Cupom não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'cupom.excluido',
      entidade: 'cupons',
      entidadeId: id,
      ip: request.ip,
    });
    return reply.status(204).send();
  });
}
