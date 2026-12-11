import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';

// Garante o cenário "sem chave" mesmo que a máquina de teste tenha uma chave
// exportada no shell. O .env do projeto também deixa a variável vazia.
delete process.env.OPENAI_API_KEY;
delete process.env.OPENAI_BASE_URL;
delete process.env.OPENAI_API_BASE;

const { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } = await import('./helpers');

let app: FastifyInstance;
let token = '';
let db: typeof import('@maria-clara/db');

before(async () => {
  await prepararBanco();
  db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();
  const login = await app.inject({
    method: 'POST', url: '/api/v1/auth/login',
    payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
  });
  assert.equal(login.statusCode, 200);
  token = login.json().token as string;
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

test('sem OPENAI_API_KEY a API recusa iniciar com mensagem em português', async () => {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/homologacao/execucoes',
    headers: { authorization: `Bearer ${token}` },
    payload: {
      nome: 'homologação sem chave', modalidade: 'personalizado', categorias: [], cenarios: ['ton-qual-01'],
      modeloMariaClara: 'gpt-4.1-mini', modeloCliente: 'gpt-4.1-mini', modeloAuditor: 'gpt-4.1-mini',
      limiteTurnos: 1, repeticoes: 1, orcamentoMaximo: 0.5, maxChamadas: 4,
      conjuntoVersaoId: null, promptVersaoId: null,
    },
  });
  assert.equal(resposta.statusCode, 422);
  const corpo = resposta.json() as { title: string; detail: string };
  assert.equal(corpo.title, 'Não foi possível iniciar a homologação');
  assert.match(corpo.detail, /OPENAI_API_KEY não configurada/);
  assert.match(corpo.detail, /IA real/);
});
