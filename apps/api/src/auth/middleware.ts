import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Papel } from '@maria-clara/shared';
import { perfisRepo } from '@maria-clara/db';
import { config } from '../config';
import { HttpError } from '../errors';
import { verificarToken } from './jwt';

export async function autenticar(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const cabecalho = request.headers.authorization;
  if (!cabecalho?.startsWith('Bearer ')) {
    throw new HttpError(401, 'Não autenticado', 'Informe o token de acesso', 'urn:maria-clara:nao-autenticado');
  }

  let sub: string | undefined;
  try {
    const payload = await verificarToken(cabecalho.slice(7));
    sub = payload.sub;
  } catch {
    throw new HttpError(401, 'Sessão inválida', 'Token expirado ou inválido', 'urn:maria-clara:token-invalido');
  }

  if (!sub) {
    throw new HttpError(401, 'Sessão inválida', 'Token sem identificação', 'urn:maria-clara:token-invalido');
  }

  const perfil = config.AUTH_PROVIDER === 'local'
    ? await perfisRepo.buscarPorId(sub)
    : await perfisRepo.buscarPorAuthUserId(sub);

  if (!perfil || !perfil.ativo) {
    throw new HttpError(403, 'Acesso negado', 'Usuário sem perfil ativo', 'urn:maria-clara:sem-perfil');
  }

  request.perfil = perfil;
}

export function exigirPapel(...papeis: Papel[]) {
  return async (request: FastifyRequest): Promise<void> => {
    if (!papeis.includes(request.perfil.papel)) {
      throw new HttpError(403, 'Acesso negado', 'Seu perfil não permite esta ação', 'urn:maria-clara:sem-permissao');
    }
  };
}
