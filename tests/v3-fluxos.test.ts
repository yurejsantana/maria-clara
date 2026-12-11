import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');
let token: string;
let conjuntoV3: string;
let t3Smart: string;

function auth() { return { authorization: `Bearer ${token}` }; }

async function criarSessaoV3() {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/laboratorio/sessoes', headers: auth(),
    payload: { nome: `v3 ${Date.now()}`, modo: 'simulado', conjuntoVersaoId: conjuntoV3 },
  });
  assert.equal(resposta.statusCode, 201, resposta.body);
  return resposta.json().sessao.id as string;
}

async function conversar(sessaoId: string, mensagem: string) {
  const resposta = await app.inject({
    method: 'POST', url: `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
    headers: auth(), payload: { mensagem },
  });
  assert.equal(resposta.statusCode, 200, resposta.body);
  return resposta.json();
}

async function ultimoDiagnostico(sessaoId: string) {
  const resposta = await app.inject({
    method: 'GET', url: `/api/v1/laboratorio/sessoes/${sessaoId}`, headers: auth(),
  });
  const mensagens = resposta.json().mensagens as Array<{ papel: string; diagnostico: Record<string, any> }>;
  return mensagens.filter((item) => item.papel === 'maria_clara').at(-1)?.diagnostico;
}

before(async () => {
  await prepararBanco({ reset: true });
  db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();
  const login = await app.inject({
    method: 'POST', url: '/api/v1/auth/login', payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
  });
  token = login.json().token;
  const conjuntos = await db.inteligenciaRepo.listarConjuntos();
  conjuntoV3 = conjuntos.find((item) => item.codigo === 'v3_comercial')!.versao_id!;
  const produtos = await db.produtosRepo.listar(false);
  t3Smart = produtos.find((item) => item.codigo === 't3_smart')!.id;
  const t3 = produtos.find((item) => item.codigo === 't3')!.id;

  await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_convencional', produtoId: t3Smart, valorTabela: 190.40,
    descontoPercentual: 25, parcelasMax: 12, jurosPercentual: 0, freteGratis: false,
    prazoMinDias: null, prazoMaxDias: null,
    linkContratacao: 'https://ton.com.br/checkout/t3-smart-teste',
    linkCartao: 'https://ton.com.br/checkout/t3-smart-teste',
    pixChaveMascarada: null, pixBeneficiario: 'Operação de teste',
    territorio: ['crato'], aplicativos: { android: 'https://play.google.com/store/apps/details?id=ton.teste' },
    canais: {}, simulacao: true, vigenciaInicio: '2020-01-01', vigenciaFim: null,
    publicada: true, criadoPor: null,
  });
  await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_convencional', produtoId: t3, valorTabela: 120,
    descontoPercentual: 25, parcelasMax: 12, jurosPercentual: 0, freteGratis: false,
    prazoMinDias: null, prazoMaxDias: null, linkContratacao: null, linkCartao: null,
    pixChaveMascarada: null, pixBeneficiario: null, territorio: ['crato'],
    aplicativos: {}, canais: {}, simulacao: true, vigenciaInicio: '2020-01-01',
    vigenciaFim: null, publicada: true, criadoPor: null,
  });
  await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_pronta_entrega', produtoId: t3Smart, valorTabela: 190.40,
    descontoPercentual: 0, parcelasMax: 12, jurosPercentual: 0, freteGratis: true,
    prazoMinDias: 1, prazoMaxDias: 5,
    linkContratacao: 'https://ton.com.br/checkout/pronta-entrega-teste',
    linkCartao: 'https://ton.com.br/checkout/pronta-entrega-teste',
    pixChaveMascarada: '***1234', pixBeneficiario: 'Operação de teste',
    territorio: ['crato', 'barbalha', 'jardim', 'porteiras', 'missao velha'],
    aplicativos: {}, canais: {}, simulacao: true, vigenciaInicio: '2020-01-01',
    vigenciaFim: null, publicada: true, criadoPor: null,
  });
  await db.v3Repo.definirEstoque(t3Smart, 2);
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

test('Ton convencional com link vigente apresenta tabela e desconto da T3 Smart', async () => {
  const sessao = await criarSessaoV3();
  await conversar(sessao, 'quero uma maquininha, vendo 8 mil no cartão, moro em Crato e quero a T3 Smart');
  const diagnostico = await ultimoDiagnostico(sessao);
  assert.equal(diagnostico.prompt.conjunto, 'v3');
  assert.equal(diagnostico.avaliacao.contextoV3.fluxo, 'ton_convencional');
  assert.equal(diagnostico.avaliacao.permissoesV3.precoPublico, true);
  const preco = (diagnostico.ferramentas as Array<{ nome: string; resultado: any }>)
    .find((item) => item.nome === 'consultar_preco_publico');
  assert.ok(preco, 'preço público deveria ter sido consultado');
  assert.equal(preco!.resultado.valorTabela, 190.4);
  assert.equal(preco!.resultado.valorFinal, 142.8);
  assert.ok(!diagnostico.prompt.blocos.includes('stone'));
});

test('fluxo Stone não recebe preço, taxa ou checkout Ton', async () => {
  const sessao = await criarSessaoV3();
  await conversar(sessao, 'meu faturamento é 20 mil, moro em Crato e quero a maquininha stone');
  const diagnostico = await ultimoDiagnostico(sessao);
  assert.equal(diagnostico.avaliacao.contextoV3.fluxo, 'stone_pre_venda');
  assert.equal(diagnostico.avaliacao.permissoesV3.precoPublico, false);
  assert.equal(diagnostico.avaliacao.permissoesV3.oferta, false);
  assert.equal(diagnostico.avaliacao.permissoesV3.link, false);
  assert.equal(diagnostico.avaliacao.permissoesV3.encaminhamento, true);
  const nomes = (diagnostico.ferramentas as Array<{ nome: string }>).map((item) => item.nome);
  assert.ok(!nomes.includes('consultar_preco_publico'));
  assert.ok(!nomes.includes('obter_link_ton'));
});

test('Ton pronta entrega exige mesmo CPF, estoque e preço integral', async () => {
  const sessao = await criarSessaoV3();
  await conversar(sessao, 'já tenho Ton, quero comprar outra máquina, mesmo CPF, vendo 8 mil no cartão e moro em Crato');
  const diagnostico = await ultimoDiagnostico(sessao);
  assert.equal(diagnostico.avaliacao.contextoV3.fluxo, 'ton_pronta_entrega');
  assert.equal(diagnostico.avaliacao.permissoesV3.precoPublico, false);
  assert.equal(diagnostico.avaliacao.permissoesV3.oferta, true);
  assert.equal(diagnostico.avaliacao.permissoesV3.link, true);
  assert.equal(diagnostico.avaliacao.permissoesV3.execucao, true);
});

test('estoque zero bloqueia a oferta de pronta entrega', async () => {
  await db.v3Repo.definirEstoque(t3Smart, 0);
  const sessao = await criarSessaoV3();
  await conversar(sessao, 'já tenho Ton, quero comprar outra máquina, mesmo CPF, vendo 8 mil no cartão e moro em Crato');
  const diagnostico = await ultimoDiagnostico(sessao);
  assert.equal(diagnostico.avaliacao.permissoesV3.oferta, false);
  await db.v3Repo.definirEstoque(t3Smart, 2);
});
