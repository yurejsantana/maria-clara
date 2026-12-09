import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from 'jose';
import type { Papel } from '@maria-clara/shared';
import { config } from '../config';

const segredo = new TextEncoder().encode(config.AUTH_JWT_SECRET);
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

export interface TokenAssinado {
  token: string;
  expiraEm: string;
}

export async function assinarToken(perfil: {
  id: string;
  email: string;
  papel: Papel;
}): Promise<TokenAssinado> {
  const expiraEm = new Date(Date.now() + config.AUTH_TOKEN_TTL_HOURS * 60 * 60 * 1000);

  const token = await new SignJWT({ email: perfil.email, papel: perfil.papel })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(perfil.id)
    .setIssuer(config.AUTH_JWT_ISSUER)
    .setAudience(config.AUTH_JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiraEm.getTime() / 1000))
    .sign(segredo);

  return { token, expiraEm: expiraEm.toISOString() };
}

export async function verificarToken(token: string): Promise<JWTPayload> {
  if (config.AUTH_PROVIDER === 'local') {
    const { payload } = await jwtVerify(token, segredo, {
      issuer: config.AUTH_JWT_ISSUER,
      audience: config.AUTH_JWT_AUDIENCE,
    });
    return payload;
  }

  if (!config.SUPABASE_URL) {
    throw new Error('SUPABASE_URL é obrigatória com AUTH_PROVIDER=supabase');
  }

  jwks ??= createRemoteJWKSet(new URL(`${config.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));

  const { payload } = await jwtVerify(token, jwks, {
    issuer: `${config.SUPABASE_URL}/auth/v1`,
    audience: 'authenticated',
  });
  return payload;
}
