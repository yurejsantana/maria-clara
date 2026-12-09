import { gerarHashSenha } from '@maria-clara/core';
import { query } from './client';

export interface DadosAdmin {
  email: string;
  senha: string;
  nome?: string;
  atualizarSenha?: boolean;
}

export async function garantirAdmin(dados: DadosAdmin): Promise<void> {
  const nome = dados.nome ?? process.env.ADMIN_NAME ?? 'Administrador';
  const existente = await query<{ id: string }>('select id from perfis where email = $1', [dados.email]);

  if (existente.rowCount && existente.rows[0]) {
    if (!dados.atualizarSenha) return;

    const hash = await gerarHashSenha(dados.senha);
    await query(
      `update perfis set senha_hash = $2, papel = 'admin', ativo = true where id = $1`,
      [existente.rows[0].id, hash],
    );
    return;
  }

  const hash = await gerarHashSenha(dados.senha);
  await query(
    `insert into perfis (nome, email, senha_hash, papel, ativo)
     values ($1, $2, $3, 'admin', true)`,
    [nome, dados.email, hash],
  );
}

export async function garantirAdminDoAmbiente(): Promise<void> {
  const email = process.env.ADMIN_EMAIL;
  const senha = process.env.ADMIN_PASSWORD;

  if (!email || !senha) {
    throw new Error('ADMIN_EMAIL e ADMIN_PASSWORD são obrigatórios para criar o administrador');
  }
  if (senha.length < 8) {
    throw new Error('ADMIN_PASSWORD deve ter pelo menos 8 caracteres');
  }
  if (
    process.env.NODE_ENV === 'production'
    && process.env.ALLOW_INSECURE_ADMIN !== 'true'
    && ['troque-esta-senha', 'senha-teste-123', 'admin'].includes(senha)
  ) {
    throw new Error(
      'ADMIN_PASSWORD usa a senha padrão de desenvolvimento. Defina uma senha forte antes de criar o administrador em produção.',
    );
  }

  await garantirAdmin({
    email,
    senha,
    nome: process.env.ADMIN_NAME,
    atualizarSenha: process.env.ADMIN_RESET_PASSWORD === 'true',
  });
}
