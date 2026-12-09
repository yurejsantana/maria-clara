import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { prepararBanco } from './helpers';

let db: typeof import('@maria-clara/db');
let client: PoolClient;
const authUserId = randomUUID();
const leadId = randomUUID();

before(async () => {
  await prepararBanco();
  db = await import('@maria-clara/db');
  client = await db.getPool().connect();

  await client.query('insert into auth.users (id, email) values ($1, $2)', [
    authUserId,
    `rls.${authUserId}@teste.local`,
  ]);
  await client.query(
    `insert into perfis (nome, email, papel, ativo, auth_user_id)
     values ('Perfil RLS', $1, 'admin', true, $2)`,
    [`rls.${authUserId}@teste.local`, authUserId],
  );
  await client.query(
    `insert into leads (id, telefone, nome, perfil, estagio_ton)
     values ($1, '5511999990000', 'Lead RLS', 'ton', 'novo')`,
    [leadId],
  );
});

after(async () => {
  if (client) {
    await client.query('reset role');
    await client.query('delete from leads where id = $1', [leadId]);
    await client.query('delete from perfis where auth_user_id = $1', [authUserId]);
    await client.query('delete from auth.users where id = $1', [authUserId]);
    client.release();
  }
  await db?.fecharPool();
});

test('anon não acessa a tabela de leads', async () => {
  await client.query('set role anon');
  await assert.rejects(
    () => client.query('select count(*) from leads'),
    (erro: { code?: string }) => erro.code === '42501',
  );
  await client.query('reset role');
});

test('authenticated sem vínculo de perfil não vê leads', async () => {
  await client.query('set role authenticated');
  await client.query(`select set_config('request.jwt.claim.sub', '', false)`);

  const resultado = await client.query<{ total: string }>('select count(*)::text as total from leads');
  assert.equal(Number(resultado.rows[0]?.total), 0);

  await client.query('reset role');
});

test('membro da equipe vê leads pelo RLS', async () => {
  await client.query('set role authenticated');
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [authUserId]);

  const resultado = await client.query<{ total: string }>('select count(*)::text as total from leads');
  assert.ok(Number(resultado.rows[0]?.total) >= 1);

  await client.query('reset role');
});

test('service_role lê leads sem restrição', async () => {
  await client.query('set role service_role');

  const resultado = await client.query<{ total: string }>('select count(*)::text as total from leads');
  assert.ok(Number(resultado.rows[0]?.total) >= 1);

  await client.query('reset role');
});

test('authenticated não escreve em leads', async () => {
  await client.query('set role authenticated');
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [authUserId]);

  await assert.rejects(
    () => client.query(
      `insert into leads (telefone, perfil, estagio_ton) values ('5511888880000', 'ton', 'novo')`,
    ),
    (erro: { code?: string }) => erro.code === '42501',
  );

  await client.query('reset role');
});
