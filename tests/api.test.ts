import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');

before(async () => {
  await prepararBanco();
  db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

async function login(email: string, senha: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, senha },
  });
}

test('health responde com banco conectado', async () => {
  const resposta = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(resposta.statusCode, 200);

  const corpo = resposta.json();
  assert.equal(corpo.status, 'ok');
  assert.equal(corpo.banco, 'ok');
});

test('configuração pública de autenticação não expõe segredos', async () => {
  const resposta = await app.inject({ method: 'GET', url: '/api/v1/auth/config' });
  assert.equal(resposta.statusCode, 200);
  const corpo = resposta.json();
  assert.equal(corpo.provedor, 'local');
  assert.equal(corpo.supabaseUrl, null);
  assert.equal(corpo.supabaseAnonKey, null);
  assert.equal('serviceRoleKey' in corpo, false);
});

test('login com senha errada retorna 401', async () => {
  const resposta = await login(ADMIN_EMAIL, 'senha-incorreta');
  assert.equal(resposta.statusCode, 401);
  assert.equal(resposta.json().title, 'Credenciais inválidas');
});

test('login correto devolve token e perfil', async () => {
  const resposta = await login(ADMIN_EMAIL, ADMIN_SENHA);
  assert.equal(resposta.statusCode, 200);

  const corpo = resposta.json();
  assert.ok(corpo.token);
  assert.equal(corpo.perfil.email, ADMIN_EMAIL);
  assert.equal(corpo.perfil.papel, 'admin');
});

test('configurações exigem autenticação', async () => {
  const resposta = await app.inject({ method: 'GET', url: '/api/v1/configuracoes' });
  assert.equal(resposta.statusCode, 401);
});

test('administrador lê e altera configuração com auditoria', async () => {
  const sessao = await login(ADMIN_EMAIL, ADMIN_SENHA);
  const token = sessao.json().token as string;

  const lista = await app.inject({
    method: 'GET',
    url: '/api/v1/configuracoes',
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(lista.statusCode, 200);
  assert.ok(lista.json().configuracoes.some((item: { chave: string }) => item.chave === 'classificacao.limite_stone'));

  const alteracao = await app.inject({
    method: 'PUT',
    url: '/api/v1/configuracoes/comercial.desconto_adesao_percentual',
    headers: { authorization: `Bearer ${token}` },
    payload: { valor: 20 },
  });
  assert.equal(alteracao.statusCode, 200);
  assert.equal(alteracao.json().configuracao.valor, 20);

  const auditoria = await db.query<{ total: string }>(`
    select count(*)::text as total from logs_auditoria
    where entidade = 'configuracoes' and entidade_id = 'comercial.desconto_adesao_percentual'
  `);
  assert.ok(Number(auditoria.rows[0]?.total) >= 1);

  const restauracao = await app.inject({
    method: 'PUT',
    url: '/api/v1/configuracoes/comercial.desconto_adesao_percentual',
    headers: { authorization: `Bearer ${token}` },
    payload: { valor: 25 },
  });
  assert.equal(restauracao.statusCode, 200);
});

test('atendente não altera configuração', async () => {
  const sessaoAdmin = await login(ADMIN_EMAIL, ADMIN_SENHA);
  const tokenAdmin = sessaoAdmin.json().token as string;
  const email = `atendente.${Date.now()}@teste.local`;

  const criacao = await app.inject({
    method: 'POST',
    url: '/api/v1/usuarios',
    headers: { authorization: `Bearer ${tokenAdmin}` },
    payload: {
      nome: 'Atendente de teste',
      email,
      senha: 'senha-atendente-123',
      papel: 'atendente',
    },
  });
  assert.equal(criacao.statusCode, 201);

  const sessao = await login(email, 'senha-atendente-123');
  assert.equal(sessao.statusCode, 200);

  const alteracao = await app.inject({
    method: 'PUT',
    url: '/api/v1/configuracoes/classificacao.limite_stone',
    headers: { authorization: `Bearer ${sessao.json().token}` },
    payload: { valor: 12000 },
  });
  assert.equal(alteracao.statusCode, 403);
});

test('perfil inativo recebe 403 mesmo com token válido', async () => {
  const sessao = await login(ADMIN_EMAIL, ADMIN_SENHA);
  const token = sessao.json().token as string;

  try {
    await db.query('update perfis set ativo = false where email = $1', [ADMIN_EMAIL]);

    const resposta = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(resposta.statusCode, 403);
    assert.equal(resposta.json().title, 'Acesso negado');
  } finally {
    await db.query('update perfis set ativo = true where email = $1', [ADMIN_EMAIL]);
  }
});
