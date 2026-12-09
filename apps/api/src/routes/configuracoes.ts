import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, configuracoesRepo } from '@maria-clara/db';
import {
  definicaoDe,
  validarParConfiguracao,
  validarValorConfiguracao,
} from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';

const corpoSchema = z.object({ valor: z.unknown() });

export async function rotasConfiguracoes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/configuracoes', { preHandler: autenticar }, async (request) => {
    const categoria = (request.query as { categoria?: string }).categoria;
    const configuracoes = await configuracoesRepo.listar(categoria);

    return {
      configuracoes: configuracoes.map((item) => ({
        chave: item.chave,
        valor: item.valor,
        categoria: item.categoria,
        descricao: item.descricao,
        atualizadoEm: item.atualizado_em,
        definicao: definicaoDe(item.chave)
          ? {
              tipo: definicaoDe(item.chave)!.tipo,
              minimo: definicaoDe(item.chave)!.minimo,
              maximo: definicaoDe(item.chave)!.maximo,
              opcoes: definicaoDe(item.chave)!.opcoes,
              unidade: definicaoDe(item.chave)!.unidade,
            }
          : null,
      })),
    };
  });

  app.put('/api/v1/configuracoes/:chave', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const { chave } = request.params as { chave: string };
    const corpo = request.body as Record<string, unknown> | undefined;

    if (!corpo || !('valor' in corpo)) {
      throw new HttpError(422, 'Dados inválidos', 'Envie o campo valor', 'urn:maria-clara:validacao');
    }

    corpoSchema.parse(corpo);

    const anterior = await configuracoesRepo.buscar(chave);
    if (!anterior) {
      throw new HttpError(404, 'Configuração não encontrada', chave, 'urn:maria-clara:nao-encontrado');
    }

    const problema = validarValorConfiguracao(chave, corpo.valor);
    if (problema) {
      throw new HttpError(422, 'Valor inválido', problema, 'urn:maria-clara:validacao');
    }

    const definicao = definicaoDe(chave);
    if (definicao?.par) {
      const outra = await configuracoesRepo.buscar(definicao.par.chave);
      const problemaPar = validarParConfiguracao(chave, corpo.valor, outra?.valor);
      if (problemaPar) {
        throw new HttpError(422, 'Valor inválido', problemaPar, 'urn:maria-clara:validacao');
      }
    }

    const atualizada = await configuracoesRepo.atualizar(chave, corpo.valor, request.perfil.id);

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'configuracao.atualizada',
      entidade: 'configuracoes',
      entidadeId: chave,
      dados: { anterior: anterior.valor, novo: corpo.valor },
      ip: request.ip,
    });

    return reply.send({
      configuracao: atualizada && {
        chave: atualizada.chave,
        valor: atualizada.valor,
        categoria: atualizada.categoria,
        descricao: atualizada.descricao,
        atualizadoEm: atualizada.atualizado_em,
      },
    });
  });
}
