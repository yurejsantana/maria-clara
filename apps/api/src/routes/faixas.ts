import type { FastifyInstance } from 'fastify';
import { faixasRepo } from '@maria-clara/db';
import { autenticar } from '../auth/middleware';

export async function rotasFaixas(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/faixas', { preHandler: autenticar }, async () => {
    const faixas = await faixasRepo.listar();
    return {
      faixas: faixas.map((faixa) => ({
        id: faixa.id,
        rotulo: faixa.rotulo,
        minimo: faixa.minimo,
        maximo: faixa.maximo,
        perfilSugerido: faixa.perfil_sugerido,
        ordem: faixa.ordem,
      })),
    };
  });
}
