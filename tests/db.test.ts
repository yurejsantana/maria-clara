import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prepararBanco } from './helpers';

let db: typeof import('@maria-clara/db');

before(async () => {
  await prepararBanco({ reset: true });
  db = await import('@maria-clara/db');
});

after(async () => {
  await db?.fecharPool();
});

test('migrations são idempotentes', async () => {
  const aplicadas = await db.aplicarMigrations();
  assert.deepEqual(aplicadas, []);
});

test('carga inicial tem configurações, cidades, produtos e taxas', async () => {
  const contagens = await db.contarRegistros();

  assert.equal(contagens.configuracoes, 33);
  assert.equal(contagens.municipios_brasil, 5571);
  assert.equal(contagens.cidades_territorio, 5);
  assert.equal(contagens.produtos, 4);
  assert.equal(contagens.ofertas, 4);
  assert.equal(contagens.taxas, 4);
});

test('valor final da oferta é calculado pelo banco', async () => {
  const resultado = await db.query<{ codigo: string; valor_final: string }>(`
    select p.codigo, o.valor_final::text
    from ofertas o join produtos p on p.id = o.produto_id
    order by p.prioridade
  `);

  assert.deepEqual(
    resultado.rows.map((linha) => [linha.codigo, Number(linha.valor_final)]),
    [
      ['t3_smart', 143.91],
      ['t3', 81],
      ['t2', 31.77],
      ['t1', 12.6],
    ],
  );
});

test('base do IBGE distingue cidade atendida, fora do território e inexistente', async () => {
  const crato = await db.query<{ total: string }>(
    `select count(*)::text as total from cidades_territorio c
     join municipios_brasil m on m.codigo_ibge = c.municipio_id
     where m.nome_normalizado = 'crato' and m.uf = 'CE'`,
  );
  const fortaleza = await db.query<{ total: string }>(
    `select count(*)::text as total from municipios_brasil
     where nome_normalizado = 'fortaleza' and uf = 'CE'`,
  );
  const inexistente = await db.query<{ total: string }>(
    `select count(*)::text as total from municipios_brasil where nome_normalizado = 'cidade inventada'`,
  );

  assert.equal(Number(crato.rows[0]?.total), 1);
  assert.equal(Number(fortaleza.rows[0]?.total), 1);
  assert.equal(Number(inexistente.rows[0]?.total), 0);
});

test('taxas com vigência sobreposta são rejeitadas', async () => {
  await assert.rejects(
    () => db.query(`
      insert into taxas (plano, bandeira, prazo, modalidade, parcelas, periodo, percentual, fonte, vigencia_inicio, vigencia_fim)
      values ('Ton Mega+', 'visa_mastercard', 'um_dia_util', 'debito', 1, 'promocional', 0.50, 'teste', current_date, current_date + 30)
    `),
    (erro: { code?: string }) => erro.code === '23P01',
  );
});

test('taxas adjacentes sem sobreposição são aceitas', async () => {
  await db.query(`
    insert into taxas (plano, bandeira, prazo, modalidade, parcelas, periodo, percentual, fonte, vigencia_inicio, vigencia_fim)
    values ('Ton Mega+', 'elo_amex', 'na_hora', 'debito', 1, 'promocional', 1.50, 'teste', '2027-01-01', '2027-02-01')
  `);
  await db.query(`
    insert into taxas (plano, bandeira, prazo, modalidade, parcelas, periodo, percentual, fonte, vigencia_inicio, vigencia_fim)
    values ('Ton Mega+', 'elo_amex', 'na_hora', 'debito', 1, 'promocional', 1.40, 'teste', '2027-02-01', '2027-03-01')
  `);

  const total = await db.query<{ total: string }>(
    `select count(*)::text as total from taxas where fonte = 'teste'`,
  );
  assert.equal(Number(total.rows[0]?.total), 2);

  await db.query(`delete from taxas where fonte = 'teste'`);
});

test('prompt base identifica a agente como assistente virtual da operação', async () => {
  const resultado = await db.query<{ conteudo: string }>(`
    select v.conteudo from prompt_versoes v
    join prompts p on p.id = v.prompt_id
    where p.nome = 'base' and v.ativo
  `);

  assert.match(resultado.rows[0]?.conteudo ?? '', /assistente virtual da operação/);
});


test('reinicializações preservam o auth_user_id do administrador', async () => {
  const authUserId = randomUUID();
  const email = `admin.${authUserId}@teste.local`;

  await db.query('insert into auth.users (id, email) values ($1, $2)', [authUserId, email]);
  await db.query(
    `insert into perfis (nome, email, papel, ativo, auth_user_id)
     values ('Admin Supabase', $1, 'admin', true, $2)`,
    [email, authUserId],
  );

  await db.garantirAdmin({ email, senha: 'senha-nova-do-teste', nome: 'Admin Supabase' });
  const semReset = await db.query<{ auth_user_id: string | null }>(
    'select auth_user_id from perfis where email = $1', [email],
  );
  assert.equal(semReset.rows[0]?.auth_user_id, authUserId);

  await db.garantirAdmin({
    email, senha: 'outra-senha-do-teste', nome: 'Admin Supabase', atualizarSenha: true,
  });
  const comReset = await db.query<{ auth_user_id: string | null; papel: string }>(
    'select auth_user_id, papel from perfis where email = $1', [email],
  );
  assert.equal(comReset.rows[0]?.auth_user_id, authUserId);
  assert.equal(comReset.rows[0]?.papel, 'admin');

  await db.query('delete from perfis where email = $1', [email]);
  await db.query('delete from auth.users where id = $1', [authUserId]);
});
