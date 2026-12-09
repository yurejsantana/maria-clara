import type { FastifyInstance } from 'fastify';
import { verificarSenha } from '@maria-clara/core';
import { perfisRepo } from '@maria-clara/db';
import { loginSchema } from '@maria-clara/shared';
import { config } from '../config';
import { HttpError } from '../errors';
import { assinarToken } from '../auth/jwt';
import { autenticar } from '../auth/middleware';

function perfilPublico(perfil: {
  id: string;
  nome: string;
  email: string;
  papel: string;
  ativo: boolean;
}) {
  return {
    id: perfil.id,
    nome: perfil.nome,
    email: perfil.email,
    papel: perfil.papel,
    ativo: perfil.ativo,
  };
}

export async function rotasAuth(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/auth/config', async () => ({
    provedor: config.AUTH_PROVIDER,
    supabaseUrl: config.AUTH_PROVIDER === 'supabase' ? config.SUPABASE_URL ?? null : null,
    // A chave anon é pública por definição; a service_role nunca sai do backend.
    supabaseAnonKey: config.AUTH_PROVIDER === 'supabase' ? config.SUPABASE_ANON_KEY ?? null : null,
  }));

  app.post('/api/v1/auth/login', {
    config: { rateLimit: { max: config.NODE_ENV === 'test' ? 1000 : 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    if (config.AUTH_PROVIDER !== 'local') {
      throw new HttpError(400, 'Login local desativado', 'Use o Supabase Auth no frontend', 'urn:maria-clara:login-local');
    }

    const dados = loginSchema.parse(request.body);
    const perfil = await perfisRepo.buscarPorEmail(dados.email);

    if (!perfil?.senha_hash || !perfil.ativo) {
      throw new HttpError(401, 'Credenciais inválidas', 'E-mail ou senha incorretos', 'urn:maria-clara:credenciais');
    }

    const senhaConfere = await verificarSenha(dados.senha, perfil.senha_hash);
    if (!senhaConfere) {
      throw new HttpError(401, 'Credenciais inválidas', 'E-mail ou senha incorretos', 'urn:maria-clara:credenciais');
    }

    const token = await assinarToken(perfil);
    return reply.send({ ...token, perfil: perfilPublico(perfil) });
  });

  app.get('/api/v1/auth/me', { preHandler: autenticar }, async (request) => {
    return { perfil: perfilPublico(request.perfil) };
  });

  app.post('/api/v1/auth/logout', { preHandler: autenticar }, async (_request, reply) => {
    return reply.status(204).send();
  });
}
