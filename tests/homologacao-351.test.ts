import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';

// A chave é fictícia e só libera o caminho de criação da execução. O provedor
// aponta para uma porta local sem serviço, então qualquer chamada falha rápido
// e o teste nunca atinge a OpenAI real.
process.env.OPENAI_API_KEY = 'chave-de-teste-3-5-1-abcdefghijklmnopqrstuvwxyz-1234567890';
process.env.OPENAI_BASE_URL = 'http://127.0.0.1:9/v1';

const { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } = await import('./helpers');
const { montarPayloadHomologacao, validarFormularioHomologacao } = await import('../apps/web/src/pages/homologacao-payload');

let app: FastifyInstance;
let token = '';
let db: typeof import('@maria-clara/db');

interface Opcoes {
  prompts: Array<{ id: string; nome: string; versoes: Array<{ id: string; versao: number; ativa: boolean }> }>;
  conjuntos: Array<{ id: string; codigo: string; versaoId: string | null; versao: number | null; publicado: boolean | null; blocos: number }>;
}

function formulario(extra: Record<string, unknown> = {}) {
  return {
    nome: 'homologação 3.5.1', modalidade: 'personalizado', categorias: [], cenarios: ['ton-qual-01'],
    modeloMariaClara: 'gpt-4.1-mini', modeloCliente: 'gpt-4.1-mini', modeloAuditor: 'gpt-4.1-mini',
    limiteTurnos: 1, repeticoes: 1, orcamentoMaximo: 0.5, maxChamadas: 4,
    conjuntoVersaoId: '', promptVersaoId: '',
    ...extra,
  };
}

async function esperarFinalizar(id: string): Promise<Record<string, unknown>> {
  for (let tentativa = 0; tentativa < 40; tentativa += 1) {
    const resposta = await app.inject({
      method: 'GET', url: `/api/v1/homologacao/execucoes/${id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    if (resposta.statusCode === 200) {
      const execucao = resposta.json().execucao as Record<string, unknown>;
      if (['concluida', 'cancelada'].includes(String(execucao.status))) return execucao;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('execução de teste não finalizou');
}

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

test('payload da interface não envia a chave categoria e preserva a validação tipada', () => {
  const payload = montarPayloadHomologacao(formulario());
  assert.equal('categoria' in payload, false);
  assert.deepEqual(payload.categorias, []);
  assert.deepEqual(payload.cenarios, ['ton-qual-01']);
  assert.equal(validarFormularioHomologacao(formulario({ cenarios: [] })), 'selecione ao menos um cenário para a modalidade personalizada');
  assert.equal(validarFormularioHomologacao(formulario({ maxChamadas: 2 })), 'o limite deve ser de pelo menos 3 chamadas por cenário');
  assert.equal(validarFormularioHomologacao(formulario({ orcamentoMaximo: 0 })), 'informe um orçamento em US$ maior que zero');
});

test('API continua rejeitando a chave categoria no schema estrito', async () => {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/homologacao/execucoes',
    headers: { authorization: `Bearer ${token}` },
    payload: { ...formulario(), conjuntoVersaoId: null, promptVersaoId: null, categoria: 'qualificacao_ton' },
  });
  assert.equal(resposta.statusCode, 422);
  assert.match(String(resposta.json().detail), /categoria/);
});

test('opções listam prompts com versões e conjuntos V3 publicados ou em rascunho', async () => {
  const resposta = await app.inject({
    method: 'GET', url: '/api/v1/homologacao/opcoes',
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(resposta.statusCode, 200);
  const opcoes = resposta.json() as Opcoes;
  assert.ok(opcoes.prompts.length > 0);
  assert.ok(opcoes.prompts.every((prompt) => prompt.versoes.length > 0));
  assert.ok(opcoes.prompts.some((prompt) => prompt.versoes.some((versao) => versao.ativa)));
  const v3 = opcoes.conjuntos.find((conjunto) => conjunto.codigo === 'v3_comercial');
  assert.ok(v3?.versaoId, 'o conjunto V3 deve aparecer com uma versão selecionável');
  assert.equal(v3?.publicado, false);
  assert.ok((v3?.blocos ?? 0) > 0);
});

test('estimativa usa US$, respeita o limite por cenário e explica a limitação', async () => {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/homologacao/estimativa',
    headers: { authorization: `Bearer ${token}` },
    payload: { modalidade: 'rapido', categorias: [], cenarios: [], repeticoes: 1, maxChamadas: 40 },
  });
  assert.equal(resposta.statusCode, 200);
  const estimativa = resposta.json().estimativa as Record<string, unknown>;
  assert.equal(estimativa.cenarios, 10);
  assert.equal(estimativa.chamadasPorCenario, 40);
  assert.equal(estimativa.chamadasTotais, 400);
  assert.equal(estimativa.moeda, 'USD');
  assert.ok(Number(estimativa.custoEstimado) > 0);
  assert.match(String(estimativa.limitacao), /não inclui/);

  const personalizada = await app.inject({
    method: 'POST', url: '/api/v1/homologacao/estimativa',
    headers: { authorization: `Bearer ${token}` },
    payload: { modalidade: 'personalizado', categorias: [], cenarios: ['ton-qual-01'], repeticoes: 1, maxChamadas: 4 },
  });
  assert.equal(personalizada.statusCode, 200);
  const uma = personalizada.json().estimativa as Record<string, unknown>;
  assert.equal(uma.cenarios, 1);
  assert.equal(uma.chamadasTotais, 4);
});

test('estimativa recusa menos de 3 chamadas por cenário', async () => {
  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/homologacao/estimativa',
    headers: { authorization: `Bearer ${token}` },
    payload: { modalidade: 'rapido', categorias: [], cenarios: [], repeticoes: 1, maxChamadas: 2 },
  });
  assert.equal(resposta.statusCode, 422);
});

test('execução registra a versão exata do conjunto e do prompt sem publicar rascunho', async () => {
  const opcoesResposta = await app.inject({
    method: 'GET', url: '/api/v1/homologacao/opcoes',
    headers: { authorization: `Bearer ${token}` },
  });
  const opcoes = opcoesResposta.json() as Opcoes;
  const v3 = opcoes.conjuntos.find((conjunto) => conjunto.codigo === 'v3_comercial');
  const prompt = opcoes.prompts.find((item) => item.versoes.some((versao) => versao.ativa));
  const versaoPrompt = prompt?.versoes.find((versao) => versao.ativa);
  assert.ok(v3?.versaoId);
  assert.ok(versaoPrompt?.id);

  const resposta = await app.inject({
    method: 'POST', url: '/api/v1/homologacao/execucoes',
    headers: { authorization: `Bearer ${token}` },
    payload: formulario({ conjuntoVersaoId: v3!.versaoId, promptVersaoId: versaoPrompt!.id }),
  });
  assert.equal(resposta.statusCode, 202);
  const execucao = resposta.json().execucao as Record<string, unknown>;
  const configuracao = execucao.configuracao as Record<string, unknown>;
  assert.equal(configuracao.versaoPrompt, `v3_comercial v${v3!.versao}`);
  assert.equal(configuracao.conjuntoCodigo, 'v3_comercial');
  assert.equal(configuracao.conjuntoVersao, v3!.versao);
  assert.equal(configuracao.conjuntoPublicado, false);
  assert.equal(configuracao.promptNome, prompt!.nome);
  assert.equal(configuracao.promptVersaoNumero, versaoPrompt!.versao);
  assert.equal(configuracao.promptAtivo, true);
  assert.equal(configuracao.versaoSistema, '3.6.0-fix.5');
  assert.equal(configuracao.maxChamadas, 4);
  assert.equal(configuracao.orcamentoMaximo, 0.5);
  assert.equal(execucao.total_cenarios, 1);

  await app.inject({
    method: 'POST', url: `/api/v1/homologacao/execucoes/${String(execucao.id)}/cancelar`,
    headers: { authorization: `Bearer ${token}` },
  });
  const final = await esperarFinalizar(String(execucao.id));
  assert.ok(['cancelada', 'concluida'].includes(String(final.status)));
  const { execucoesEmProcessamento } = await import('../apps/api/src/homologacao/servico');
  for (let tentativa = 0; tentativa < 50 && execucoesEmProcessamento() > 0; tentativa += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(execucoesEmProcessamento(), 0);
});

test('processarTurno respeita o teto total de chamadas por turno', async () => {
  const { processarTurno } = await import('../apps/api/src/ia/servico');
  const sessao = await db.inteligenciaRepo.criarSessao({
    nome: 'teto de chamadas 3.5.1', promptVersaoId: null, criadoPor: null, modo: 'openai',
    modelo: 'gpt-4.1-mini', promptRascunho: null,
  });
  let chamadas = 0;
  const provedor = {
    nome: 'openai' as const,
    disponivel: true,
    responder: async (chamada: { modelo: string }) => {
      chamadas += 1;
      return {
        texto: '', ferramentas: [{
          nome: 'consultar_produtos', chamadaId: `c${chamadas}`, argumentos: {},
        }],
        tokensEntrada: 10, tokensSaida: 5, modelo: chamada.modelo, simulado: false,
      };
    },
    extrairFatos: async () => ({
      fatos: {}, tokensEntrada: 10, tokensSaida: 5, modelo: 'gpt-4.1-mini', simulado: false,
    }),
  };
  const resultado = await processarTurno(sessao.id, 'quero uma maquininha', null, {
    provedor, limiteChamadasTotais: 3,
  });
  const modelo = resultado.uso.chamadasModelo ?? 0;
  assert.equal(resultado.uso.chamadasFerramenta, 1);
  assert.ok(modelo + resultado.uso.chamadasFerramenta <= 3,
    `turno usou ${modelo} chamadas de modelo e ${resultado.uso.chamadasFerramenta} ferramentas`);
});
