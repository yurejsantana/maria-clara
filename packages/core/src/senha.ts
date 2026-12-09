import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const TAMANHO_CHAVE = 64;

export async function gerarHashSenha(senha: string): Promise<string> {
  const sal = randomBytes(16).toString('hex');
  const derivada = (await scrypt(senha, sal, TAMANHO_CHAVE)) as Buffer;
  return `scrypt:${sal}:${derivada.toString('hex')}`;
}

export async function verificarSenha(senha: string, hash: string): Promise<boolean> {
  const partes = hash.split(':');
  if (partes.length !== 3 || partes[0] !== 'scrypt') return false;

  const [, sal, esperado] = partes;
  if (!sal || !esperado) return false;

  const derivada = (await scrypt(senha, sal, TAMANHO_CHAVE)) as Buffer;
  const esperadoBuffer = Buffer.from(esperado, 'hex');
  if (esperadoBuffer.length !== derivada.length) return false;

  return timingSafeEqual(esperadoBuffer, derivada);
}
