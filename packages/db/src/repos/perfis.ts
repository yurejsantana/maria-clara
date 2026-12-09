import type { Papel } from '@maria-clara/shared';
import { query } from '../client';

export interface PerfilRow {
  id: string;
  auth_user_id: string | null;
  nome: string;
  email: string;
  senha_hash: string | null;
  papel: Papel;
  ativo: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

const COLUNAS = 'id, auth_user_id, nome, email, senha_hash, papel, ativo, criado_em, atualizado_em';

export async function buscarPorEmail(email: string): Promise<PerfilRow | null> {
  const resultado = await query<PerfilRow>(`select ${COLUNAS} from perfis where email = $1`, [email]);
  return resultado.rows[0] ?? null;
}

export async function buscarPorId(id: string): Promise<PerfilRow | null> {
  const resultado = await query<PerfilRow>(`select ${COLUNAS} from perfis where id = $1`, [id]);
  return resultado.rows[0] ?? null;
}

export async function buscarPorAuthUserId(authUserId: string): Promise<PerfilRow | null> {
  const resultado = await query<PerfilRow>(
    `select ${COLUNAS} from perfis where auth_user_id = $1`,
    [authUserId],
  );
  return resultado.rows[0] ?? null;
}

export async function listar(): Promise<PerfilRow[]> {
  const resultado = await query<PerfilRow>(`select ${COLUNAS} from perfis order by nome`);
  return resultado.rows;
}

export async function criar(dados: {
  nome: string;
  email: string;
  senhaHash: string | null;
  papel: Papel;
}): Promise<PerfilRow> {
  const resultado = await query<PerfilRow>(
    `insert into perfis (nome, email, senha_hash, papel, ativo)
     values ($1, $2, $3, $4, true)
     returning ${COLUNAS}`,
    [dados.nome, dados.email, dados.senhaHash, dados.papel],
  );

  const perfil = resultado.rows[0];
  if (!perfil) throw new Error('Falha ao criar perfil');
  return perfil;
}
