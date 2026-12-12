import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, catalogoRepo, pedidosRepo, produtosRepo, v3Repo } from '@maria-clara/db';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';

const condicaoSchema = z.object({
  codigo: z.enum(['ton_convencional', 'ton_pronta_entrega']),
  produtoId: z.string().uuid().nullable(),
  valorTabela: z.number().nonnegative().nullable(),
  descontoPercentual: z.number().min(0).max(100).default(0),
  parcelasMax: z.number().int().min(1).max(24).default(12),
  jurosPercentual: z.number().min(0).max(100).default(0),
  freteGratis: z.boolean().default(false),
  prazoMinDias: z.number().int().min(0).nullable(),
  prazoMaxDias: z.number().int().min(0).nullable(),
  linkContratacao: z.string().url().max(10000).refine((v) => /^https?:\/\//i.test(v), 'Informe um link http:// ou https:// válido').nullable(),
  linkCartao: z.string().url().max(10000).refine((v) => /^https?:\/\//i.test(v), 'Informe um link http:// ou https:// válido').nullable(),
  pixChaveMascarada: z.string().max(120).nullable(),
  pixBeneficiario: z.string().max(200).nullable(),
  territorio: z.array(z.string().trim().min(2).max(120)).max(20).default([]),
  aplicativos: z.record(z.string(), z.string().url().max(500)).default({}),
  canais: z.record(z.string(), z.string().max(500)).default({}),
  simulacao: z.boolean().default(true),
  vigenciaInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vigenciaFim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  publicada: z.boolean().default(false),
}).strict().superRefine((dados, ctx) => {
  if (dados.prazoMinDias !== null && dados.prazoMaxDias !== null && dados.prazoMaxDias < dados.prazoMinDias) {
    ctx.addIssue({ code: 'custom', message: 'prazo máximo menor que o mínimo', path: ['prazoMaxDias'] });
  }
  if (dados.publicada && dados.simulacao) {
    ctx.addIssue({ code: 'custom', message: 'condição simulada não pode ser publicada para atendimento real', path: ['simulacao'] });
  }
  if (dados.codigo === 'ton_pronta_entrega' && dados.descontoPercentual !== 0) {
    ctx.addIssue({ code: 'custom', message: 'pronta entrega exige preço integral', path: ['descontoPercentual'] });
  }
});

const estoqueSchema = z.object({
  produtoId: z.string().uuid(),
  quantidade: z.number().int().min(0).max(100_000),
}).strict();

function pedidoSeguro(pedido: Awaited<ReturnType<typeof pedidosRepo.listarPedidos>>[number]) {
  return {
    id: pedido.id, leadId: pedido.lead_id, produtoId: pedido.produto_id,
    status: pedido.status, nomeCompleto: pedido.nome_completo,
    cpfMascarado: pedido.cpf_mascarado, valorTabela: Number(pedido.valor_tabela),
    descontoPercentual: Number(pedido.desconto_percentual), parcelas: pedido.parcelas,
    total: Number(pedido.total), frete: Number(pedido.frete),
    meioPagamento: pedido.meio_pagamento, reservaExpiraEm: pedido.reserva_expira_em,
    pagamentoConfirmadoEm: pedido.pagamento_confirmado_em, simulado: pedido.simulado,
    criadoEm: pedido.criado_em,
  };
}

export async function rotasV3(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/comercial/v3/condicoes', { preHandler: autenticar }, async () => {
    return { condicoes: await v3Repo.listarCondicoesFluxo() };
  });

  app.post('/api/v1/comercial/v3/condicoes', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const dados = condicaoSchema.parse(request.body);
    if (dados.produtoId) {
      const produto = (await produtosRepo.listar(false)).find((item) => item.id === dados.produtoId);
      if (!produto) throw new HttpError(422, 'Produto inválido', 'Produto não encontrado', 'urn:maria-clara:validacao');
    }
    const condicao = await v3Repo.salvarCondicaoFluxo({ ...dados, criadoPor: request.perfil.id });
    if (dados.produtoId) {
      const conflitos = (await catalogoRepo.listarConflitos('pendente'))
        .filter((item) => item.produto_id === dados.produtoId && item.modalidade === dados.codigo);
      if (conflitos.length === 0) {
        await catalogoRepo.salvarCondicao({
          produtoId: dados.produtoId,
          modalidade: dados.codigo,
          rotuloModalidade: dados.codigo === 'ton_pronta_entrega' ? 'Pronta entrega local' : 'Venda convencional',
          valorTabela: dados.valorTabela,
          tipoDesconto: 'percentual',
          descontoPercentual: dados.descontoPercentual,
          parcelasMax: dados.parcelasMax,
          jurosPercentual: dados.jurosPercentual,
          freteGratis: dados.freteGratis,
          prazoMinDias: dados.prazoMinDias,
          prazoMaxDias: dados.prazoMaxDias,
          linkContratacao: dados.linkContratacao,
          linkCartao: dados.linkCartao,
          pixChaveMascarada: dados.pixChaveMascarada,
          pixBeneficiario: dados.pixBeneficiario,
          territorio: dados.territorio,
          aplicativos: dados.aplicativos,
          canais: dados.canais,
          simulacao: dados.simulacao,
          estado: dados.publicada ? 'publicado' : 'rascunho',
          vigenciaInicio: dados.vigenciaInicio,
          vigenciaFim: dados.vigenciaFim,
          origemMigracao: 'condicao_v3',
          condicaoV3Id: condicao.id,
          atorId: request.perfil.id,
          motivo: 'condicao_v3_legada_salva',
        });
      }
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'condicao_fluxo.criada', entidade: 'condicoes_fluxo',
      entidadeId: condicao.id, dados: { codigo: condicao.codigo, versao: condicao.versao, publicada: condicao.publicada },
      ip: request.ip,
    });
    return reply.status(201).send({ condicao });
  });

  app.get('/api/v1/comercial/v3/estoque', { preHandler: autenticar }, async () => {
    const produtos = (await produtosRepo.listar(false)).filter((produto) => produto.ativo);
    const estoque = await Promise.all(produtos.map(async (produto) => ({
      produtoId: produto.id, codigo: produto.codigo, nome: produto.nome,
      ...(await v3Repo.obterEstoque(produto.id)),
    })));
    return { estoque };
  });

  app.post('/api/v1/comercial/v3/estoque', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const dados = estoqueSchema.parse(request.body);
    await v3Repo.definirEstoque(dados.produtoId, dados.quantidade);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'estoque.definido', entidade: 'estoque_produtos',
      entidadeId: dados.produtoId, dados: { quantidade: dados.quantidade }, ip: request.ip,
    });
    return { ok: true, ...(await v3Repo.obterEstoque(dados.produtoId)) };
  });

  app.get('/api/v1/comercial/v3/pedidos', { preHandler: autenticar }, async () => {
    return { pedidos: (await pedidosRepo.listarPedidos(100)).map(pedidoSeguro) };
  });

  app.post('/api/v1/comercial/v3/pedidos/:id/pagamento/confirmar', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const pedido = await pedidosRepo.confirmarPagamento(id, request.perfil.id);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'pedido.pagamento_confirmado', entidade: 'pedidos_diretos',
      entidadeId: id, dados: { status: pedido.status, simulado: pedido.simulado }, ip: request.ip,
    });
    return { pedido: pedidoSeguro(pedido) };
  });

  app.post('/api/v1/comercial/v3/pedidos/:id/cancelar', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const pedido = await pedidosRepo.cancelarPedido(id);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id, acao: 'pedido.cancelado', entidade: 'pedidos_diretos',
      entidadeId: id, dados: { status: pedido.status }, ip: request.ip,
    });
    return { pedido: pedidoSeguro(pedido) };
  });
}
