import type { FastifyInstance } from 'fastify';
import { historicoRepo } from '@maria-clara/db';
import { autenticar } from '../auth/middleware';

export async function rotasHistorico(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/historico-comercial', { preHandler: autenticar }, async (request) => {
    const query = request.query as { entidade?: string; limite?: string };
    const registros = await historicoRepo.listar({
      entidade: query.entidade,
      limite: query.limite ? Number(query.limite) : 50,
    });

    return {
      registros: registros.map((registro) => ({
        id: registro.id,
        acao: registro.acao,
        entidade: registro.entidade,
        entidadeId: registro.entidade_id,
        dados: registro.dados,
        autor: registro.autor,
        criadoEm: registro.criado_em,
      })),
    };
  });
}
