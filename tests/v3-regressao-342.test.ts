import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

const linkComplexo = 'https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');
let token: string;
let conjuntoV3: string;
let t3Smart: string;

function auth() { return { authorization: `Bearer ${token}` }; }

async function criarSessao() {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/laboratorio/sessoes', headers: auth(),
    payload: { nome: `regressao 3.4.2 ${Date.now()}`, modo: 'simulado', conjuntoVersaoId: conjuntoV3 },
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

async function ultimaMaria(sessaoId: string) {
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
  t3Smart = (await db.produtosRepo.listar(false)).find((item) => item.codigo === 't3_smart')!.id;

  await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_convencional', produtoId: t3Smart, valorTabela: 194.88,
    descontoPercentual: 25, parcelasMax: 12, jurosPercentual: 0, freteGratis: false,
    prazoMinDias: null, prazoMaxDias: null,
    linkContratacao: linkComplexo, linkCartao: linkComplexo,
    pixChaveMascarada: null, pixBeneficiario: 'Operação de teste',
    territorio: ['crato'], aplicativos: {}, canais: {}, simulacao: true,
    vigenciaInicio: '2020-01-01', vigenciaFim: null, publicada: true, criadoPor: null,
  });
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

test('3.4.2: link Ton complexo é aceito e a confirmação "quero sim" avança para a condição', async () => {
  const sessao = await criarSessao();
  await conversar(sessao, 'Oi, quero uma máquina.');
  await conversar(sessao, 'Tenho uma padaria no Crato.');
  const qualificacao = await conversar(sessao, 'Vendo uns 5 mil por mês no cartão.');
  const pergunta = (qualificacao.mensagens as Array<{ papel: string; conteudo: string }>)
    .filter((item) => item.papel === 'maria_clara').at(-1)!.conteudo;
  assert.match(pergunta, /quer que eu te passe o valor/i);

  const resposta = await conversar(sessao, 'Quero sim, pode mandar o link para eu comprar.');
  const ultima = await ultimaMaria(sessao);
  const diagnostico = ultima.diagnostico;
  const ferramentas = diagnostico.ferramentas as Array<{ nome: string; argumentos: any; resultado: any; erro: string | null }>;

  assert.equal(resposta.respostaSegura, false);
  assert.deepEqual(resposta.bloqueios ?? [], []);
  assert.deepEqual(resposta.respostasRejeitadas ?? [], []);
  assert.doesNotMatch(ultima.conteudo, /contato_nao_autorizado|\[cartão removido\]/i);
  assert.match(ultima.conteudo, /194,88/);
  assert.match(ultima.conteudo, /25%/);
  assert.match(ultima.conteudo, /146,16/);
  assert.match(ultima.conteudo, /12x/);
  assert.ok(ultima.conteudo.includes(linkComplexo), 'o link deve aparecer inteiro, com todos os parâmetros');

  const preco = ferramentas.find((item) => item.nome === 'consultar_preco_publico');
  assert.ok(preco, 'consultar_preco_publico deveria ter sido chamada');
  assert.equal(preco!.erro, null);
  assert.equal(Number(preco!.resultado.valorTabela), 194.88);
  assert.equal(Number(preco!.resultado.descontoPercentual), 25);
  assert.equal(Number(preco!.resultado.valorFinal), 146.16);
  assert.equal(Number(preco!.resultado.parcelasMax), 12);
  const link = ferramentas.find((item) => item.nome === 'obter_link_ton');
  assert.ok(link, 'obter_link_ton deveria ter sido chamada');
  assert.equal(link!.erro, null);
  assert.equal(link!.resultado.url, linkComplexo);
});
