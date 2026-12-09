import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, ofertasRepo } from '@maria-clara/db';
import { atualizarOfertaSchema, ofertaSchema } from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import { ofertaParaJson, versaoParaJson } from '../serializadores';

const estadoSchema = z.object({ estado: z.enum(['rascunho', 'publicado', 'inativo']) });

export async function rotasOfertas(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/ofertas', { preHandler: autenticar }, async (request) => {
    const produtoId = (request.query as { produtoId?: string }).produtoId;
    const ofertas = await ofertasRepo.listar(produtoId);
    return { ofertas: ofertas.map(ofertaParaJson) };
  });

  app.post('/api/v1/ofertas', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const dados = ofertaSchema.parse(request.body);
    const oferta = await ofertasRepo.criar(dados);

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'oferta.criada',
      entidade: 'ofertas',
      entidadeId: oferta.id,
      dados: { produtoId: dados.produtoId, valorTabela: dados.valorTabela, estado: oferta.estado },
      ip: request.ip,
    });

    return reply.status(201).send({ oferta: ofertaParaJson(oferta) });
  });

  app.put('/api/v1/ofertas/:id', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const dados = atualizarOfertaSchema.parse(request.body);
    const anterior = await ofertasRepo.buscar(id);
    if (!anterior) {
      throw new HttpError(404, 'Oferta não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }

    let oferta = await ofertasRepo.atualizar(id, dados);
    if (oferta?.estado === 'publicado') {
      // Alteração em oferta publicada gera uma nova versão congelada.
      const resultado = await ofertasRepo.publicar(id, request.perfil.id);
      oferta = resultado.oferta;
    }

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'oferta.atualizada',
      entidade: 'ofertas',
      entidadeId: id,
      dados: { anterior: ofertaParaJson(anterior), novo: oferta && ofertaParaJson(oferta) },
      ip: request.ip,
    });

    return { oferta: oferta && ofertaParaJson(oferta) };
  });

  app.patch('/api/v1/ofertas/:id/estado', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { estado } = estadoSchema.parse(request.body);

    const anterior = await ofertasRepo.buscar(id);
    if (!anterior) {
      throw new HttpError(404, 'Oferta não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }
    if (estado === 'publicado' && !anterior.link_contratacao) {
      throw new HttpError(
        422,
        'Oferta incompleta',
        'Informe o link de contratação antes de publicar a oferta',
        'urn:maria-clara:validacao',
      );
    }

    const oferta = await ofertasRepo.definirEstado(id, estado, request.perfil.id);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: `oferta.${estado}`,
      entidade: 'ofertas',
      entidadeId: id,
      dados: { estadoAnterior: anterior.estado, estado },
      ip: request.ip,
    });

    return { oferta: oferta && ofertaParaJson(oferta) };
  });

  app.get('/api/v1/ofertas/:id/versoes', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    const versoes = await ofertasRepo.versoes(id);
    return { versoes: versoes.map(versaoParaJson) };
  });
}
