import type { PerfilRow } from '@maria-clara/db';

declare module 'fastify' {
  interface FastifyRequest {
    perfil: PerfilRow;
  }
}

export {};
