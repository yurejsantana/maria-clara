import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';

// Correção pontual: homologacao_resultados.determinismo nasce como lista ([]).
// Resultados pendentes ou encerrados por erro de infraestrutura não podem
// devolver objeto, pois a tela executa .map na lista de verificações.

const { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } = await import('./helpers');
const { normalizarLista } = await import('../apps/web/src/pages/homologacao-payload');

let app: FastifyInstance;
let token = '';
let db: typeof import('@maria-clara/db');

before(async () => {
  // O teste cria uma linha legada em formato de objeto para provar a proteção
  // da API; o reset garante que sobras de execuções anteriores não contaminem
  // a contagem inicial de registros inválidos.
  await prepararBanco({ reset: true });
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

test('normalizarLista aceita arrays e descarta formatos inesperados', () => {
  assert.deepEqual(normalizarLista([{ id: 'ok' }]), [{ id: 'ok' }]);
  assert.deepEqual(normalizarLista([]), []);
  assert.deepEqual(normalizarLista(undefined), []);
  assert.deepEqual(normalizarLista(null), []);
  assert.deepEqual(normalizarLista({}), []);
  assert.deepEqual(normalizarLista('texto'), []);
});

test('banco usa default de lista e não mantém determinismo em formato de objeto', async () => {
  const defaults = await db.query<{ table_name: string; column_default: string | null }>(
    `select table_name, column_default
       from information_schema.columns
      where column_name = 'determinismo'
        and table_name in ('homologacao_resultados', 'homologacao_auditorias')
      order by table_name`,
  );
  assert.equal(defaults.rows.length, 2);
  for (const linha of defaults.rows) {
    assert.match(String(linha.column_default), /\[\]/, `${linha.table_name} deve usar '[]'::jsonb`);
  }

  const invalidos = await db.query<{ resultados: number; auditorias: number }>(
    `select
       (select count(*)::int from homologacao_resultados
         where determinismo is null or jsonb_typeof(determinismo) <> 'array') as resultados,
       (select count(*)::int from homologacao_auditorias
         where determinismo is null or jsonb_typeof(determinismo) <> 'array') as auditorias`,
  );
  assert.equal(invalidos.rows[0]!.resultados, 0);
  assert.equal(invalidos.rows[0]!.auditorias, 0);
});

test('resultados V2 e V3 chegam à interface como lista, inclusive registro legado em objeto', async () => {
  const v2 = await db.homologacaoRepo.criarExecucao({
    nome: 'fix determinismo v2', modalidade: 'personalizado', totalCenarios: 1, criadoPor: null,
    configuracao: { conjuntoCodigo: 'v2', conjuntoVersao: null },
  });
  const v3 = await db.homologacaoRepo.criarExecucao({
    nome: 'fix determinismo v3', modalidade: 'personalizado', totalCenarios: 1, criadoPor: null,
    configuracao: { conjuntoCodigo: 'v3_comercial', conjuntoVersao: 1 },
  });

  const resultadoV2 = await db.homologacaoRepo.criarResultado({
    execucaoId: v2.id, cenarioId: 'ton-qual-01', categoria: 'qualificacao_ton', repeticao: 1,
  });
  const resultadoV3 = await db.homologacaoRepo.criarResultado({
    execucaoId: v3.id, cenarioId: 'ton-qual-01', categoria: 'qualificacao_ton', repeticao: 1,
  });

  // Resultado novo já nasce com lista vazia, não com {}.
  assert.ok(Array.isArray(resultadoV2.determinismo));
  assert.ok(Array.isArray(resultadoV3.determinismo));

  // Simula linha gravada antes da 0013 (objeto) para provar a proteção na borda da API.
  await db.query(`update homologacao_resultados set determinismo = '{}'::jsonb where id = $1`, [resultadoV3.id]);

  for (const execucaoId of [v2.id, v3.id]) {
    const resposta = await app.inject({
      method: 'GET', url: `/api/v1/homologacao/execucoes/${execucaoId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(resposta.statusCode, 200);
    const resultados = resposta.json().resultados as Array<{ determinismo: unknown; conversa: unknown; ferramentas: unknown }>;
    assert.equal(resultados.length, 1);
    assert.ok(Array.isArray(resultados[0]!.determinismo), `execução ${execucaoId} deve devolver lista`);
    assert.ok(Array.isArray(resultados[0]!.conversa));
    assert.ok(Array.isArray(resultados[0]!.ferramentas));
    // A tela aplica exatamente este helper antes do .map.
    assert.deepEqual(normalizarLista(resultados[0]!.determinismo), []);
  }
  await db.query(`update homologacao_resultados set determinismo = '[]'::jsonb where id = $1`, [resultadoV3.id]);
});
