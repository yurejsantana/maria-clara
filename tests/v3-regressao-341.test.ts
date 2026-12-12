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

async function criarSessao() {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/laboratorio/sessoes', headers: auth(),
    payload: { nome: `regressao 3.4.1 ${Date.now()}`, modo: 'simulado', conjuntoVersaoId: conjuntoV3 },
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
  const mensagens = resposta.json().mensagens as Array<{ papel: string; conteudo: string; diagnostico: Record<string, any> }>;
  return mensagens.filter((item) => item.papel === 'maria_clara').at(-1)!;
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

  await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_convencional', produtoId: t3Smart, valorTabela: 191.88,
    descontoPercentual: 25, parcelasMax: 12, jurosPercentual: 0, freteGratis: false,
    prazoMinDias: null, prazoMaxDias: null,
    linkContratacao: 'https://ton.com.br/checkout/t3-smart-341',
    linkCartao: 'https://ton.com.br/checkout/t3-smart-341',
    pixChaveMascarada: null, pixBeneficiario: 'Operação de teste',
    territorio: ['crato'], aplicativos: {}, canais: {}, simulacao: true,
    vigenciaInicio: '2020-01-01', vigenciaFim: null, publicada: true, criadoPor: null,
  });
  await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_pronta_entrega', produtoId: t3Smart, valorTabela: 191.88,
    descontoPercentual: 0, parcelasMax: 12, jurosPercentual: 0, freteGratis: true,
    prazoMinDias: 1, prazoMaxDias: 5,
    linkContratacao: 'https://ton.com.br/checkout/pronta-entrega-341',
    linkCartao: 'https://ton.com.br/checkout/pronta-entrega-341',
    pixChaveMascarada: '***1234', pixBeneficiario: 'Operação de teste',
    territorio: ['crato'], aplicativos: {}, canais: {}, simulacao: true,
    vigenciaInicio: '2020-01-01', vigenciaFim: null, publicada: true, criadoPor: null,
  });
  await db.v3Repo.definirEstoque(t3Smart, 2);
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

test('3.4.1: perfil Ton recebe T3 Smart, desconto e link sem repetir o modelo', async () => {
  const sessao = await criarSessao();
  await conversar(sessao, 'Oi, quero uma máquina.');
  await conversar(sessao, 'Tenho uma padaria no Crato.');
  const qualificacao = await conversar(sessao, 'Vendo uns 5 mil por mês no cartão.');
  const respostaVolume = (qualificacao.mensagens as Array<{ papel: string; conteudo: string }>)
    .filter((item) => item.papel === 'maria_clara').at(-1)!.conteudo;
  assert.doesNotMatch(respostaVolume, /senha|número de cartão/i);
  assert.match(respostaVolume, /já vende no cartão/i);
  assert.match(respostaVolume, /t3 smart/i);
  const resposta = await conversar(sessao, 'Quanto custa? Pode mandar o link para eu comprar?');
  const ultima = await ultimoDiagnostico(sessao);
  const diagnostico = ultima.diagnostico;

  assert.equal(diagnostico.avaliacao.contextoV3.fluxo, 'ton_convencional');
  assert.equal(diagnostico.avaliacao.classificacao.perfil, 'ton');
  assert.equal(diagnostico.avaliacao.permissoesV3.oferta, true);
  assert.equal(diagnostico.avaliacao.permissoesV3.link, true);
  assert.equal(diagnostico.avaliacao.produtoSugerido?.codigo, 't3_smart');
  assert.equal(diagnostico.prompt.conjunto, 'v3');
  assert.equal(diagnostico.contextoV3.fluxo, 'ton_convencional');
  assert.deepEqual(diagnostico.avaliacao.camposFaltantes, []);
  assert.ok(diagnostico.restricoes.some((item: string) => item.includes('não peça CPF')));
  assert.ok(diagnostico.restricoes.some((item: string) => item.includes('não peça autorização ao cliente')));

  const ferramentas = diagnostico.ferramentas as Array<{ nome: string; argumentos: any; resultado: any; erro: string | null }>;
  const preco = ferramentas.find((item) => item.nome === 'consultar_preco_publico');
  assert.ok(preco, 'consultar_preco_publico deveria ter sido chamada');
  assert.equal(preco!.erro, null);
  assert.match(String(preco!.argumentos.produto), /t3 smart/i);
  assert.equal(Number(preco!.resultado.valorTabela), 191.88);
  assert.equal(Number(preco!.resultado.descontoPercentual), 25);
  assert.equal(Number(preco!.resultado.valorFinal), 143.91);
  assert.equal(Number(preco!.resultado.parcelasMax), 12);
  assert.match(String(preco!.resultado.fonte), /^(catalogo|condicao_v3):/);
  const ofertas = ferramentas.find((item) => item.nome === 'consultar_ofertas_e_taxas');
  assert.ok(ofertas, 'consultar_ofertas_e_taxas deveria ter sido chamada');
  assert.ok(['catalogo_canonico', 'condicoes_fluxo_v3'].includes(String(ofertas!.resultado.fonte)));
  assert.ok(ofertas!.resultado.ofertas.every((item: any) => item.id === item.condicaoId));

  const link = ferramentas.find((item) => item.nome === 'obter_link_ton');
  assert.ok(link, 'obter_link_ton deveria ter sido chamada');
  assert.equal(link!.erro, null);
  assert.equal(link!.resultado.url, 'https://ton.com.br/checkout/t3-smart-341');
  assert.match(String(link!.resultado.fonte), /^(catalogo|condicao_v3):/);

  assert.match(ultima.conteudo, /191,88/);
  assert.match(ultima.conteudo, /25%/);
  assert.match(ultima.conteudo, /143,91/);
  assert.match(ultima.conteudo, /12x/);
  assert.match(ultima.conteudo, /t3-smart-341/);
  assert.match(ultima.conteudo, /pix ou cartão/i);
  assert.equal(resposta.ferramentas.length > 0, true);
});

test('3.4.1: modelo explícito usa a mesma condição V3 sem misturar oferta legada', async () => {
  const sessao = await criarSessao();
  await conversar(sessao, 'Oi, quero uma máquina T3 Smart.');
  await conversar(sessao, 'Tenho uma padaria no Crato.');
  await conversar(sessao, 'Vendo uns 5 mil por mês no cartão.');
  const resposta = await conversar(sessao, 'Quanto custa?');
  const ultima = await ultimoDiagnostico(sessao);
  const ferramentas = ultima.diagnostico.ferramentas as Array<{ nome: string; argumentos: any; resultado: any }>;
  const preco = ferramentas.find((item) => item.nome === 'consultar_preco_publico');

  assert.ok(preco, 'consultar_preco_publico deveria ter sido chamada');
  assert.match(String(preco!.argumentos.produto), /t3 smart/i);
  assert.equal(Number(preco!.resultado.valorTabela), 191.88);
  assert.equal(Number(preco!.resultado.valorFinal), 143.91);
  assert.match(ultima.conteudo, /143,91/);
  assert.equal(resposta.ferramentas.length > 0, true);
});
