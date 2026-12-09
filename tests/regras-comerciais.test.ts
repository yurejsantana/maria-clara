import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import {
  classificarFaturamento,
  compararClassificacao,
  decidirIntencao,
  montarContextoIA,
  normalizarIntencao,
  normalizarTelefone,
  sanitizarFatosIA,
  validarTerritorio,
  validarTransicao,
} from '@maria-clara/core';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');
let token: string;

const CRATO = { codigoIbge: 2304202, nome: 'Crato', uf: 'CE' };
const FORTALEZA = { codigoIbge: 2304400, nome: 'Fortaleza', uf: 'CE' };
const BOM_JESUS_CE = { codigoIbge: 2302503, nome: 'Bom Jesus', uf: 'CE' };
const BOM_JESUS_RN = { codigoIbge: 2401701, nome: 'Bom Jesus', uf: 'RN' };

function auth() {
  return { authorization: `Bearer ${token}` };
}

async function criarLead(payload: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/comercial/leads',
    headers: auth(),
    payload: { telefone: `88 9${Date.now()}${Math.floor(Math.random() * 10_000)}`, tipoCliente: 'novo', ...payload },
  });
}

before(async () => {
  await prepararBanco();
  db = await import('@maria-clara/db');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();
  const sessao = await app.inject({
    method: 'POST', url: '/api/v1/auth/login',
    payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
  });
  token = sessao.json().token as string;
});

after(async () => {
  await app?.close();
  await db?.fecharPool();
});

test('classificação: limite, projeção, ausência, faixa ambígua e contradição', () => {
  assert.equal(classificarFaturamento({ faturamentoInformado: 9_999.99 }).perfil, 'ton');
  assert.equal(classificarFaturamento({ faturamentoInformado: 10_000 }).perfil, 'stone');
  assert.equal(classificarFaturamento({ faturamentoInformado: 12_000 }, 15_000).perfil, 'ton');

  const projetado = classificarFaturamento({ negocioEmOperacao: false, faturamentoProjetado: 12_000 });
  assert.equal(projetado.perfil, 'stone');
  assert.equal(projetado.fonteFaturamento, 'projetado');
  assert.equal(classificarFaturamento({ negocioEmOperacao: false, faturamentoInformado: 5_000, faturamentoProjetado: 15_000 }).perfil, 'stone');

  const ausente = classificarFaturamento({ negocioEmOperacao: true });
  assert.equal(ausente.perfil, 'indefinido');
  assert.equal(ausente.status, 'em_qualificacao');
  assert.equal(ausente.podeApresentarOferta, false);
  assert.ok(ausente.camposFaltantes.includes('faturamento'));

  const projetadoAusente = classificarFaturamento({ negocioEmOperacao: false });
  assert.equal(projetadoAusente.motivo, 'projetado_ausente');
  const semProjecaoComInformado = classificarFaturamento({ negocioEmOperacao: false, faturamentoInformado: 20_000 });
  assert.equal(semProjecaoComInformado.perfil, 'indefinido');
  assert.equal(semProjecaoComInformado.status, 'em_qualificacao');
  assert.equal(semProjecaoComInformado.motivo, 'projetado_ausente');
  assert.equal(semProjecaoComInformado.podeApresentarOferta, false);

  const ambigua = classificarFaturamento({ faturamentoMin: 8_000, faturamentoMax: 12_000 });
  assert.equal(ambigua.perfil, 'indefinido');
  assert.equal(ambigua.motivo, 'faixa_ambigua');

  const contraditoria = classificarFaturamento({ faturamentoInformado: 5_000, faturamentoMin: 8_000 });
  assert.equal(contraditoria.perfil, 'indefinido');
  assert.equal(contraditoria.contraditorio, true);
  assert.equal(contraditoria.podeApresentarOferta, false);

  const comparacao = compararClassificacao('ton', 'stone', true);
  assert.equal(comparacao.reclassificado, true);
  assert.equal(comparacao.exigeJustificativa, true);
});

test('território distingue dentro, fora, desconhecido e homônimo', () => {
  const missaoVelha = { codigoIbge: 2308104, nome: 'Missão Velha', uf: 'CE' };
  assert.equal(validarTerritorio('Missão Velha', [missaoVelha], [missaoVelha.codigoIbge], { uf: 'CE' }).resultado, 'dentro');
  assert.equal(validarTerritorio('missao velha - CE', [missaoVelha], [missaoVelha.codigoIbge], { uf: 'CE' }).resultado, 'dentro');

  assert.equal(normalizarTelefone('(88) 99999-0000'), '5588999990000');
  assert.equal(normalizarTelefone('5588999990000'), '5588999990000');

  const dentro = validarTerritorio('Crato - CE', [CRATO], [CRATO.codigoIbge], { uf: 'CE' });
  assert.equal(dentro.resultado, 'dentro');
  assert.equal(dentro.podeCriarOportunidadeStone, true);

  const fora = validarTerritorio('Fortaleza', [FORTALEZA], [CRATO.codigoIbge], { uf: 'CE' });
  assert.equal(fora.resultado, 'fora');
  assert.equal(fora.perfil, 'ton');
  assert.equal(fora.podeCriarOportunidadeStone, false);

  const desconhecida = validarTerritorio('Cidade Inventada', [], [CRATO.codigoIbge], { uf: 'CE' });
  assert.equal(desconhecida.resultado, 'desconhecido');
  assert.equal(desconhecida.exigeEsclarecimento, true);
  assert.equal(desconhecida.podeCriarOportunidadeStone, false);

  const homonimo = validarTerritorio('Bom Jesus', [BOM_JESUS_CE, BOM_JESUS_RN], [CRATO.codigoIbge]);
  assert.equal(homonimo.resultado, 'desconhecido');
  assert.equal(homonimo.motivo, 'municipio_ambiguo');
  assert.deepEqual(homonimo.camposFaltantes, ['uf']);

  const homonimoComUf = validarTerritorio('Bom Jesus', [BOM_JESUS_CE, BOM_JESUS_RN], [CRATO.codigoIbge], { uf: 'RN' });
  assert.equal(homonimoComUf.resultado, 'fora');
  assert.equal(homonimoComUf.municipio?.codigoIbge, BOM_JESUS_RN.codigoIbge);
});

test('intenções: cliente existente não é descartado e não comercial não gera funil', () => {
  assert.equal(normalizarIntencao('contratar'), 'nova_contratacao');
  assert.equal(normalizarIntencao('contratação adicional'), 'contratacao_adicional');

  const suporte = decidirIntencao({ tipoCliente: 'cliente_stone', intencao: 'suporte', marcaInteresse: 'stone' });
  assert.equal(suporte.rota, 'intervencao_humana');
  assert.equal(suporte.podeCriarOportunidade, false);
  assert.equal(suporte.podeCriarFollowupVendas, false);

  const canal = decidirIntencao({
    tipoCliente: 'cliente_stone', intencao: 'suporte', marcaInteresse: 'stone',
    canais: [{ id: 'c1', marca: 'stone', tipo: 'suporte', rotulo: 'Suporte', telefone: '123', url: null, validadoEm: '2026-01-01', ativo: true }],
  });
  assert.equal(canal.rota, 'canal_oficial');
  assert.equal(canal.canal?.id, 'c1');
  assert.equal(canal.podeCriarOportunidade, false);

  const adicional = decidirIntencao({
    tipoCliente: 'cliente_ton', intencao: 'contratacao_adicional', marcaInteresse: 'ton',
  });
  assert.equal(adicional.rota, 'funil_comercial');
  assert.equal(adicional.podeCriarFollowupVendas, true);

  const novo = decidirIntencao({ tipoCliente: 'novo', intencao: 'nova_contratacao', marcaInteresse: 'stone' });
  assert.equal(novo.rota, 'funil_comercial');
  assert.equal(novo.exigeTerritorio, true);

  const recrutamento = decidirIntencao({ tipoCliente: 'novo', intencao: 'recrutamento' });
  assert.equal(recrutamento.rota, 'banco_curriculos');
  assert.equal(recrutamento.podeCriarFollowupVendas, false);
});

test('funis validam transições e exigem motivo para perda e encerramento', () => {
  assert.equal(validarTransicao('ton', 'novo', 'em_qualificacao').permitida, true);
  assert.equal(validarTransicao('ton', 'novo', 'vendido').permitida, false);
  assert.equal(validarTransicao('ton', 'em_negociacao', 'aguardando_pagamento').permitida, true);
  assert.equal(validarTransicao('ton', 'aguardando_pagamento', 'vendido').permitida, true);
  assert.equal(validarTransicao('ton', 'vendido', 'em_negociacao').permitida, false);
  assert.equal(validarTransicao('ton', 'novo', 'perdido').exigeMotivo, true);

  assert.equal(validarTransicao('stone', 'novo', 'em_qualificacao').permitida, true);
  assert.equal(validarTransicao('stone', 'novo', 'fora_do_territorio').permitida, true);
  assert.equal(validarTransicao('stone', 'qualificado', 'aguardando_comercial', { territorioDentro: true }).criaOportunidadeStone, true);
  assert.equal(validarTransicao('stone', 'qualificado', 'aguardando_comercial', { territorioDentro: false }).permitida, true);
  assert.equal(validarTransicao('stone', 'fora_do_territorio', 'qualificado').permitida, false);
});

test('contrato da IA ignora decisões indevidas e inclui restrições', () => {
  const sanitizado = sanitizarFatosIA({ cidade: 'Crato', perfil: 'stone', estagio: 'vendido', canal: '123' });
  assert.equal(sanitizado.fatos.cidade, 'Crato');
  assert.deepEqual(sanitizado.camposIgnorados.sort(), ['canal', 'estagio', 'perfil']);

  const contexto = montarContextoIA({
    fatos: { cidade: 'Crato' },
    classificacao: classificarFaturamento({ faturamentoInformado: 5_000 }),
    territorio: validarTerritorio('Crato', [CRATO], [CRATO.codigoIbge], { uf: 'CE' }),
    intencao: decidirIntencao({ tipoCliente: 'novo', intencao: 'nova_contratacao' }),
    funil: 'ton',
    estagioAtual: 'novo',
    proximaAcaoPermitida: 'abrir_conversa',
  });
  assert.ok(contexto.restricoes.includes('não_classificar_por_conta_propria'));
  assert.ok(contexto.camposFaltantes.includes('faturamento'));
});

test('API avalia e persiste lead Stone dentro do território com oportunidade única', async () => {
  const resposta = await criarLead({
    telefone: `88999${Date.now()}`,
    nome: 'Cliente Stone',
    cidade: 'Crato',
    uf: 'CE',
    negocioEmOperacao: true,
    faturamentoInformado: 12_000,
    intencao: 'nova_contratacao',
    marcaInteresse: 'stone',
  });
  assert.equal(resposta.statusCode, 201, resposta.body);
  const corpo = resposta.json();
  assert.equal(corpo.lead.perfil, 'stone');
  assert.equal(corpo.avaliacao.classificacao.status, 'definido');
  assert.equal(corpo.avaliacao.territorio.resultado, 'dentro');
  assert.equal(corpo.avaliacao.podeApresentarOferta, true);
  assert.equal(corpo.oportunidadeStone.criada, true);

  const leadId = corpo.lead.id as string;
  const segunda = await criarLead({
    telefone: corpo.lead.telefone,
    cidade: 'Crato', uf: 'CE', negocioEmOperacao: true,
    faturamentoInformado: 13_000, intencao: 'nova_contratacao', marcaInteresse: 'stone',
  });
  assert.equal(segunda.statusCode, 201, segunda.body);
  const oportunidades = await db.query<{ total: string }>(
    'select count(*)::text as total from oportunidades_stone where lead_id = $1', [leadId],
  );
  assert.equal(oportunidades.rows[0]?.total, '1');

  const transicoes = await app.inject({
    method: 'POST', url: `/api/v1/comercial/leads/${leadId}/transicoes`,
    headers: auth(), payload: { para: 'em_qualificacao', motivo: 'primeira resposta' },
  });
  assert.equal(transicoes.statusCode, 200, transicoes.body);
  assert.equal(transicoes.json().lead.estagio_stone, 'em_qualificacao');
});

test('API mantém Stone fora do território sem oportunidade', async () => {
  const resposta = await criarLead({
    telefone: `88777${Date.now()}`,
    cidade: 'Fortaleza', uf: 'CE', negocioEmOperacao: true,
    faturamentoInformado: 20_000, intencao: 'nova_contratacao', marcaInteresse: 'stone',
  });
  assert.equal(resposta.statusCode, 201, resposta.body);
  const corpo = resposta.json();
  assert.equal(corpo.lead.perfil, 'stone');
  assert.equal(corpo.avaliacao.territorio.resultado, 'fora');
  assert.equal(corpo.lead.estagio_stone, 'fora_do_territorio');
  assert.equal(corpo.avaliacao.podeCriarOportunidadeStone, false);
  assert.equal(corpo.oportunidadeStone, null);
  const oportunidades = await db.query<{ total: string }>(
    'select count(*)::text as total from oportunidades_stone where lead_id = $1', [corpo.lead.id],
  );
  assert.equal(oportunidades.rows[0]?.total, '0');
});

test('API não cria funil nem oportunidade para suporte exclusivo', async () => {
  const resposta = await criarLead({
    telefone: `88666${Date.now()}`,
    cidade: 'Crato', uf: 'CE', faturamentoInformado: 20_000,
    tipoCliente: 'cliente_stone', intencao: 'suporte', marcaInteresse: 'stone',
  });
  assert.equal(resposta.statusCode, 201, resposta.body);
  const corpo = resposta.json();
  assert.equal(corpo.avaliacao.intencao.rota, 'intervencao_humana');
  assert.equal(corpo.avaliacao.funil, null);
  assert.equal(corpo.oportunidadeStone, null);
  assert.equal(corpo.lead.estagio_stone, null);
});

test('reclassificação preserva histórico, exige justificativa manual e cancela ações', async () => {
  const telefone = `88555${Date.now()}`;
  const primeira = await criarLead({
    telefone, cidade: 'Crato', uf: 'CE', negocioEmOperacao: true,
    faturamentoInformado: 8_000, intencao: 'nova_contratacao', marcaInteresse: 'ton',
  });
  assert.equal(primeira.statusCode, 201, primeira.body);
  const leadId = primeira.json().lead.id as string;

  await db.comercialRepo.criarAcaoPendente(leadId, 'followup', 'retomar_qualificacao');

  const semJustificativa = await app.inject({
    method: 'POST', url: '/api/v1/comercial/leads', headers: auth(),
    payload: {
      telefone, cidade: 'Crato', uf: 'CE', negocioEmOperacao: true,
      faturamentoInformado: 15_000, intencao: 'nova_contratacao', marcaInteresse: 'stone',
      manual: true,
    },
  });
  assert.equal(semJustificativa.statusCode, 422);

  const reclassificada = await app.inject({
    method: 'POST', url: '/api/v1/comercial/leads', headers: auth(),
    payload: {
      telefone, cidade: 'Crato', uf: 'CE', negocioEmOperacao: true,
      faturamentoInformado: 15_000, intencao: 'nova_contratacao', marcaInteresse: 'stone',
      manual: true, justificativa: 'Faturamento atualizado pelo cliente',
    },
  });
  assert.equal(reclassificada.statusCode, 201, reclassificada.body);
  assert.equal(reclassificada.json().reclassificado, true);
  assert.equal(reclassificada.json().lead.perfil, 'stone');

  const voltaTon = await app.inject({
    method: 'POST', url: '/api/v1/comercial/leads', headers: auth(),
    payload: {
      telefone, cidade: 'Crato', uf: 'CE', negocioEmOperacao: true,
      faturamentoInformado: 8_000, intencao: 'nova_contratacao', marcaInteresse: 'ton',
      manual: true, justificativa: 'Cliente corrigiu o faturamento',
    },
  });
  assert.equal(voltaTon.statusCode, 201, voltaTon.body);
  assert.equal(voltaTon.json().lead.perfil, 'ton');
  const oportunidadeCancelada = await db.query<{ status: string }>(
    'select status from oportunidades_stone where lead_id = $1', [leadId],
  );
  assert.equal(oportunidadeCancelada.rows[0]?.status, 'perdida');

  const detalhe = await app.inject({
    method: 'GET', url: `/api/v1/comercial/leads/${leadId}`, headers: auth(),
  });
  assert.equal(detalhe.statusCode, 200);
  assert.ok(detalhe.json().historico.classificacoes.length >= 2);
  assert.ok(detalhe.json().historico.transicoes.some((item: { funil: string }) => item.funil === 'stone'));

  const acoes = await db.query<{ status: string }>(
    'select status from acoes_comerciais_pendentes where lead_id = $1', [leadId],
  );
  assert.equal(acoes.rows[0]?.status, 'cancelada');
});

test('transições proibidas são rejeitadas pela API', async () => {
  const resposta = await criarLead({
    telefone: `88444${Date.now()}`, cidade: 'Crato', uf: 'CE',
    faturamentoInformado: 8_000, intencao: 'nova_contratacao', marcaInteresse: 'ton',
  });
  const leadId = resposta.json().lead.id as string;
  const proibida = await app.inject({
    method: 'POST', url: `/api/v1/comercial/leads/${leadId}/transicoes`,
    headers: auth(), payload: { para: 'vendido' },
  });
  assert.equal(proibida.statusCode, 422);
  assert.equal(proibida.json().title, 'Transição não permitida');
});

test('snapshot de taxa é idempotente e preserva os dados usados', async () => {
  const taxa = await db.query<{ id: string }>(
    `insert into taxas (plano, bandeira, prazo, modalidade, parcelas, periodo, percentual, fonte, estado)
     values ('teste_snapshot_${Date.now()}', 'visa_mastercard', 'na_hora', 'debito', 1, 'promocional', 1.99, 'teste', 'publicado')
     returning id`,
  );
  const taxaId = taxa.rows[0]!.id;
  const primeiro = await app.inject({
    method: 'POST', url: `/api/v1/comercial/taxas/${taxaId}/snapshots`, headers: auth(), payload: {},
  });
  assert.equal(primeiro.statusCode, 201, primeiro.body);
  const segundo = await app.inject({
    method: 'POST', url: `/api/v1/comercial/taxas/${taxaId}/snapshots`, headers: auth(), payload: {},
  });
  assert.equal(segundo.statusCode, 201, segundo.body);
  assert.equal(primeiro.json().id, segundo.json().id);
  const snapshot = await db.query<{ dados: { percentual: string } }>(
    'select dados from taxas_snapshots where id = $1', [primeiro.json().id],
  );
  assert.equal(snapshot.rows[0]?.dados.percentual, '1.99');
});
