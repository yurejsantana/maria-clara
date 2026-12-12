import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, catalogoRepo, ofertasRepo } from '@maria-clara/db';
import { atualizarOfertaSchema, ofertaSchema, type EstadoPublicacao } from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import { ofertaParaJson, versaoParaJson } from '../serializadores';

const estadoSchema = z.object({ estado: z.enum(['rascunho', 'publicado', 'inativo']) });

async function sincronizarOfertaNoCatalogo(
  oferta: ofertasRepo.OfertaRow,
  atorId: string | null,
  motivo: string,
): Promise<void> {
  const conflitos = (await catalogoRepo.listarConflitos('pendente'))
    .filter((item) => item.produto_id === oferta.produto_id && item.modalidade === 'ton_convencional');
  if (conflitos.length > 0) return;
  const inicio = oferta.vigencia_inicio
    ? String(oferta.vigencia_inicio).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const fim = oferta.vigencia_fim ? String(oferta.vigencia_fim).slice(0, 10) : null;
  await catalogoRepo.salvarCondicao({
    produtoId: oferta.produto_id,
    modalidade: 'ton_convencional',
    rotuloModalidade: 'Venda convencional',
    valorTabela: Number(oferta.valor_tabela),
    tipoDesconto: 'percentual',
    descontoPercentual: Number(oferta.desconto_percentual ?? 0),
    parcelasMax: oferta.parcelas_max ?? 12,
    jurosPercentual: 0,
    freteGratis: true,
    linkContratacao: oferta.link_contratacao,
    cupom: oferta.cupom,
    simulacao: false,
    estado: oferta.estado as EstadoPublicacao,
    vigenciaInicio: inicio,
    vigenciaFim: fim,
    origemMigracao: 'oferta_legada',
    ofertaLegadaId: oferta.id,
    atorId,
    motivo,
  });
}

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
    await sincronizarOfertaNoCatalogo(oferta, request.perfil.id, 'oferta_legada_criada');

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
      const resultado = await ofertasRepo.publicar(id, request.perfil.id);
      oferta = resultado.oferta;
    }
    if (oferta) {
      await sincronizarOfertaNoCatalogo(oferta, request.perfil.id, 'oferta_legada_atualizada');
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
    if (oferta) {
      await sincronizarOfertaNoCatalogo(oferta, request.perfil.id, `oferta_legada_${estado}`);
    }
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
