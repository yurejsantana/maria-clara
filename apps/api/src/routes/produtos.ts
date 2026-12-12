import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, catalogoRepo, ofertasRepo, produtosRepo } from '@maria-clara/db';
import { atualizarProdutoSchema, midiaSchema, produtoSchema } from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { config } from '../config';
import { HttpError } from '../errors';
import {
  condicaoCatalogoParaJson, conflitoCatalogoParaJson, midiaParaJson, produtoParaJson,
} from '../serializadores';

const EXTENSOES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export async function rotasProdutos(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/produtos', { preHandler: autenticar }, async (request) => {
    const incluirInativos = (request.query as { incluirInativos?: string }).incluirInativos !== '0';
    const [produtos, ofertas, midias, condicoes, conflitos] = await Promise.all([
      produtosRepo.listar(incluirInativos),
      ofertasRepo.listar(),
      produtosRepo.listarTodasMidias(),
      catalogoRepo.listarCondicoes(),
      catalogoRepo.listarConflitos('pendente'),
    ]);

    return {
      produtos: produtos.map((produto) => ({
        ...produtoParaJson(produto),
        midias: midias.filter((midia) => midia.produto_id === produto.id).map(midiaParaJson),
        condicoes: condicoes
          .filter((condicao) => condicao.produto_id === produto.id)
          .map(condicaoCatalogoParaJson),
        conflitosPendentes: conflitos
          .filter((conflito) => conflito.produto_id === produto.id)
          .map(conflitoCatalogoParaJson),
        ofertas: ofertas
          .filter((oferta) => oferta.produto_id === produto.id)
          .map((oferta) => ({
            id: oferta.id,
            produtoId: produto.id,
            produtoNome: produto.nome,
            linkContratacao: oferta.link_contratacao,
            valorTabela: oferta.valor_tabela,
            descontoPercentual: oferta.desconto_percentual,
            valorFinal: oferta.valor_final,
            estado: oferta.estado,
            parcelasMax: oferta.parcelas_max,
            vigenciaInicio: oferta.vigencia_inicio,
            vigenciaFim: oferta.vigencia_fim,
          })),
      })),
    };
  });

  app.get('/api/v1/produtos/:id', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    const produto = await produtosRepo.buscar(id);
    if (!produto) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    const midias = await produtosRepo.listarMidias(id);
    return { produto: produtoParaJson(produto), midias: midias.map(midiaParaJson) };
  });

  app.post('/api/v1/produtos', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const dados = produtoSchema.parse(request.body);
    const produto = await produtosRepo.criar(dados);

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'produto.criado',
      entidade: 'produtos',
      entidadeId: produto.id,
      dados: { nome: produto.nome, codigo: produto.codigo, prioridade: produto.prioridade },
      ip: request.ip,
    });

    return reply.status(201).send({ produto: produtoParaJson(produto) });
  });

  app.put('/api/v1/produtos/:id', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const dados = atualizarProdutoSchema.parse(request.body);
    const anterior = await produtosRepo.buscar(id);
    if (!anterior) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }

    const produto = await produtosRepo.atualizar(id, dados);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'produto.atualizado',
      entidade: 'produtos',
      entidadeId: id,
      dados: { anterior: produtoParaJson(anterior), novo: produto && produtoParaJson(produto) },
      ip: request.ip,
    });

    return { produto: produto && produtoParaJson(produto) };
  });

  app.patch('/api/v1/produtos/:id/ativo', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { ativo } = z.object({ ativo: z.boolean() }).parse(request.body);
    const produto = await produtosRepo.atualizar(id, { ativo });
    if (!produto) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: ativo ? 'produto.ativado' : 'produto.desativado',
      entidade: 'produtos',
      entidadeId: id,
      dados: { ativo },
      ip: request.ip,
    });
    return { produto: produtoParaJson(produto) };
  });

  app.delete('/api/v1/produtos/:id', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const [ofertas, condicoes] = await Promise.all([
      ofertasRepo.listar(id),
      catalogoRepo.listarCondicoes(id),
    ]);
    if (ofertas.length > 0 || condicoes.length > 0) {
      throw new HttpError(
        409,
        'Produto em uso',
        'Desative o produto em vez de excluir: existem condições comerciais ou ofertas vinculadas',
        'urn:maria-clara:conflito',
      );
    }
    const removido = await produtosRepo.excluir(id);
    if (!removido) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'produto.excluido',
      entidade: 'produtos',
      entidadeId: id,
      ip: request.ip,
    });
    return reply.status(204).send();
  });

  app.post('/api/v1/produtos/:id/midias', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const produto = await produtosRepo.buscar(id);
    if (!produto) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }

    if (request.isMultipart()) {
      const arquivo = await request.file();
      if (!arquivo) {
        throw new HttpError(422, 'Dados inválidos', 'Envie uma imagem', 'urn:maria-clara:validacao');
      }
      const extensao = EXTENSOES[arquivo.mimetype];
      if (!extensao) {
        throw new HttpError(422, 'Formato não suportado', 'Use JPG, PNG, WEBP ou GIF', 'urn:maria-clara:validacao');
      }

      const nome = `${randomUUID()}.${extensao}`;
      const pasta = path.join(config.STORAGE_DIR, 'produtos', id);
      await mkdir(pasta, { recursive: true });
      await pipeline(arquivo.file, createWriteStream(path.join(pasta, nome)));

      const caminho = `produtos/${id}/${nome}`;
      const midia = await produtosRepo.criarMidia({
        produtoId: id,
        tipo: 'foto',
        caminho,
        url: `/media/${caminho}`,
        textoAlt: produto.nome,
        oficial: true,
      });
      await auditoriaRepo.registrar({
        atorId: request.perfil.id,
        acao: 'produto.midia_adicionada',
        entidade: 'produtos',
        entidadeId: id,
        dados: { midia: midia.id, caminho },
        ip: request.ip,
      });
      return reply.status(201).send({ midia: midiaParaJson(midia) });
    }

    const dados = midiaSchema.parse(request.body);
    const midia = await produtosRepo.criarMidia({
      produtoId: id,
      tipo: dados.tipo,
      caminho: dados.caminho ?? dados.url,
      url: dados.url,
      textoAlt: dados.textoAlt ?? produto.nome,
      ordem: dados.ordem,
      oficial: dados.oficial ?? true,
    });
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'produto.midia_adicionada',
      entidade: 'produtos',
      entidadeId: id,
      dados: { midia: midia.id, url: midia.url },
      ip: request.ip,
    });
    return reply.status(201).send({ midia: midiaParaJson(midia) });
  });

  app.delete('/api/v1/produtos/:id/midias/:midiaId', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const { id, midiaId } = request.params as { id: string; midiaId: string };
    const removida = await produtosRepo.excluirMidia(id, midiaId);
    if (!removida) {
      throw new HttpError(404, 'Mídia não encontrada', midiaId, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'produto.midia_removida',
      entidade: 'produtos',
      entidadeId: id,
      dados: { midia: midiaId },
      ip: request.ip,
    });
    return reply.status(204).send();
  });
}
