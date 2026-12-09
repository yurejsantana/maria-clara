import type { FastifyInstance } from 'fastify';
import { query } from '@maria-clara/db';

export async function rotasSaude(app: FastifyInstance): Promise<void> {
  app.get('/health', async (_request, reply) => {
    let banco: 'ok' | 'erro' = 'ok';

    try {
      await query('select 1');
    } catch {
      banco = 'erro';
    }

    const status = banco === 'ok' ? 'ok' : 'degradado';
    return reply.status(banco === 'ok' ? 200 : 503).send({
      status,
      versao: process.env.npm_package_version ?? '0.1.0',
      banco,
      horario: new Date().toISOString(),
    });
  });
}
