import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import {
  aplicarCupom,
  calcularOferta,
  calcularTaxa,
  problemasDeCredenciais,
} from '@maria-clara/core';
import { validarParConfiguracao, validarValorConfiguracao } from '@maria-clara/shared';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');
let token: string;
let produtoId: string;

function autorizacao() {
  return { authorization: `Bearer ${token}` };
}

before(async () => {
  await prepararBanco();
  db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();

  const sessao = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
  });
  token = sessao.json().token as string;

  const produto = await app.inject({
    method: 'POST',
    url: '/api/v1/produtos',
    headers: autorizacao(),
    payload: {
      codigo: `teste_${Date.now()}`,
      marca: 'ton',
      nome: 'Produto de teste',
      prioridade: 1,
      caracteristicas: ['característica'],
      beneficios: ['benefício'],
    },
  });
  produtoId = produto.json().produto.id as string;
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

test('calculadora usa precisão decimal e arredondamento comercial', () => {
  const oferta = calcularOferta(191.88, 25);
  assert.equal(oferta.valorFinal, '143.91');

  const taxa = calcularTaxa(100, 1.99);
  assert.equal(taxa.valorTaxa, '1.99');
  assert.equal(taxa.valorLiquido, '98.01');

  const centavos = calcularTaxa('0.10', '0.20');
  assert.equal(centavos.valorTaxa, '0.00');
  assert.equal(centavos.valorLiquido, '0.10');

  assert.throws(() => calcularTaxa(-1, 1), /não pode ser negativo/);
  assert.throws(() => calcularTaxa(100, 100), /entre 0 e 99,99/);
});

test('cupom percentual e fixo respeitam o limite do valor', () => {
  const percentual = aplicarCupom(100, 'percentual', 10);
  assert.equal(percentual.valorFinal, '90.00');

  const fixo = aplicarCupom(30, 'valor_fixo', 50);
  assert.equal(fixo.desconto, '30.00');
  assert.equal(fixo.valorFinal, '0.00');
  assert.throws(() => aplicarCupom(10, 'percentual', 120), /não pode passar de 100%/);
});

test('validação tipada rejeita parâmetros fora dos limites', () => {
  assert.equal(validarValorConfiguracao('ia.temperatura', 0.7), null);
  assert.match(validarValorConfiguracao('ia.temperatura', 5) ?? '', /entre 0 e 2/);
  assert.match(validarValorConfiguracao('comercial.desconto_adesao_percentual', 120) ?? '', /entre 0 e 100/);
  assert.match(validarValorConfiguracao('comunicacao.atendimento_24h', 'sim') ?? '', /.+/);
  assert.equal(validarParConfiguracao('comunicacao.debounce_min_segundos', 9, 8), 'O mínimo deve ser menor ou igual ao máximo');
  assert.equal(validarParConfiguracao('comunicacao.debounce_min_segundos', 5, 8), null);
});

test('produção é bloqueada com credenciais padrão', () => {
  const problemas = problemasDeCredenciais({
    NODE_ENV: 'production',
    AUTH_JWT_SECRET: 'troque-por-uma-chave-aleatoria-de-32-caracteres',
    ADMIN_PASSWORD: 'troque-esta-senha',
    DATABASE_URL: 'postgres://maria_clara:maria_clara@localhost:5432/maria_clara_dev',
  });
  assert.equal(problemas.length, 3);

  const seguros = problemasDeCredenciais({
    NODE_ENV: 'production',
    AUTH_JWT_SECRET: 'uma-chave-aleatoria-forte-com-mais-de-32-caracteres',
    ADMIN_PASSWORD: 'senha-forte-de-producao',
    DATABASE_URL: 'postgres://app:segredo@db:5432/maria_clara',
  });
  assert.deepEqual(seguros, []);
  assert.deepEqual(problemasDeCredenciais({ NODE_ENV: 'development', AUTH_JWT_SECRET: 'curta' }), []);
});

test('produto pode ser criado, editado e desativado pelo painel', async () => {
  const edicao = await app.inject({
    method: 'PUT',
    url: `/api/v1/produtos/${produtoId}`,
    headers: autorizacao(),
    payload: { nome: 'Produto editado', beneficios: ['novo benefício'] },
  });
  assert.equal(edicao.statusCode, 200);
  assert.equal(edicao.json().produto.nome, 'Produto editado');
  assert.deepEqual(edicao.json().produto.beneficios, ['novo benefício']);

  const desativacao = await app.inject({
    method: 'PATCH',
    url: `/api/v1/produtos/${produtoId}/ativo`,
    headers: autorizacao(),
    payload: { ativo: false },
  });
  assert.equal(desativacao.statusCode, 200);
  assert.equal(desativacao.json().produto.ativo, false);

  await app.inject({
    method: 'PATCH',
    url: `/api/v1/produtos/${produtoId}/ativo`,
    headers: autorizacao(),
    payload: { ativo: true },
  });
});

test('foto pode ser vinculada por URL local', async () => {
  const resposta = await app.inject({
    method: 'POST',
    url: `/api/v1/produtos/${produtoId}/midias`,
    headers: autorizacao(),
    payload: { url: '/media/produtos/exemplo.webp', textoAlt: 'foto de teste', ordem: 1 },
  });
  assert.equal(resposta.statusCode, 201);
  assert.equal(resposta.json().midia.url, '/media/produtos/exemplo.webp');
});

test('oferta publicada gera versão imutável ao ser alterada', async () => {
  const oferta = await app.inject({
    method: 'POST',
    url: '/api/v1/ofertas',
    headers: autorizacao(),
    payload: { produtoId, valorTabela: 200, descontoPercentual: 10, linkContratacao: 'https://exemplo.com/oferta' },
  });
  assert.equal(oferta.statusCode, 201);
  const ofertaId = oferta.json().oferta.id as string;

  const publicacao = await app.inject({
    method: 'PATCH',
    url: `/api/v1/ofertas/${ofertaId}/estado`,
    headers: autorizacao(),
    payload: { estado: 'publicado' },
  });
  assert.equal(publicacao.statusCode, 200);
  assert.equal(publicacao.json().oferta.estado, 'publicado');

  const alteracao = await app.inject({
    method: 'PUT',
    url: `/api/v1/ofertas/${ofertaId}`,
    headers: autorizacao(),
    payload: { descontoPercentual: 20 },
  });
  assert.equal(alteracao.statusCode, 200);

  const versoes = await app.inject({
    method: 'GET',
    url: `/api/v1/ofertas/${ofertaId}/versoes`,
    headers: autorizacao(),
  });
  assert.equal(versoes.statusCode, 200);
  assert.equal(versoes.json().versoes.length, 2);
  const valores = versoes.json().versoes.map((versao: { valorFinal: string }) => versao.valorFinal);
  assert.deepEqual(valores.sort(), ['160.00', '180.00']);
});

test('oferta sem link de contratação não pode ser publicada', async () => {
  const oferta = await app.inject({
    method: 'POST',
    url: '/api/v1/ofertas',
    headers: autorizacao(),
    payload: { produtoId, valorTabela: 50 },
  });
  const ofertaId = oferta.json().oferta.id as string;

  const publicacao = await app.inject({
    method: 'PATCH',
    url: `/api/v1/ofertas/${ofertaId}/estado`,
    headers: autorizacao(),
    payload: { estado: 'publicado' },
  });
  assert.equal(publicacao.statusCode, 422);
});

test('seed não reativa oferta inativada pela operação', async () => {
  const ofertas = await app.inject({ method: 'GET', url: '/api/v1/ofertas', headers: autorizacao() });
  const ofertaId = ofertas.json().ofertas[0].id as string;

  await app.inject({
    method: 'PATCH',
    url: `/api/v1/ofertas/${ofertaId}/estado`,
    headers: autorizacao(),
    payload: { estado: 'inativo' },
  });
  const antes = await db.query<{ total: string }>('select count(*)::text as total from ofertas');

  await db.executarSeed();

  const depois = await db.query<{ total: string }>('select count(*)::text as total from ofertas');
  assert.equal(depois.rows[0]?.total, antes.rows[0]?.total);

  const estado = await db.query<{ estado: string }>('select estado from ofertas where id = $1', [ofertaId]);
  assert.equal(estado.rows[0]?.estado, 'inativo');
});

test('seed não restaura configuração alterada pela operação', async () => {
  await app.inject({
    method: 'PUT',
    url: '/api/v1/configuracoes/ia.temperatura',
    headers: autorizacao(),
    payload: { valor: 0.7 },
  });

  await db.executarSeed();

  const valor = await db.query<{ valor: number }>(
    `select (valor #>> '{}')::numeric as valor from configuracoes where chave = 'ia.temperatura'`,
  );
  assert.equal(Number(valor.rows[0]?.valor), 0.7);
});

test('parâmetro inválido é rejeitado pela API', async () => {
  const resposta = await app.inject({
    method: 'PUT',
    url: '/api/v1/configuracoes/ia.temperatura',
    headers: autorizacao(),
    payload: { valor: 5 },
  });
  assert.equal(resposta.statusCode, 422);
  assert.match(resposta.json().detail, /entre 0 e 2/);
});

test('taxa com vigência sobreposta é rejeitada', async () => {
  const plano = `Plano ${Date.now()}`;
  const base = {
    plano,
    bandeira: 'visa_mastercard',
    prazo: 'na_hora',
    modalidade: 'pix',
    parcelas: 1,
    periodo: 'promocional',
    percentual: 0.5,
    vigenciaInicio: '2026-01-01',
    vigenciaFim: '2026-06-30',
    fonte: 'teste',
  };

  const primeira = await app.inject({ method: 'POST', url: '/api/v1/taxas', headers: autorizacao(), payload: base });
  assert.equal(primeira.statusCode, 201);

  const sobreposta = await app.inject({
    method: 'POST',
    url: '/api/v1/taxas',
    headers: autorizacao(),
    payload: { ...base, percentual: 0.6, vigenciaInicio: '2026-06-01', vigenciaFim: '2026-08-01' },
  });
  assert.equal(sobreposta.statusCode, 409);
  assert.equal(sobreposta.json().title, 'Vigência sobreposta');

  const adjacente = await app.inject({
    method: 'POST',
    url: '/api/v1/taxas',
    headers: autorizacao(),
    payload: { ...base, percentual: 0.7, vigenciaInicio: '2026-08-01', vigenciaFim: null },
  });
  assert.equal(adjacente.statusCode, 201);
});

test('taxa fora da vigência não aparece como vigente', async () => {
  const plano = `Vigência ${Date.now()}`;
  const criada = await app.inject({
    method: 'POST',
    url: '/api/v1/taxas',
    headers: autorizacao(),
    payload: {
      plano,
      bandeira: 'visa_mastercard',
      prazo: 'um_dia_util',
      modalidade: 'debito',
      parcelas: 1,
      periodo: 'promocional',
      percentual: 0.9,
      vigenciaInicio: '2030-01-01',
      vigenciaFim: '2030-12-31',
      fonte: 'teste de vigência',
    },
  });
  assert.equal(criada.statusCode, 201);
  const taxaId = criada.json().taxa.id as string;

  const publicada = await app.inject({
    method: 'PATCH',
    url: `/api/v1/taxas/${taxaId}/estado`,
    headers: autorizacao(),
    payload: { estado: 'publicado' },
  });
  assert.equal(publicada.statusCode, 200);

  const fora = await app.inject({
    method: 'GET',
    url: '/api/v1/taxas/vigentes?data=2029-12-31',
    headers: autorizacao(),
  });
  assert.equal(fora.statusCode, 200);
  assert.ok(!fora.json().taxas.some((taxa: { id: string }) => taxa.id === taxaId));

  const dentro = await app.inject({
    method: 'GET',
    url: '/api/v1/taxas/vigentes?data=2030-06-01',
    headers: autorizacao(),
  });
  assert.ok(dentro.json().taxas.some((taxa: { id: string }) => taxa.id === taxaId));
});

test('regressão: taxa com DATE do PostgreSQL permanece editável e visível na prontidão', async () => {
  const { avaliarProntidaoComercial } = await import('../apps/api/src/prontidao/servico');
  const data = '2040-12-17';
  const anterior = await avaliarProntidaoComercial(data);
  const criada = await app.inject({
    method: 'POST', url: '/api/v1/taxas', headers: autorizacao(),
    payload: {
      plano: 'Ton regressão datas', bandeira: 'visa_mastercard', prazo: 'um_dia_util',
      modalidade: 'debito', parcelas: 1, periodo: 'promocional', percentual: 0.57,
      vigenciaInicio: data, vigenciaFim: '2040-12-31',
      promocaoInicio: data, promocaoFim: '2040-12-30',
      fonte: 'teste de regressão', estado: 'publicado',
    },
  });
  assert.equal(criada.statusCode, 201, criada.body);
  const taxa = criada.json().taxa;
  assert.equal(taxa.vigenciaInicio, data);
  assert.equal(taxa.vigenciaFim, '2040-12-31');
  assert.equal(taxa.promocaoInicio, data);
  assert.equal(taxa.promocaoFim, '2040-12-30');
  const editada = await app.inject({
    method: 'PUT', url: `/api/v1/taxas/${taxa.id}`, headers: autorizacao(),
    payload: { percentual: 0.57 },
  });
  assert.equal(editada.statusCode, 200, editada.body);
  assert.equal(editada.json().taxa.vigenciaInicio, data);
  const listagem = await app.inject({ method: 'GET', url: '/api/v1/taxas', headers: autorizacao() });
  assert.equal(listagem.json().taxas.find((t: { id: string }) => t.id === taxa.id).promocaoFim, '2040-12-30');
  for (const [dia, esperado] of [['2040-12-16', false], [data, true], ['2040-12-30', true], ['2040-12-31', false]] as const) {
    const res = await app.inject({ method: 'GET', url: `/api/v1/taxas/vigentes?data=${dia}`, headers: autorizacao() });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().taxas.some((t: { id: string }) => t.id === taxa.id), esperado);
  }
  const depois = await avaliarProntidaoComercial(data);
  const item = depois.itens.find((i) => i.id === 'taxas')!;
  assert.equal(item.nivel, 'completo');
  const contar = (resumo: string) => Number(resumo.match(/^\d+/)?.[0] ?? 0);
  assert.equal(contar(item.resumo), contar(anterior.itens.find((i) => i.id === 'taxas')!.resumo) + 1);
  const csv = await app.inject({ method: 'GET', url: '/api/v1/taxas/export.csv', headers: autorizacao() });
  assert.ok(csv.body.includes('2040-12-17;2040-12-31;2040-12-17;2040-12-30'));
  const invalida = await app.inject({ method: 'GET', url: '/api/v1/taxas/vigentes?data=2040-02-30', headers: autorizacao() });
  assert.equal(invalida.statusCode, 400);
});

test('importação de CSV grava válidas e aponta rejeitadas', async () => {
  const plano = `Import ${Date.now()}`;
  const csv = [
    'plano;bandeira;prazo;modalidade;parcelas;periodo;percentual;vigencia_inicio;vigencia_fim;promocao_inicio;promocao_fim;fonte;estado',
    `${plano};visa_mastercard;um_dia_util;debito;1;promocional;0.57;2026-03-01;;;;planilha;rascunho`,
    `${plano};visa_mastercard;um_dia_util;debito;1;promocional;;2026-04-01;;;;planilha;rascunho`,
  ].join('\n');

  const resposta = await app.inject({
    method: 'POST',
    url: '/api/v1/taxas/import',
    headers: autorizacao(),
    payload: { csv },
  });
  assert.equal(resposta.statusCode, 207);
  assert.equal(resposta.json().importadas, 1);
  assert.equal(resposta.json().rejeitadas.length, 1);
  assert.match(resposta.json().rejeitadas[0].motivo, /Informe o percentual/i);
});

test('faixas de faturamento ficam disponíveis para a taxa', async () => {
  const resposta = await app.inject({
    method: 'GET',
    url: '/api/v1/faixas',
    headers: autorizacao(),
  });
  assert.equal(resposta.statusCode, 200);
  assert.ok(resposta.json().faixas.length >= 3);
  assert.ok(resposta.json().faixas.every((faixa: { rotulo: string }) => faixa.rotulo.length > 0));
});

test('atendente não edita produto nem parâmetro', async () => {
  const email = `atendente-${Date.now()}@teste.local`;
  const senha = 'senha-teste-123';
  const criado = await app.inject({
    method: 'POST',
    url: '/api/v1/usuarios',
    headers: autorizacao(),
    payload: { nome: 'Atendente de teste', email, senha, papel: 'atendente' },
  });
  assert.equal(criado.statusCode, 201);

  const sessao = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, senha },
  });
  const tokenAtendente = sessao.json().token as string;

  const produto = await app.inject({
    method: 'POST',
    url: '/api/v1/produtos',
    headers: { authorization: `Bearer ${tokenAtendente}` },
    payload: { codigo: `bloqueado_${Date.now()}`, marca: 'ton', nome: 'Bloqueado', prioridade: 9 },
  });
  assert.equal(produto.statusCode, 403);

  const parametro = await app.inject({
    method: 'PUT',
    url: '/api/v1/configuracoes/ia.temperatura',
    headers: { authorization: `Bearer ${tokenAtendente}` },
    payload: { valor: 0.5 },
  });
  assert.equal(parametro.statusCode, 403);
});

test('histórico comercial registra alterações', async () => {
  const resposta = await app.inject({
    method: 'GET',
    url: '/api/v1/historico-comercial?limite=20',
    headers: autorizacao(),
  });
  assert.equal(resposta.statusCode, 200);
  assert.ok(resposta.json().registros.length > 0);
  assert.ok(resposta.json().registros.some((registro: { acao: string }) => registro.acao.startsWith('produto.')));
});
