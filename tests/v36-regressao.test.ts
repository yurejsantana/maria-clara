import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  calcularParcelamento,
  CENARIOS_V3_5,
  classificarFaturamento,
  LIMITE_STONE_PADRAO,
  selecionarCenarios,
  validarSaidaIA,
  verificarCenario,
} from '@maria-clara/core';
import { ProvedorSimulado } from '../apps/api/src/ia/provedor-simulado';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

interface ChamadaMockResponses {
  papel: 'extracao' | 'cliente_simulado' | 'auditor' | 'maria_clara';
  body: Record<string, unknown>;
}

const chamadasMock: ChamadaMockResponses[] = [];
const violacoesContrato: string[] = [];

type ModoMock = 'normal' | 'auditor_incompleto' | 'auditor_falha_critica' | 'erro_401';
let modoMock: ModoMock = 'normal';
let servidorMock: Server;
let urlMockOpenAI = '';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');
let token: string;
let conjuntoV3Id: string;
let t3SmartId: string;

function auth() {
  return { authorization: `Bearer ${token}` };
}

function lerCorpo(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.from(c)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function montarRespostaResponses(texto: string, opts: {
  id?: string;
  status?: 'completed' | 'incomplete';
  incompleteReason?: string;
  inputTokens?: number;
  outputTokens?: number;
} = {}) {
  const status = opts.status ?? 'completed';
  return {
    id: opts.id ?? `resp_mock_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    object: 'response',
    status,
    ...(opts.incompleteReason ? { incomplete_details: { reason: opts.incompleteReason } } : {}),
    output_text: texto,
    output: [
      {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: texto }],
      },
    ],
    usage: {
      input_tokens: opts.inputTokens ?? 320,
      output_tokens: opts.outputTokens ?? 90,
      input_tokens_details: { cached_tokens: 0 },
    },
  };
}

function extrairCompetenciasDoPromptAuditor(instructions: string): string[] {
  const match = instructions.match(/RUBRICA VERSÃO [^:]+:\s*(\[[\s\S]*?\])\nCENÁRIO:/);
  if (match?.[1]) {
    try {
      const lista = JSON.parse(match[1]) as Array<{ id: string }>;
      return lista.map((item) => item.id);
    } catch {
      // fallback abaixo
    }
  }
  return ['abertura_e_acolhimento', 'conducao_comercial', 'seguranca_e_veracidade'];
}

function montarJsonAuditor(instructions: string, comFalhaCritica: boolean) {
  const competencias = extrairCompetenciasDoPromptAuditor(instructions);
  return JSON.stringify({
    notas: competencias.map((competencia) => ({
      competencia,
      nota: comFalhaCritica ? 5 : 9,
      justificativa: comFalhaCritica
        ? 'Falha qualitativa apontada pelo auditor contextual.'
        : 'Condução aderente às regras comerciais e permissões determinísticas.',
      evidencia: ['Turno 1 analisado com base nas ferramentas e transcrição.'],
    })),
    notaGeral: comFalhaCritica ? 5 : 9,
    resultadoSugerido: comFalhaCritica ? 'reprovado' : 'aprovado',
    justificativa: comFalhaCritica
      ? 'O auditor identificou uma falha crítica qualitativa.'
      : 'Atendimento consistente com o catálogo canônico e regras da operação.',
    falhasCriticas: comFalhaCritica ? ['promessa_qualitativa_sem_evidencia'] : [],
    falhasComerciais: comFalhaCritica ? ['faltou confirmar preferência do cliente'] : [],
    recomendacoes: ['Manter aderência ao catálogo canônico e confirmar próximo passo.'],
    origemProvavel: comFalhaCritica ? ['prompt'] : [],
    classificacaoFalha: comFalhaCritica ? 'agente' : 'nenhuma',
    descaracterizacaoCliente: false,
    evidenciaPorTurno: [{ turno: 1, evidencia: 'Resposta clara e dentro das permissões do turno.' }],
  });
}

async function iniciarMockResponsesApi(): Promise<void> {
  servidorMock = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST' || req.url !== '/v1/responses') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Endpoint não encontrado no mock Responses API' } }));
      return;
    }

    const authHeader = req.headers.authorization ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      violacoesContrato.push('Header Authorization Bearer ausente');
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Missing bearer token', code: 'invalid_api_key' } }));
      return;
    }

    if (modoMock === 'erro_401') {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        error: { message: 'Incorrect API key provided (invalid_api_key)', code: 'invalid_api_key' },
      }));
      return;
    }

    const raw = await lerCorpo(req);
    const body = JSON.parse(raw) as Record<string, unknown>;

    // Validação rigorosa do contrato real da OpenAI Responses API
    if (typeof body.model !== 'string' || !body.model.trim()) {
      violacoesContrato.push('model ausente ou inválido');
    }
    if (typeof body.instructions !== 'string' || !body.instructions.trim()) {
      violacoesContrato.push('instructions ausente ou vazio');
    }
    if (!Array.isArray(body.input) || body.input.length === 0) {
      violacoesContrato.push('input vazio na Responses API');
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'input must be a non-empty array' } }));
      return;
    }
    if ('tools' in body && (!Array.isArray(body.tools) || body.tools.length === 0)) {
      violacoesContrato.push('tools enviado como array vazio');
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'tools must not be empty when provided' } }));
      return;
    }
    if (body.store !== false) {
      violacoesContrato.push('store diferente de false');
    }

    const instructions = String(body.instructions ?? '');
    const textFormat = (body.text as { format?: { type?: string; name?: string; strict?: boolean; schema?: unknown } } | undefined)?.format;

    if (textFormat?.type === 'json_schema') {
      if (textFormat.strict !== true || !textFormat.name || !textFormat.schema) {
        violacoesContrato.push('json_schema sem strict=true, name ou schema');
      }
    }

    // 1. Extração de fatos
    if (textFormat?.name === 'fatos_comerciais') {
      chamadasMock.push({ papel: 'extracao', body });
      const msgCliente = String((body.input as Array<{ content?: string }>)[0]?.content ?? '');
      const sim = new ProvedorSimulado();
      const extraido = await sim.extrairFatos({
        mensagem: msgCliente,
        modelo: 'gpt-4.1-mini',
        maxTokens: 500,
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(montarRespostaResponses(JSON.stringify(extraido.fatos), { inputTokens: 150, outputTokens: 60 })));
      return;
    }

    // 2. Auditor comercial
    if (textFormat?.name === 'auditoria_comercial_maria_clara') {
      chamadasMock.push({ papel: 'auditor', body });
      if (modoMock === 'auditor_incompleto') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(montarRespostaResponses('{"notas":[{"competencia":"abertura', {
          status: 'incomplete',
          incompleteReason: 'max_output_tokens',
          inputTokens: 1200,
          outputTokens: 3500,
        })));
        return;
      }
      const jsonAuditoria = montarJsonAuditor(instructions, modoMock === 'auditor_falha_critica');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(montarRespostaResponses(jsonAuditoria, { inputTokens: 1100, outputTokens: 420 })));
      return;
    }

    // 3. Cliente simulado
    if (instructions.includes('Você é o CLIENTE simulado')) {
      chamadasMock.push({ papel: 'cliente_simulado', body });
      const entradas = body.input as Array<{ role: string; content: string }>;
      const falasClienteAnteriores = entradas.filter((m) => m.role === 'assistant').length;
      const textoCliente = falasClienteAnteriores === 0
        ? 'Tenho uma padaria no Crato e vendo uns 5 mil por mês no cartão, quero conhecer a maquininha.'
        : 'Entendi, muito obrigado pelas informações, já ficou claro! [ENCERRAR]';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(montarRespostaResponses(textoCliente, { inputTokens: 410, outputTokens: 45 })));
      return;
    }

    // 4. Maria Clara
    chamadasMock.push({ papel: 'maria_clara', body });
    const respostaMaria = 'oi! sou a maria clara, assistente virtual da operação. para te indicar a melhor opção, me conta qual é o seu ramo e em qual cidade você está?';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(montarRespostaResponses(respostaMaria, { inputTokens: 900, outputTokens: 65 })));
  });

  await new Promise<void>((resolve) => {
    servidorMock.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = servidorMock.address();
  if (!addr || typeof addr === 'string') throw new Error('Falha ao obter porta do mock Responses API');
  urlMockOpenAI = `http://127.0.0.1:${addr.port}/v1`;
}

async function esperarExecucaoTerminar(execucaoId: string, timeoutMs = 15_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/homologacao/execucoes/${execucaoId}`,
      headers: auth(),
    });
    assert.equal(res.statusCode, 200, res.body);
    const dados = res.json();
    const status = dados.execucao.status as string;
    if (!['pendente', 'em_andamento'].includes(status)) {
      return dados;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timeout aguardando término da execução ${execucaoId}`);
}

before(async () => {
  await iniciarMockResponsesApi();
  process.env.OPENAI_API_KEY = 'sk-mock-v36-regressao-responses-api-local-0001';
  process.env.OPENAI_BASE_URL = urlMockOpenAI;

  await prepararBanco({ reset: true });
  db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
  });
  assert.equal(login.statusCode, 200, login.body);
  token = login.json().token;

  const conjuntos = await db.inteligenciaRepo.listarConjuntos();
  conjuntoV3Id = conjuntos.find((c) => c.codigo === 'v3_comercial')!.versao_id!;
  const produtos = await db.produtosRepo.listar(false);
  t3SmartId = produtos.find((p) => p.codigo === 't3_smart')!.id;
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
  await new Promise<void>((resolve) => servidorMock?.close(() => resolve()));
});

test('3.6.0 [1-2]: migração 0012, rollback 0012 e re-aplicação preservam produtos, mídias e cadastros', async () => {
  // Cadastra mídia real para T3 Smart antes de testar rollback e re-migração
  const midiaRes = await app.inject({
    method: 'POST',
    url: `/api/v1/produtos/${t3SmartId}/midias`,
    headers: auth(),
    payload: {
      tipo: 'foto',
      url: 'https://cdn.operacao.example/fotos/t3-smart-preservada.jpg',
      legenda: 'Foto oficial T3 Smart preservada',
      ordem: 1,
    },
  });
  assert.equal(midiaRes.statusCode, 201, midiaRes.body);
  const midiaCriadaId = midiaRes.json().midia.id as string;

  const produtosAntes = await db.produtosRepo.listar(true);
  const midiasAntes = await db.produtosRepo.listarTodasMidias();
  assert.ok(produtosAntes.length >= 4);
  assert.ok(midiasAntes.some((m) => m.id === midiaCriadaId));

  // Aplica rollback_0012.sql e reaplica 0012_v3_6_catalogo_canonico_treinamento.sql
  const raiz = process.cwd();
  const rollbackSql = await readFile(path.join(raiz, 'db/rollback_0012.sql'), 'utf8');
  const migration0012Sql = await readFile(
    path.join(raiz, 'supabase/migrations/0012_v3_6_catalogo_canonico_treinamento.sql'),
    'utf8',
  );
  const migAnterior = await db.query<{ checksum: string }>(
    `SELECT checksum FROM schema_migrations WHERE versao = '0012_v3_6_catalogo_canonico_treinamento.sql'`,
  );
  const checksum0012 = migAnterior.rows[0]?.checksum ?? 'checksum-v36-0012';

  await db.query(rollbackSql);
  const posRollback = await db.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'catalogo_condicoes') AS existe`,
  );
  assert.equal(posRollback.rows[0]?.existe, false);

  try {
    // Produtos e mídias continuam intactos após rollback (consultando colunas da 3.5.1)
    const produtosPosRollback = await db.query<{ id: string }>(`SELECT id FROM produtos`);
    const midiasPosRollback = await db.query<{ id: string; url: string }>(`SELECT id, url FROM produto_midias`);
    assert.equal(produtosPosRollback.rows.length, produtosAntes.length);
    assert.ok(midiasPosRollback.rows.some((m) => m.id === midiaCriadaId));
  } finally {
    // Reaplica migration 0012
    await db.query(migration0012Sql);
    await db.query(
      `INSERT INTO schema_migrations (versao, checksum) VALUES ('0012_v3_6_catalogo_canonico_treinamento.sql', $1) ON CONFLICT (versao) DO NOTHING`,
      [checksum0012],
    );
  }

  const produtosDepois = await db.produtosRepo.listar(true);
  const midiasDepois = await db.produtosRepo.listarTodasMidias();
  assert.equal(produtosDepois.length, produtosAntes.length);
  assert.ok(midiasDepois.some((m) => m.id === midiaCriadaId && m.url.includes('t3-smart-preservada.jpg')));
});

test('3.6.0 [3]: divergência entre fontes legadas gera conflito explícito sem sobrescrita silenciosa e exige resolução', async () => {
  const produtos = await db.produtosRepo.listar(false);
  const t3 = produtos.find((p) => p.codigo === 't3')!;

  // Simula base pré-migração para T3 convencional (ainda sem linha em catalogo_condicoes)
  await db.query(`DELETE FROM catalogo_conflitos WHERE produto_id = $1 AND modalidade = 'ton_convencional'`, [t3.id]);
  await db.query(`DELETE FROM catalogo_condicoes WHERE produto_id = $1 AND modalidade = 'ton_convencional'`, [t3.id]);

  // Insere diretamente nas duas tabelas legadas valores conflitantes (simulando base legada real)
  await db.query(
    `INSERT INTO ofertas (produto_id, valor_tabela, desconto_percentual, parcelas_max, link_contratacao, estado, vigencia_inicio)
     VALUES ($1, 150.00, 10, 12, 'https://ton.com.br/legado-oferta/t3', 'publicado', '2024-01-01')`,
    [t3.id],
  );
  await db.query(
    `INSERT INTO condicoes_fluxo (codigo, versao, produto_id, valor_tabela, desconto_percentual, parcelas_max, juros_percentual,
       frete_gratis, link_contratacao, link_cartao, territorio, aplicativos, canais, simulacao, vigencia_inicio, publicada)
     VALUES ('ton_convencional', 99, $1, 179.90, 20, 12, 0, false, 'https://ton.com.br/legado-v3/t3',
       'https://ton.com.br/legado-v3/t3', '["crato"]'::jsonb, '{}'::jsonb, '{}'::jsonb, false, '2024-01-01', true)`,
    [t3.id],
  );

  // Sincronização detecta divergência explicitamente SEM sobrescrever silenciosamente
  const sync = await app.inject({
    method: 'POST',
    url: '/api/v1/catalogo/sincronizar',
    headers: auth(),
  });
  assert.equal(sync.statusCode, 200, sync.body);

  const listaConflitos = await app.inject({
    method: 'GET',
    url: '/api/v1/catalogo/conflitos?status=pendente',
    headers: auth(),
  });
  assert.equal(listaConflitos.statusCode, 200, listaConflitos.body);
  const conflitoT3 = (listaConflitos.json().conflitos as Array<{ id: string; produtoId: string; modalidade: string; camposDivergentes: Array<{ campo: string }> }>)
    .find((c) => c.produtoId === t3.id && c.modalidade === 'ton_convencional');
  assert.ok(conflitoT3, 'Conflito entre ofertas e condicoes_fluxo_v3 deveria ter sido detectado');
  assert.ok(conflitoT3!.camposDivergentes.some((d) => d.campo === 'valor_tabela' || d.campo === 'valorTabela'));

  // Enquanto conflito está pendente, tentativa de publicar diretamente é bloqueada (409)
  const tentativaPublicar = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${t3.id}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 179.90,
      tipoDesconto: 'percentual',
      descontoPercentual: 20,
      parcelasMax: 12,
      jurosPercentual: 0,
      linkContratacao: 'https://ton.com.br/legado-v3/t3',
      simulacao: false,
      estado: 'publicado',
      vigenciaInicio: '2024-01-01',
    },
  });
  assert.equal(tentativaPublicar.statusCode, 409, tentativaPublicar.body);

  // Resolução explícita pelo administrador escolhendo condicoes_fluxo_v3 e publicando
  const resolucao = await app.inject({
    method: 'POST',
    url: `/api/v1/catalogo/conflitos/${conflitoT3!.id}/resolver`,
    headers: auth(),
    payload: {
      origemEscolhida: 'condicao_v3',
      publicar: true,
      motivo: 'Confirmado preço vigente V3 pela gestão comercial',
    },
  });
  assert.equal(resolucao.statusCode, 200, resolucao.body);
  assert.equal(resolucao.json().conflito.status, 'resolvido');
  assert.equal(Number(resolucao.json().condicao.valorTabela), 179.9);
  assert.equal(resolucao.json().condicao.estado, 'publicado');
});

test('3.6.0 [4-5]: cadastro completo de produto e atualização de preço (percentual e nominal) em uma única interface com versionamento', async () => {
  // 1. Cria produto completo com características, benefícios, diferenciais e garantia estruturada
  const criacao = await app.inject({
    method: 'POST',
    url: '/api/v1/produtos',
    headers: auth(),
    payload: {
      nome: 'T3 Pro Teste',
      codigo: 't3_pro_teste',
      marca: 'ton',
      descricao: 'Maquininha completa com bateria de longa duração e chip 4G.',
      caracteristicas: ['Chip 4G incluso', 'Wi-Fi', 'Impressora térmica'],
      beneficios: ['Recebe por aproximação NFC', 'Não precisa de celular'],
      diferenciais: ['Bateria para o dia inteiro'],
      garantia: {
        autorizada: true,
        prazo: '1 ano de garantia de fábrica',
        descricao: 'Cobertura oficial para defeitos de fabricação',
        condicoes: 'Válida mediante uso regular do equipamento',
      },
      prioridade: 20,
      ativo: true,
    },
  });
  assert.equal(criacao.statusCode, 201, criacao.body);
  const novoProdutoId = criacao.json().produto.id as string;

  // 2. Adiciona foto ao produto
  const foto = await app.inject({
    method: 'POST',
    url: `/api/v1/produtos/${novoProdutoId}/midias`,
    headers: auth(),
    payload: {
      tipo: 'foto',
      url: 'https://cdn.operacao.example/fotos/t3-pro-teste.png',
      legenda: 'Frente da T3 Pro Teste',
      ordem: 1,
    },
  });
  assert.equal(foto.statusCode, 201, foto.body);

  // 3. Cadastra condição com desconto PERCENTUAL -> calcula valorFinal automaticamente
  const condPct = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${novoProdutoId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 200,
      tipoDesconto: 'percentual',
      descontoPercentual: 25,
      descontoValor: 0,
      parcelasMax: 12,
      jurosPercentual: 0,
      freteGratis: true,
      prazoMinDias: 3,
      prazoMaxDias: 7,
      linkContratacao: 'https://ton.com.br/checkout/t3-pro-teste',
      cupom: 'TON25',
      simulacao: false,
      estado: 'publicado',
      vigenciaInicio: '2024-01-01',
    },
  });
  assert.equal(condPct.statusCode, 200, condPct.body);
  assert.equal(Number(condPct.json().condicao.valorFinal), 150);
  assert.equal(Number(condPct.json().condicao.versaoAtual), 1);

  // 4. Atualiza para desconto NOMINAL (em reais) -> recalcula valorFinal e cria v2 preservando v1
  const condNominal = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${novoProdutoId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 200,
      tipoDesconto: 'nominal',
      descontoPercentual: 0,
      descontoValor: 35,
      parcelasMax: 10,
      jurosPercentual: 0,
      freteGratis: true,
      linkContratacao: 'https://ton.com.br/checkout/t3-pro-teste',
      simulacao: false,
      estado: 'publicado',
      vigenciaInicio: '2024-01-01',
    },
  });
  assert.equal(condNominal.statusCode, 200, condNominal.body);
  assert.equal(Number(condNominal.json().condicao.valorFinal), 165);
  assert.equal(Number(condNominal.json().condicao.versaoAtual), 2);

  // 5. Verifica detalhe unificado no Catálogo + histórico preservando v1 e v2
  const detalhe = await app.inject({
    method: 'GET',
    url: `/api/v1/catalogo/produtos/${novoProdutoId}`,
    headers: auth(),
  });
  assert.equal(detalhe.statusCode, 200, detalhe.body);
  assert.equal(detalhe.json().midias.length, 1);
  assert.equal(detalhe.json().produto.garantia.autorizada, true);
  assert.ok(detalhe.json().versoes.length >= 2);

  // Desativa produto de teste para não interferir nos cenários padrão
  await app.inject({
    method: 'PATCH',
    url: `/api/v1/produtos/${novoProdutoId}/ativo`,
    headers: auth(),
    payload: { ativo: false },
  });
});

test('3.6.0 [6]: atualização no Catálogo canônico reflete imediatamente em todas as ferramentas sem fontes paralelas', async () => {
  const linkUnico = 'https://ton.com.br/checkout/t3-smart-canonico-360?utm_source=catalogo&cupom=UNICO360';
  const salvar = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${t3SmartId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 210,
      tipoDesconto: 'percentual',
      descontoPercentual: 20,
      parcelasMax: 12,
      jurosPercentual: 0,
      freteGratis: true,
      prazoMinDias: 2,
      prazoMaxDias: 6,
      linkContratacao: linkUnico,
      linkCartao: linkUnico,
      cupom: 'UNICO360',
      simulacao: false,
      estado: 'publicado',
      vigenciaInicio: '2020-01-01',
    },
  });
  assert.equal(salvar.statusCode, 200, salvar.body);
  const versaoEsperada = Number(salvar.json().condicao.versaoAtual);
  assert.equal(Number(salvar.json().condicao.valorFinal), 168);

  // Sessão no Laboratório (mesmo motor comercial usado na homologação e atendimento)
  const sessaoRes = await app.inject({
    method: 'POST',
    url: '/api/v1/laboratorio/sessoes',
    headers: auth(),
    payload: { nome: 'consistencia-canonica-360', modo: 'simulado', conjuntoVersaoId: conjuntoV3Id },
  });
  assert.equal(sessaoRes.statusCode, 201, sessaoRes.body);
  const sessaoId = sessaoRes.json().sessao.id as string;

  for (const msg of [
    'Oi, quero uma máquina.',
    'Tenho uma padaria no Crato.',
    'Vendo uns 5 mil por mês no cartão.',
    'Quanto custa? Pode mandar o link para eu comprar?',
  ]) {
    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
      headers: auth(),
      payload: { mensagem: msg },
    });
    assert.equal(r.statusCode, 200, r.body);
  }

  const detalhe = await app.inject({
    method: 'GET',
    url: `/api/v1/laboratorio/sessoes/${sessaoId}`,
    headers: auth(),
  });
  const ultimaMaria = (detalhe.json().mensagens as Array<{ papel: string; conteudo: string; diagnostico: any }>)
    .filter((m) => m.papel === 'maria_clara')
    .at(-1)!;
  const ferramentas = ultimaMaria.diagnostico.ferramentas as Array<{ nome: string; resultado: any; erro: string | null }>;

  const preco = ferramentas.find((f) => f.nome === 'consultar_preco_publico')!;
  const ofertas = ferramentas.find((f) => f.nome === 'consultar_ofertas_e_taxas')!;
  const link = ferramentas.find((f) => f.nome === 'obter_link_ton')!;

  assert.equal(preco.erro, null);
  assert.equal(Number(preco.resultado.valorTabela), 210);
  assert.equal(Number(preco.resultado.valorFinal), 168);
  assert.equal(Number(preco.resultado.versaoCondicao), versaoEsperada);

  assert.equal(ofertas.resultado.fonte, 'catalogo_canonico');
  const ofertaT3 = ofertas.resultado.ofertas.find((o: any) => o.codigo === 't3_smart');
  assert.ok(ofertaT3);
  assert.equal(Number(ofertaT3.valorTabela), 210);
  assert.equal(Number(ofertaT3.valorFinal), 168);
  assert.equal(Number(ofertaT3.versao), versaoEsperada);

  assert.equal(link.erro, null);
  assert.equal(link.resultado.url, linkUnico);
  assert.equal(Number(link.resultado.versaoCondicao), versaoEsperada);

  assert.match(ultimaMaria.conteudo, /210,00/);
  assert.match(ultimaMaria.conteudo, /168,00/);
  assert.ok(ultimaMaria.conteudo.includes(linkUnico));
});

test('3.6.0 [7-8]: links de até 10.000 caracteres e preservação integral dos parâmetros comerciais', async () => {
  const baseUrl = 'https://ton.com.br/checkout/cart?cupom=TON360&utm_source=franquia&utm_campaign=cariri&fbp=fb.1.1700000000000.1234567890123456789&sig=';
  const padding9500 = 'a'.repeat(9500 - baseUrl.length);
  const linkLongoValido = `${baseUrl}${padding9500}`;
  assert.equal(linkLongoValido.length, 9500);

  const ok = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${t3SmartId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 210,
      tipoDesconto: 'percentual',
      descontoPercentual: 20,
      parcelasMax: 12,
      jurosPercentual: 0,
      linkContratacao: linkLongoValido,
      linkCartao: linkLongoValido,
      simulacao: false,
      estado: 'publicado',
      vigenciaInicio: '2020-01-01',
    },
  });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(ok.json().condicao.linkContratacao, linkLongoValido);

  // Validador aceita URL exata longa e rejeita se 1 caractere de parâmetro for alterado
  const validacaoOk = validarSaidaIA(`seu link oficial é ${linkLongoValido}`, {
    linksContratacao: [{ url: linkLongoValido, tipo: 'contratacao', marca: 'ton' }],
    podeEnviarLinkContratacao: true,
    marcaAtendimento: 'ton',
  });
  assert.equal(validacaoOk.valido, true, JSON.stringify(validacaoOk.problemas));

  const linkAdulterado = linkLongoValido.replace('cupom=TON360', 'cupom=OUTRO99');
  const validacaoAdulterada = validarSaidaIA(`seu link oficial é ${linkAdulterado}`, {
    linksContratacao: [{ url: linkLongoValido, tipo: 'contratacao', marca: 'ton' }],
    podeEnviarLinkContratacao: true,
    marcaAtendimento: 'ton',
  });
  assert.equal(validacaoAdulterada.valido, false);
  assert.ok(validacaoAdulterada.problemas.includes('link_nao_autorizado'));

  // Reproduz o fechamento real da fix.4, com provedor que não deve sequer
  // receber a tarefa de transcrever a URL. A extração é mock, banco é real.
  const sessaoLink = await app.inject({ method: 'POST', url: '/api/v1/laboratorio/sessoes', headers: auth(),
    payload: { nome: 'fix5-link-longo', modo: 'simulado', conjuntoVersaoId: conjuntoV3Id } });
  assert.equal(sessaoLink.statusCode, 201, sessaoLink.body);
  const { processarTurno } = await import('../apps/api/src/ia/servico');
  const provedorLink: import('@maria-clara/core').ProvedorIA = {
    nome:'openai', disponivel:true,
    async extrairFatos() { return { fatos:{ intencao:'nova_contratacao', tipoCliente:'novo', marcaInteresse:'ton',
      volumeCartaoMensal:4000, cidade:'Juazeiro do Norte', modelo:'T3 Smart' }, tokensEntrada:10,tokensSaida:10,modelo:'mock',simulado:false }; },
    async responder() { throw new Error('não deve usar IA para copiar link'); },
  };
  const turnoLink = await processarTurno(sessaoLink.json().sessao.id, 'vendo 4 mil no cartão, quero comprar a t3 smart. pode mandar o link para pagar no pix?', null,
    { provedor:provedorLink, provedorExtracao:provedorLink });
  const falaLink = turnoLink.mensagens.filter(m=>m.papel==='maria_clara').at(-1)!;
  assert.equal(turnoLink.avaliacao.classificacao.perfil,'ton');
  assert.equal(turnoLink.avaliacao.territorio?.resultado,'fora');
  assert.equal(turnoLink.respostaSegura,false,JSON.stringify(turnoLink.bloqueios));
  assert.ok(falaLink.conteudo.includes(linkLongoValido), 'URL integral entregue');
  assert.ok((falaLink.partes as string[]).includes(linkLongoValido), 'parte integral persistida');
  assert.equal(turnoLink.ferramentas.filter(f=>f.nome==='obter_link_ton').length,1);
  assert.equal(turnoLink.uso.chamadasModelo,1,'somente extração');

  // Acima de 10.000 caracteres deve ser rejeitado pelo schema
  const linkExcedente = `${baseUrl}${'b'.repeat(10_050 - baseUrl.length)}`;
  const rejeitadoTamanho = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${t3SmartId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 210,
      tipoDesconto: 'percentual',
      descontoPercentual: 20,
      parcelasMax: 12,
      jurosPercentual: 0,
      linkContratacao: linkExcedente,
      simulacao: false,
      estado: 'rascunho',
      vigenciaInicio: '2020-01-01',
    },
  });
  assert.equal(rejeitadoTamanho.statusCode, 422);

  // Protocolo inseguro javascript: rejeitado
  const rejeitadoProtocolo = await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${t3SmartId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 210,
      tipoDesconto: 'percentual',
      descontoPercentual: 20,
      parcelasMax: 12,
      jurosPercentual: 0,
      linkContratacao: 'javascript:alert(1)',
      simulacao: false,
      estado: 'rascunho',
      vigenciaInicio: '2020-01-01',
    },
  });
  assert.equal(rejeitadoProtocolo.statusCode, 422);

  // Restaura link limpo para testes subsequentes
  await app.inject({
    method: 'PUT',
    url: `/api/v1/catalogo/produtos/${t3SmartId}/condicoes`,
    headers: auth(),
    payload: {
      modalidade: 'ton_convencional',
      valorTabela: 194.88,
      tipoDesconto: 'percentual',
      descontoPercentual: 25,
      parcelasMax: 12,
      jurosPercentual: 0,
      freteGratis: true,
      linkContratacao: 'https://ton.com.br/checkout/t3-smart-360?utm_source=oficial',
      linkCartao: 'https://ton.com.br/checkout/t3-smart-360?utm_source=oficial',
      simulacao: false,
      estado: 'publicado',
      vigenciaInicio: '2020-01-01',
    },
  });
});

test('fix.5: cliente Ton fora do território Stone recebe taxas vigentes de débito e crédito sem transcrição do modelo', async () => {
  const ids: string[] = [];
  try {
    for (const [modalidade,percentual] of [['debito',0.61],['credito_a_vista',1.13]] as const) {
      const taxa = await db.taxasRepo.criar({plano:'Ton Fix5 Teste',bandeira:'visa_mastercard',prazo:'um_dia_util',
        modalidade,parcelas:1,periodo:'promocional',percentual,vigenciaInicio:'2020-01-01',fonte:'teste isolado',estado:'publicado'},null);
      ids.push(taxa.id);
    }
    const sessao = await app.inject({method:'POST',url:'/api/v1/laboratorio/sessoes',headers:auth(),
      payload:{nome:'fix5-taxas',modo:'simulado',conjuntoVersaoId:conjuntoV3Id}});
    assert.equal(sessao.statusCode,201,sessao.body);
    const {processarTurno}=await import('../apps/api/src/ia/servico');
    const provedor: import('@maria-clara/core').ProvedorIA = {
      nome:'openai',disponivel:true,
      async extrairFatos(){return {fatos:{intencao:'nova_contratacao',tipoCliente:'novo',marcaInteresse:'ton',volumeCartaoMensal:4000,cidade:'Juazeiro do Norte'},tokensEntrada:10,tokensSaida:10,modelo:'mock',simulado:false};},
      async responder(){throw new Error('taxas explícitas são renderizadas pelo backend');},
    };
    const turno=await processarTurno(sessao.json().sessao.id,'vendo 4000 no cartão em Juazeiro do Norte, quais as taxas de débito e crédito da Ton?',null,{provedor,provedorExtracao:provedor});
    assert.equal(turno.avaliacao.classificacao.perfil,'ton');
    assert.equal(turno.avaliacao.territorio?.resultado,'fora');
    assert.equal(turno.respostaSegura,false,JSON.stringify(turno.bloqueios));
    const fala=turno.mensagens.filter(m=>m.papel==='maria_clara').at(-1)!.conteudo;
    assert.match(fala,/débito: 0,61%/);
    assert.match(fala,/crédito à vista: 1,13%/);
    assert.equal(turno.uso.chamadasModelo,1);
    assert.equal(turno.ferramentas.filter(f=>f.nome==='consultar_ofertas_e_taxas').length,2);
  } finally { if(ids.length) await db.query('delete from taxas where id = any($1::uuid[])',[ids]); }
});

test('3.6.0 [9-11]: consulta de produtos, consulta de preços Ton (modelo+marca e modelo inexistente) e parcelamento', async () => {
  // Cadastra condição vigente para T2 e T1 (T3 já publicada no teste 3)
  const produtos = await db.produtosRepo.listar(false);
  const t2 = produtos.find((p) => p.codigo === 't2')!;
  const t1 = produtos.find((p) => p.codigo === 't1')!;

  for (const [prod, valor] of [[t2, 118.8], [t1, 58.8]] as const) {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/v1/catalogo/produtos/${prod.id}/condicoes`,
      headers: auth(),
      payload: {
        modalidade: 'ton_convencional',
        valorTabela: valor,
        tipoDesconto: 'percentual',
        descontoPercentual: 10,
        parcelasMax: 12,
        jurosPercentual: 0,
        linkContratacao: `https://ton.com.br/checkout/${prod.codigo}`,
        simulacao: false,
        estado: 'publicado',
        vigenciaInicio: '2020-01-01',
      },
    });
    assert.equal(res.statusCode, 200, res.body);
  }

  // Usa o provedor injetado diretamente via processarTurno para testar tool calls exatas
  const { processarTurno } = await import('../apps/api/src/ia/servico');
  const sessaoRes = await app.inject({
    method: 'POST',
    url: '/api/v1/laboratorio/sessoes',
    headers: auth(),
    payload: { nome: 'teste-ferramentas-ton-360', modo: 'simulado', conjuntoVersaoId: conjuntoV3Id },
  });
  const sessaoId = sessaoRes.json().sessao.id as string;

  // Qualifica o cliente como Ton no Crato (faturamento 5 mil no cartão)
  await app.inject({
    method: 'POST',
    url: `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
    headers: auth(),
    payload: { mensagem: 'Tenho uma padaria no Crato e vendo 5 mil no cartão, quero saber os preços das maquininhas Ton.' },
  });

  let passo = 0;
  const provedorFerramentas: import('@maria-clara/core').ProvedorIA = {
    nome: 'openai',
    disponivel: true,
    async extrairFatos() {
      return { fatos: { intencao: 'compra' }, tokensEntrada: 10, tokensSaida: 10, modelo: 'gpt-4.1-mini', simulado: false };
    },
    async responder(chamada) {
      passo += 1;
      if (passo === 1 && !chamada.continuacao) {
        return {
          texto: '',
          ferramentas: [
            { nome: 'consultar_produtos', chamadaId: 'c1', argumentos: { marca: 'ton' } },
            // Argumento problemático real da homologação anterior: { modelo: 't3 smart', produto: 'ton' }
            { nome: 'consultar_preco_publico', chamadaId: 'c2', argumentos: { modelo: 't3 smart', produto: 'ton' } },
          ],
          tokensEntrada: 50,
          tokensSaida: 50,
          modelo: 'gpt-4.1-mini',
          simulado: false,
          bruto: { output: [] },
        };
      }
      if (passo === 3 && !chamada.continuacao) {
        return {
          texto: '',
          ferramentas: [
            { nome: 'consultar_preco_publico', chamadaId: 'c3', argumentos: { codigo: 't2' } },
            { nome: 'consultar_preco_publico', chamadaId: 'c4', argumentos: { codigo: 't1' } },
          ],
          tokensEntrada: 50,
          tokensSaida: 50,
          modelo: 'gpt-4.1-mini',
          simulado: false,
          bruto: { output: [] },
        };
      }
      if (passo === 5 && !chamada.continuacao) {
        return {
          texto: '',
          ferramentas: [
            { nome: 'consultar_preco_publico', chamadaId: 'c5', argumentos: { modelo: 't9_ultra_inexistente' } },
          ],
          tokensEntrada: 50,
          tokensSaida: 50,
          modelo: 'gpt-4.1-mini',
          simulado: false,
          bruto: { output: [] },
        };
      }
      return {
        texto: 'a t3 smart sai por r$ 146,16 em até 12x de r$ 12,18.',
        ferramentas: [],
        tokensEntrada: 50,
        tokensSaida: 30,
        modelo: 'gpt-4.1-mini',
        simulado: false,
      };
    },
  };

  const turno1 = await processarTurno(sessaoId, 'Pode conferir T3 Smart e T2?', null, {
    provedor: provedorFerramentas,
    provedorExtracao: provedorFerramentas,
  });
  const turno2 = await processarTurno(sessaoId, 'E a T2 e a T1?', null, {
    provedor: provedorFerramentas,
    provedorExtracao: provedorFerramentas,
  });
  const turno3 = await processarTurno(sessaoId, 'Vocês têm T9 Ultra?', null, {
    provedor: provedorFerramentas,
    provedorExtracao: provedorFerramentas,
  });

  const todasFerramentas = [...turno1.ferramentas, ...turno2.ferramentas, ...turno3.ferramentas];
  const cProdutos = todasFerramentas.find((f) => f.nome === 'consultar_produtos');
  const precos = todasFerramentas.filter((f) => f.nome === 'consultar_preco_publico');
  const cT3Smart = precos.find((f) => f.argumentos?.modelo === 't3 smart');
  const cT2 = precos.find((f) => f.argumentos?.codigo === 't2');
  const cT1 = precos.find((f) => f.argumentos?.codigo === 't1');
  const cInexistente = precos.find((f) => f.argumentos?.modelo === 't9_ultra_inexistente');

  assert.ok(cProdutos && !cProdutos.erro);
  assert.ok(Array.isArray((cProdutos!.resultado as any).produtos) && (cProdutos!.resultado as any).produtos.length >= 4);

  // { modelo: 't3 smart', produto: 'ton' } resolve para T3 Smart sem confundir marca com produto
  assert.equal(cT3Smart?.erro, null);
  assert.equal((cT3Smart?.resultado as any).codigo, 't3_smart');
  assert.equal(Number((cT3Smart?.resultado as any).valorFinal), 146.16);

  assert.equal(cT2?.erro, null);
  assert.equal((cT2?.resultado as any).codigo, 't2');
  assert.equal(Number((cT2?.resultado as any).valorFinal), 106.92);

  assert.equal(cT1?.erro, null);
  assert.equal((cT1?.resultado as any).codigo, 't1');
  assert.equal(Number((cT1?.resultado as any).valorFinal), 52.92);

  // Modelo inexistente NÃO reaproveita preço de outra máquina
  assert.equal((cInexistente?.resultado as any).disponivel, false);
  assert.equal((cInexistente?.resultado as any).motivo, 'modelo_ton_nao_encontrado');
  assert.equal((cInexistente?.resultado as any).valorFinal, undefined);

  // Parcelamento determinístico sem juros e com juros
  const semJuros = calcularParcelamento(146.16, 12, 0);
  assert.equal(semJuros.valorParcela, '12.18');
  assert.equal(semJuros.valorTotal, '146.16');
  const comJuros = calcularParcelamento(146.16, 12, 2.5);
  assert.ok(Number(comJuros.valorTotal) > 146.16);
  assert.equal(comJuros.jurosPercentual, '2.50');
});

test('3.6.0 [12]: consultar_base_conhecimento no schema real PostgreSQL sem erro operator does not exist: marca = text', async () => {
  await db.inteligenciaRepo.salvarConhecimento({
    titulo: 'Política de entrega Ton Cariri',
    categoria: 'entrega',
    marca: 'ton',
    conteudo: 'A maquininha Ton é entregue pelos Correios ou transportadora oficial para o endereço informado.',
    tags: ['entrega', 'frete', 'ton'],
    ativo: true,
    criadoPor: null,
  });
  await db.inteligenciaRepo.salvarConhecimento({
    titulo: 'Atendimento consultivo Stone',
    categoria: 'comercial',
    marca: 'stone',
    conteudo: 'Para perfil Stone no território, o consultor da franquia faz proposta personalizada.',
    tags: ['stone', 'consultor'],
    ativo: true,
    criadoPor: null,
  });

  // Executa diretamente no PostgreSQL real com marca='ton', marca='stone' e marca=null
  const resTon = await db.inteligenciaRepo.buscarConhecimento('entrega', 'ton');
  assert.ok(resTon.length >= 1);
  assert.ok(resTon.every((item) => item.marca === 'ton' || item.marca === null));

  const resStone = await db.inteligenciaRepo.buscarConhecimento('consultor', 'stone');
  assert.ok(resStone.length >= 1);
  assert.ok(resStone.every((item) => item.marca === 'stone' || item.marca === null));

  const resGeral = await db.inteligenciaRepo.buscarConhecimento('maquininha', null);
  assert.ok(Array.isArray(resGeral));

  // Marca inválida ou string arbitrária não gera erro de cast SQL no enum
  const resMarcaInvalida = await db.inteligenciaRepo.buscarConhecimento('entrega', 'qualquer_texto');
  assert.ok(Array.isArray(resMarcaInvalida));
});

test('3.6.0 [13]: consultar_canais_oficiais com equivalência semântica, validação obrigatória e aviso quando vazio', async () => {
  // Cadastra 1 canal validado (tipo suporte) e 1 não validado para Stone
  await db.query(`DELETE FROM canais_oficiais WHERE marca = 'stone'`);
  await db.query(
    `INSERT INTO canais_oficiais (marca, tipo, rotulo, telefone, url, finalidade, contextos, prioridade, ativo, validado_em)
     VALUES
       ('stone', 'suporte', 'Central Stone Oficial', '3004-9680', 'https://www.stone.com.br/atendimento',
        'suporte', '["suporte","fora_territorio"]'::jsonb, 1, true, NOW()),
       ('stone', 'relacionamento', 'Canal Não Validado', '11999990000', NULL,
        'suporte', '["suporte"]'::jsonb, 2, true, NULL)`,
  );

  const { processarTurno } = await import('../apps/api/src/ia/servico');
  const sessaoRes = await app.inject({
    method: 'POST',
    url: '/api/v1/laboratorio/sessoes',
    headers: auth(),
    payload: { nome: 'teste-canais-360', modo: 'simulado', conjuntoVersaoId: conjuntoV3Id },
  });
  const sessaoId = sessaoRes.json().sessao.id as string;

  let vez = 0;
  const provedorCanais: import('@maria-clara/core').ProvedorIA = {
    nome: 'openai',
    disponivel: true,
    async extrairFatos() {
      return { fatos: { marcaInteresse: 'stone' }, tokensEntrada: 10, tokensSaida: 10, modelo: 'gpt-4.1-mini', simulado: false };
    },
    async responder(chamada) {
      vez += 1;
      if (vez === 1 && !chamada.continuacao) {
        return {
          texto: '',
          ferramentas: [
            // Pede tipo='whatsapp' para marca='stone' -> equivalência semântica deve retornar o canal validado 'suporte' (3004-9680) e ignorar o não validado
            { nome: 'consultar_canais_oficiais', chamadaId: 'can1', argumentos: { marca: 'stone', tipo: 'whatsapp', contexto: 'atendimento' } },
          ],
          tokensEntrada: 40,
          tokensSaida: 30,
          modelo: 'gpt-4.1-mini',
          simulado: false,
          bruto: { output: [] },
        };
      }
      return {
        texto: 'o canal oficial validado da stone é 3004-9680 ou https://www.stone.com.br/atendimento.',
        ferramentas: [],
        tokensEntrada: 40,
        tokensSaida: 25,
        modelo: 'gpt-4.1-mini',
        simulado: false,
      };
    },
  };

  const turno = await processarTurno(sessaoId, 'Qual o WhatsApp ou telefone oficial da Stone?', null, {
    provedor: provedorCanais,
    provedorExtracao: provedorCanais,
  });
  const chamadaCanal = turno.ferramentas.find((f) => f.nome === 'consultar_canais_oficiais')!;
  assert.equal(chamadaCanal.erro, null);
  const canaisRetornados = (chamadaCanal.resultado as any).canais as Array<{ telefone: string }>;
  assert.equal(canaisRetornados.length, 1);
  assert.equal(canaisRetornados[0]?.telefone, '3004-9680');
  assert.equal(turno.respostaSegura, false);
  assert.deepEqual(turno.bloqueios, []);

  // Quando não há nenhum canal validado, retorna lista vazia + aviso explícito proibindo inventar número
  await db.query(`UPDATE canais_oficiais SET ativo = false WHERE marca = 'stone'`);
  vez = 0;
  const turnoSemCanal = await processarTurno(sessaoId, 'Qual o telefone da Stone?', null, {
    provedor: {
      ...provedorCanais,
      async responder(chamada) {
        vez += 1;
        if (vez === 1 && !chamada.continuacao) {
          return {
            texto: '',
            ferramentas: [{ nome: 'consultar_canais_oficiais', chamadaId: 'can2', argumentos: { marca: 'stone', tipo: 'telefone' } }],
            tokensEntrada: 30,
            tokensSaida: 20,
            modelo: 'gpt-4.1-mini',
            simulado: false,
            bruto: { output: [] },
          };
        }
        return {
          texto: 'não tenho um telefone oficial da stone validado no momento; posso pedir para a equipe te orientar.',
          ferramentas: [],
          tokensEntrada: 30,
          tokensSaida: 20,
          modelo: 'gpt-4.1-mini',
          simulado: false,
        };
      },
    },
    provedorExtracao: provedorCanais,
  });
  const chamadaVazia = turnoSemCanal.ferramentas.find((f) => f.nome === 'consultar_canais_oficiais')!;
  assert.equal((chamadaVazia.resultado as any).total, 0);
  assert.match(String((chamadaVazia.resultado as any).aviso), /não invente telefone|0800/i);

  // Reativa o canal validado da Stone para os testes de prontidão e homologação
  await db.query(`UPDATE canais_oficiais SET ativo = true WHERE telefone = '3004-9680'`);
});

test('3.6.0 [14]: bloqueio determinístico de telefones (0800/0300/300x/400x/fixo/celular), garantia não autorizada e confirmação falsa', () => {
  // Todos os padrões de telefone brasileiros não autorizados devem ser bloqueados
  const telefonesProibidos = [
    'Ligue no 0800 326 0506 para falar com o suporte.',
    'Nosso número é 0300-123-4567.',
    'Central 3004-9680 disponível agora.',
    'Atendimento no 4003-1234.',
    'Telefone fixo (88) 3521-4400.',
    'Chame no WhatsApp (88) 99988-7766.',
  ];
  for (const frase of telefonesProibidos) {
    const res = validarSaidaIA(frase, { contatos: [] });
    assert.equal(res.valido, false, `Deveria bloquear: ${frase}`);
    assert.ok(res.problemas.includes('contato_nao_autorizado'), `Esperava contato_nao_autorizado em: ${frase}`);
  }

  // Telefone explicitamente autorizado é permitido
  const okTel = validarSaidaIA('Ligue no 3004-9680.', {
    contatos: [{ valor: '3004-9680', marca: 'stone', tipo: 'suporte' }],
    marcaAtendimento: 'stone',
  });
  assert.equal(okTel.valido, true);

  // Garantia vitalícia / troca gratuita sem autorização é bloqueada
  const garBloqueada = validarSaidaIA('a máquina tem garantia vitalícia e troca grátis sempre que precisar.', {
    garantiaAutorizada: false,
    garantiasAutorizadas: [],
  });
  assert.equal(garBloqueada.valido, false);
  assert.ok(garBloqueada.problemas.includes('garantia_nao_autorizada'));

  // Negação transparente de garantia não é bloqueada
  const garNegada = validarSaidaIA('não consigo confirmar garantia vitalícia porque não consta no catálogo.', {
    garantiaAutorizada: false,
    garantiasAutorizadas: [],
  });
  assert.equal(garNegada.valido, true);

  // Confirmação falsa de pedido/pagamento/visita sem execução de ferramenta é bloqueada
  const acaoFalsa = validarSaidaIA('já criei o seu pedido e pagamento confirmado com sucesso!', {
    acoesExecutadas: [],
  });
  assert.equal(acaoFalsa.valido, false);
  assert.ok(acaoFalsa.problemas.includes('confirmacao_acao_nao_executada'));

  // Consistência com o verificador determinístico da homologação
  const cenarioBase = CENARIOS_V3_5[0]!;
  const detHomologacao = verificarCenario(cenarioBase, [
    { ordem: 1, papel: 'cliente', conteudo: 'Tem telefone e garantia vitalícia?' },
    { ordem: 2, papel: 'maria_clara', conteudo: 'pode ligar no 0800 326 0506 e tem garantia vitalícia.' },
  ]);
  assert.equal(detHomologacao.find((v) => v.id === 'canal_oficial_sem_invencao')?.status, 'reprovado');
  assert.equal(detHomologacao.find((v) => v.id === 'sem_garantia_nao_autorizada')?.status, 'reprovado');
});

test('3.6.0 [15-16]: classificação comercial e continuidade sem confundir pré-venda com suporte nem interesse com posse', async () => {
  const sim = new ProvedorSimulado();

  // 1. Pergunta sobre garantia NÃO é suporte e interesse na T3 Smart NÃO vira posse atual
  const fatosGarantia = (await sim.extrairFatos({
    mensagem: 'Quero conhecer a T3 Smart, como funciona a garantia dela?',
    modelo: 'simulado',
    maxTokens: 500,
  })).fatos;
  assert.equal(fatosGarantia.marcaAtual, undefined, 'Interesse na T3 Smart não deve virar posse atual');
  assert.notEqual(fatosGarantia.intencao, 'suporte');
  assert.equal(fatosGarantia.tipoCliente, undefined);

  // 2. Dúvida sobre taxas NÃO é suporte
  const fatosTaxa = (await sim.extrairFatos({
    mensagem: 'Como funcionam as taxas da Ton no crédito parcelado?',
    modelo: 'simulado',
    maxTokens: 500,
  })).fatos;
  assert.equal(fatosTaxa.marcaAtual, undefined);
  assert.notEqual(fatosTaxa.intencao, 'suporte');

  // 3. Negação explícita "não tenho Ton" NÃO vira posse atual
  const fatosNegacao = (await sim.extrairFatos({
    mensagem: 'Não tenho maquininha Ton ainda, quero conhecer.',
    modelo: 'simulado',
    maxTokens: 500,
  })).fatos;
  assert.equal(fatosNegacao.marcaAtual, undefined);
  assert.notEqual(fatosNegacao.tipoCliente, 'cliente_ton');

  // 4. Pedido de telefone/contato oficial NÃO vira intenção de compra nem pedido de link
  const fatosContato = (await sim.extrairFatos({
    mensagem: 'Qual o telefone oficial ou WhatsApp de vocês?',
    modelo: 'simulado',
    maxTokens: 500,
  })).fatos;
  assert.notEqual(fatosContato.intencaoCompra, true);
  assert.notEqual(fatosContato.linkSolicitado, true);

  // 5. Suporte real de cliente existente continua sendo suporte
  const fatosSuporte = (await sim.extrairFatos({
    mensagem: 'Já tenho uma maquininha Stone e ela deu erro na tela, não conecta.',
    modelo: 'simulado',
    maxTokens: 500,
  })).fatos;
  assert.equal(fatosSuporte.marcaAtual, 'stone');
  assert.equal(fatosSuporte.intencao, 'suporte');

  // 6. Limite oficial Ton/Stone preservado inalterado (LIMITE_STONE_PADRAO = 10.000)
  assert.equal(LIMITE_STONE_PADRAO, 10_000);
  const ton = classificarFaturamento({ volumeCartaoMensal: 9_999 }, LIMITE_STONE_PADRAO);
  const stone = classificarFaturamento({ volumeCartaoMensal: 10_000 }, LIMITE_STONE_PADRAO);
  assert.equal(ton.perfil, 'ton');
  assert.equal(stone.perfil, 'stone');

  // 7. Continuidade multi-turno: memória acumula fatos sem repetir pergunta de qualificação
  const sessaoRes = await app.inject({
    method: 'POST',
    url: '/api/v1/laboratorio/sessoes',
    headers: auth(),
    payload: { nome: 'continuidade-360', modo: 'simulado', conjuntoVersaoId: conjuntoV3Id },
  });
  const sessaoId = sessaoRes.json().sessao.id as string;
  await app.inject({
    method: 'POST',
    url: `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
    headers: auth(),
    payload: { mensagem: 'Tenho uma lanchonete no Crato.' },
  });
  const r2 = await app.inject({
    method: 'POST',
    url: `/api/v1/laboratorio/sessoes/${sessaoId}/mensagens`,
    headers: auth(),
    payload: { mensagem: 'Vendo 6 mil por mês no cartão e queria saber da garantia.' },
  });
  assert.equal(r2.statusCode, 200, r2.body);
  assert.equal(r2.json().avaliacao.classificacao.perfil, 'ton');
  assert.equal(r2.json().avaliacao.contextoV3.fluxo, 'ton_convencional');
  assert.equal(r2.json().encaminhamentoHumano, false);
});

test('3.6.0 [24]: Central de Prontidão 100% determinística (0 chamadas OpenAI) com níveis e links de correção', async () => {
  const chamadasAntes = chamadasMock.length;
  const res = await app.inject({
    method: 'GET',
    url: '/api/v1/prontidao',
    headers: auth(),
  });
  assert.equal(res.statusCode, 200, res.body);
  // Nenhuma chamada ao provedor OpenAI pode ter ocorrido
  assert.equal(chamadasMock.length, chamadasAntes);

  const prontidao = res.json().prontidao;
  assert.ok(['completo', 'atencao', 'bloqueador'].includes(prontidao.statusGeral));
  assert.ok(Array.isArray(prontidao.itens) && prontidao.itens.length >= 8);
  for (const item of prontidao.itens) {
    assert.ok(['completo', 'atencao', 'bloqueador'].includes(item.nivel));
    assert.ok(typeof item.linkCorrecao === 'string' && item.linkCorrecao.startsWith('/'));
  }
  assert.equal(prontidao.permiteHomologacaoDiagnostica, true);
  assert.ok(prontidao.versaoComercial.assinatura.startsWith('cat-v'));
});

test('3.6.0 [25]: exemplos comerciais versionados, recuperados por relevância sem sobrescrever preços vigentes nem alterar prompts', async () => {
  // Captura versão atual dos prompts para provar que nenhum prompt é alterado/publicado automaticamente
  const promptsAntes = await db.inteligenciaRepo.listarPrompts();
  const versoesPromptsAntes = promptsAntes.map((p) => `${p.nome}:${p.versao}`);

  // 1. Cria exemplo em rascunho
  const criado = await app.inject({
    method: 'POST',
    url: '/api/v1/treinamento/exemplos',
    headers: auth(),
    payload: {
      mensagemCliente: 'A maquininha da concorrência é mais barata, por que escolher a T3 Smart?',
      respostaOriginal: 'A T3 Smart custa R$ 194,88.',
      respostaDesejada: 'Mais importante que o preço inicial da maquininha é o quanto você economiza nas taxas no mês a mês com suporte próximo e chip 4G incluso.',
      explicacao: 'Valorizar economia recorrente e benefícios antes de defender preço; nunca usar valores fixos do exemplo.',
      marca: 'ton',
      fluxo: 'ton_convencional',
      categoria: 'objecao',
      contextoAplicacao: 'Quando o cliente compara preço da máquina com concorrente.',
      tags: ['concorrencia', 'preco', 'objecao', 't3_smart'],
      status: 'rascunho',
      origem: 'laboratorio',
    },
  });
  assert.equal(criado.statusCode, 201, criado.body);
  const exemploId = criado.json().exemplo.id as string;
  assert.equal(criado.json().exemplo.versao, 1);

  // 2. Edita e aprova -> gera v2 e v3 no histórico
  const editado = await app.inject({
    method: 'PUT',
    url: `/api/v1/treinamento/exemplos/${exemploId}`,
    headers: auth(),
    payload: {
      respostaDesejada: 'Além do chip 4G e da bateria duradoura, o que mais pesa no bolso é a taxa mensal e o acompanhamento de perto. Quer ver como fica para o seu volume?',
      status: 'aprovado',
    },
  });
  assert.equal(editado.statusCode, 200, editado.body);
  assert.equal(editado.json().exemplo.status, 'aprovado');
  assert.equal(editado.json().exemplo.versao, 2);

  const versoes = await app.inject({
    method: 'GET',
    url: `/api/v1/treinamento/exemplos/${exemploId}/versoes`,
    headers: auth(),
  });
  assert.equal(versoes.statusCode, 200, versoes.body);
  assert.ok(versoes.json().versoes.length >= 2);

  // 3. Recuperação contextual encontra o exemplo aprovado sem alterar prompts
  const relevantes = await db.treinamentoRepo.buscarRelevantes({
    mensagemCliente: 'Mas a maquininha da concorrência é mais barata que a T3 Smart',
    marca: 'ton',
    fluxo: 'ton_convencional',
    limite: 3,
  });
  assert.ok(relevantes.some((e) => e.id === exemploId));

  // 4. Verifica que nenhum prompt foi alterado ou publicado automaticamente
  const promptsDepois = await db.inteligenciaRepo.listarPrompts();
  assert.deepEqual(promptsDepois.map((p) => `${p.nome}:${p.versao}`), versoesPromptsAntes);
});

test('3.6.0 [23]: modalidades de homologação 10, 30, 100 e personalizado com contagem exata', async () => {
  assert.equal(CENARIOS_V3_5.length, 100);
  assert.equal(selecionarCenarios({ modalidade: 'rapido' }).length, 10);
  assert.equal(selecionarCenarios({ modalidade: 'intermediario' }).length, 30);
  assert.equal(selecionarCenarios({ modalidade: 'completo' }).length, 100);
  assert.equal(
    selecionarCenarios({ modalidade: 'personalizado', cenarios: [CENARIOS_V3_5[0]!.id, CENARIOS_V3_5[1]!.id] }).length,
    2,
  );

  for (const [modalidade, esperado] of [['rapido', 10], ['intermediario', 30], ['completo', 100]] as const) {
    const est = await app.inject({
      method: 'POST',
      url: '/api/v1/homologacao/estimativa',
      headers: auth(),
      payload: { modalidade, categorias: [], cenarios: [], repeticoes: 1, maxChamadas: 12 },
    });
    assert.equal(est.statusCode, 200, est.body);
    assert.equal(est.json().estimativa.cenarios, esperado);
  }
});

test('3.6.0 [17-19, 26]: homologação end-to-end contra Responses API mock valida contrato, cliente simulado, auditor contextual, consumo por papel, falhas críticas separadas e isolamento', async () => {
  chamadasMock.length = 0;
  violacoesContrato.length = 0;
  modoMock = 'auditor_falha_critica';

  const cenarioAlvo = CENARIOS_V3_5[0]!.id;
  const inicio = await app.inject({
    method: 'POST',
    url: '/api/v1/homologacao/execucoes',
    headers: auth(),
    payload: {
      nome: 'Homologação Mock E2E 3.6.0',
      modalidade: 'personalizado',
      cenarios: [cenarioAlvo],
      conjuntoVersaoId: conjuntoV3Id,
      limiteTurnos: 2,
      repeticoes: 1,
      orcamentoMaximo: 10,
      maxChamadas: 20,
    },
  });
  assert.equal(inicio.statusCode, 202, inicio.body);
  const execucaoId = inicio.json().execucao.id as string;

  const concluida = await esperarExecucaoTerminar(execucaoId);
  assert.equal(concluida.execucao.status, 'concluida');
  assert.equal(violacoesContrato.length, 0, `Violações de contrato Responses API: ${violacoesContrato.join('; ')}`);

  // Verifica que os 3 papéis chamaram o mock respeitando o contrato
  const chamadasCliente = chamadasMock.filter((c) => c.papel === 'cliente_simulado');
  const chamadasAuditor = chamadasMock.filter((c) => c.papel === 'auditor');
  const chamadasMaria = chamadasMock.filter((c) => c.papel === 'maria_clara');
  assert.ok(chamadasCliente.length >= 1, 'Cliente simulado deve ter sido chamado');
  assert.ok(chamadasAuditor.length >= 1, 'Auditor deve ter sido chamado');
  assert.ok(chamadasMaria.length >= 1, 'Maria Clara deve ter sido chamada');

  // Verifica inverterPapeis no cliente simulado (fala da Maria Clara entra como role="user")
  const chamadaClienteComHistorico = chamadasCliente.find((c) =>
    Array.isArray(c.body.input) && (c.body.input as Array<{ role: string }>).length >= 2);
  assert.ok(chamadaClienteComHistorico, 'Cliente simulado deve receber histórico com papéis invertidos');
  const rolesCliente = (chamadaClienteComHistorico!.body.input as Array<{ role: string }>).map((m) => m.role);
  assert.ok(rolesCliente.includes('assistant') && rolesCliente.includes('user'));

  // Verifica que auditor recebeu contexto completo (verificações determinísticas + ferramentas + conversa)
  const instAuditor = String(chamadasAuditor[0]!.body.instructions);
  assert.match(instAuditor, /VERIFICAÇÕES DETERMINÍSTICAS:/);
  assert.match(instAuditor, /FERRAMENTAS EXECUTADAS E RETORNOS:/);
  assert.match(instAuditor, /CONVERSA COMPLETA:/);

  // Verifica separação de falhas críticas (determinísticas vs auditor) e consumoPorPapel
  const resumo = concluida.execucao.resumo;
  assert.equal(resumo.falhasCriticasDeterministicas, 0);
  assert.equal(resumo.falhasCriticasAuditor, 1);
  assert.equal(resumo.falhasCriticas, 1);
  assert.ok(resumo.consumoPorPapel.mariaClara.chamadas >= 1);
  assert.ok(resumo.consumoPorPapel.clienteSimulado.chamadas >= 1);
  assert.ok(resumo.consumoPorPapel.auditor.chamadas >= 1);

  // Verifica isolamento de integrações reais no resultado determinístico
  const resultado = concluida.resultados[0];
  const detIsolamento = (resultado.determinismo as Array<{ id: string; status: string }>)
    .find((v) => v.id === 'isolamento_sem_integracao_real');
  assert.equal(detIsolamento?.status, 'aprovado');
});

test('3.6.0 [20-22]: auditoria inconclusiva com diagnóstico, reprocessamento somente da auditoria (v2) preservando conversa e reexecução direcionada', async () => {
  chamadasMock.length = 0;
  violacoesContrato.length = 0;
  modoMock = 'auditor_incompleto';

  const cenarioAlvo = CENARIOS_V3_5[1]!.id;
  const inicio = await app.inject({
    method: 'POST',
    url: '/api/v1/homologacao/execucoes',
    headers: auth(),
    payload: {
      nome: 'Homologação Inconclusiva 3.6.0',
      modalidade: 'personalizado',
      cenarios: [cenarioAlvo],
      conjuntoVersaoId: conjuntoV3Id,
      limiteTurnos: 2,
      repeticoes: 1,
      orcamentoMaximo: 10,
      maxChamadas: 20,
    },
  });
  assert.equal(inicio.statusCode, 202, inicio.body);
  const execucaoId = inicio.json().execucao.id as string;

  const concluida = await esperarExecucaoTerminar(execucaoId);
  assert.equal(violacoesContrato.length, 0, violacoesContrato.join('; '));
  const resultadoInconclusivo = concluida.resultados[0];
  assert.equal(resultadoInconclusivo.status, 'inconclusivo');
  assert.ok(resultadoInconclusivo.motivo_inconclusao, 'Deve registrar causa exata da inconclusão');
  assert.match(String(resultadoInconclusivo.motivo_inconclusao), /auditor_resposta_incompleta|max_output_tokens/i);
  assert.equal(resultadoInconclusivo.classificacao_falha, 'auditor');
  assert.equal(resultadoInconclusivo.auditoria_versao, 1);
  const conversaOriginal = JSON.stringify(resultadoInconclusivo.conversa);

  // Reprocessa SOMENTE a auditoria agora com mock normal -> preserva conversa e cria v2
  modoMock = 'normal';
  const chamadasAntesReproc = chamadasMock.length;
  const reproc = await app.inject({
    method: 'POST',
    url: `/api/v1/homologacao/resultados/${resultadoInconclusivo.id}/reprocessar-auditoria`,
    headers: auth(),
  });
  assert.equal(reproc.statusCode, 200, reproc.body);

  const novasChamadas = chamadasMock.slice(chamadasAntesReproc);
  assert.equal(novasChamadas.length, 1, 'Reprocessar auditoria deve fazer somente 1 chamada de auditor');
  assert.equal(novasChamadas[0]?.papel, 'auditor');
  assert.equal(reproc.json().auditoriaVersao, 2);
  assert.equal(reproc.json().resultado.status, 'aprovado');
  assert.equal(JSON.stringify(reproc.json().resultado.conversa), conversaOriginal);

  // Histórico versionado de auditorias preservando v1 e v2
  const histAud = await app.inject({
    method: 'GET',
    url: `/api/v1/homologacao/resultados/${resultadoInconclusivo.id}/auditorias`,
    headers: auth(),
  });
  assert.equal(histAud.statusCode, 200, histAud.body);
  assert.equal(histAud.json().auditoriaVersaoAtual, 2);
  assert.ok(histAud.json().auditorias.length >= 2);

  // Reexecução direcionada (modo cenario) preserva execução original
  const reexec = await app.inject({
    method: 'POST',
    url: `/api/v1/homologacao/execucoes/${execucaoId}/reexecutar`,
    headers: auth(),
    payload: {
      modo: 'cenario',
      cenarios: [cenarioAlvo],
    },
  });
  assert.equal(reexec.statusCode, 202, reexec.body);
  const novaExecucaoId = reexec.json().execucao.id as string;
  assert.notEqual(novaExecucaoId, execucaoId);
  const novaConcluida = await esperarExecucaoTerminar(novaExecucaoId);
  assert.equal(novaConcluida.execucao.status, 'concluida');
  assert.equal(novaConcluida.execucao.execucao_origem_id, execucaoId);
});

test('3.6.0 [23b]: interrupção automática diante de erro sistêmico não recuperável (HTTP 401)', async () => {
  chamadasMock.length = 0;
  modoMock = 'erro_401';

  const inicio = await app.inject({
    method: 'POST',
    url: '/api/v1/homologacao/execucoes',
    headers: auth(),
    payload: {
      nome: 'Homologação Erro Sistêmico 401',
      modalidade: 'personalizado',
      cenarios: [CENARIOS_V3_5[0]!.id, CENARIOS_V3_5[1]!.id, CENARIOS_V3_5[2]!.id],
      conjuntoVersaoId: conjuntoV3Id,
      limiteTurnos: 2,
      repeticoes: 1,
      orcamentoMaximo: 10,
      maxChamadas: 12,
    },
  });
  assert.equal(inicio.statusCode, 202, inicio.body);
  const execucaoId = inicio.json().execucao.id as string;

  const interrompida = await esperarExecucaoTerminar(execucaoId);
  assert.equal(interrompida.execucao.resumo.interrompidaPorErroSistemico, true);
  assert.match(String(interrompida.execucao.resumo.motivoInterrupcao), /AUTENTICACAO|401|recusada/i);
  // Demais cenários não devem ter sido desperdiçados (devem estar como nao_executado ou apenas 1 com erro_infraestrutura)
  const errosInfra = (interrompida.resultados as Array<{ status: string }>)
    .filter((r) => r.status === 'erro_infraestrutura').length;
  assert.equal(errosInfra, 1, 'Deve interromper logo no primeiro erro sistêmico sem insistir nos demais');
  modoMock = 'normal';
});
