import type { FastifyInstance } from 'fastify';
import { autenticar } from '../auth/middleware';
import { avaliarProntidaoComercial } from '../prontidao/servico';

export async function rotasProntidao(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/prontidao', { preHandler: autenticar }, async () => {
    return { prontidao: await avaliarProntidaoComercial() };
  });
}
