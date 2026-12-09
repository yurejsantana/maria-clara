import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PoolClient } from 'pg';
import { ADMIN_EMAIL, ADMIN_SENHA, prepararBanco } from './helpers';

let app: FastifyInstance;
let db: typeof import('@maria-clara/db');
let core: typeof import('@maria-clara/core');
let token: string;
let produtoId: string;
let condicaoId: string;
let client: PoolClient;

const CPF = '52998224725';
const authUserId = randomUUID();

function dadosSessao(nome: string) {
  return {
    nome: `${nome} ${randomUUID()}`,
    promptVersaoId: null,
    criadoPor: null,
    modo: 'simulado' as const,
    modelo: null,
    promptRascunho: null,
  };
}

async function novaSessao(nome = 'pedido') {
  return db.inteligenciaRepo.criarSessao(dadosSessao(nome));
}

async function novoPedido(sessao?: Awaited<ReturnType<typeof novaSessao>>, cpf = CPF) {
  const atual = sessao ?? await novaSessao();
  return db.pedidosRepo.criarPedidoDireto({
    leadId: atual.lead_id,
    sessaoId: atual.id,
    produtoId,
    condicaoId,
    nomeCompleto: 'Cliente de Teste',
    cpf,
    cep: '63100-000',
    endereco: 'Rua das Flores, 123, Crato',
    referencia: 'proximo à praça',
    parcelas: 12,
    meio: 'pix',
    valorTabela: 190.4,
    prazoMinDias: 1,
    prazoMaxDias: 5,
    freteGratis: true,
    reservaMinutos: 30,
    simulado: true,
  });
}

async function limparPedidos(): Promise<void> {
  await db.query('delete from eventos_comerciais');
  await db.query('delete from pagamentos_pedido');
  await db.query('delete from encaminhamentos');
  await db.query('delete from reservas_estoque');
  await db.query('delete from pedidos_diretos');
  await db.query('update estoque_produtos set quantidade = 20, reservado = 0 where produto_id = $1', [produtoId]);
}

before(async () => {
  await prepararBanco({ reset: true });
  db = await import('@maria-clara/db');
  core = await import('@maria-clara/core');
  const { buildApp } = await import('../apps/api/src/app');
  app = await buildApp();
  const login = await app.inject({
    method: 'POST', url: '/api/v1/auth/login', payload: { email: ADMIN_EMAIL, senha: ADMIN_SENHA },
  });
  token = login.json().token;
  const produto = (await db.produtosRepo.listar(false)).find((item) => item.codigo === 't3_smart')!;
  produtoId = produto.id;
  const condicao = await db.v3Repo.salvarCondicaoFluxo({
    codigo: 'ton_pronta_entrega', produtoId, valorTabela: 190.4,
    descontoPercentual: 0, parcelasMax: 12, jurosPercentual: 0, freteGratis: true,
    prazoMinDias: 1, prazoMaxDias: 5,
    linkContratacao: 'https://ton.com.br/checkout/pronta-entrega-teste',
    linkCartao: 'https://ton.com.br/checkout/pronta-entrega-teste',
    pixChaveMascarada: '***1234', pixBeneficiario: 'Operação de teste',
    territorio: ['crato', 'barbalha', 'jardim', 'porteiras', 'missao velha'],
    aplicativos: {}, canais: {}, simulacao: true, vigenciaInicio: '2020-01-01',
    vigenciaFim: null, publicada: true, criadoPor: null,
  });
  condicaoId = condicao.id;
  await db.v3Repo.definirEstoque(produtoId, 20);
  client = await db.getPool().connect();
});

after(async () => {
  if (client) {
    await client.query('reset role');
    await client.query('delete from perfis where auth_user_id = $1', [authUserId]);
    await client.query('delete from auth.users where id = $1', [authUserId]);
    client.release();
  }
  await app?.close();
  await db?.fecharPool();
});

test('máquina de estados impede pular etapas', () => {
  assert.equal(core.validarTransicaoPedido('rascunho', 'dados_confirmados').permitida, true);
  assert.equal(core.validarTransicaoPedido('rascunho', 'pago_confirmado').permitida, false);
  assert.equal(core.validarTransicaoPedido('dados_confirmados', 'encaminhado_logistica').permitida, false);
  assert.equal(core.validarTransicaoPedido('pago_confirmado', 'encaminhado_logistica').permitida, true);
  assert.deepEqual(core.validarDadosPedido({
    produto: 't3_smart', nomeCompleto: 'Ana', cpf: '111.111.111-11', cep: '1',
    endereco: 'curto', parcelas: 13, meio: 'pix',
  }), ['nome_incompleto', 'cpf_invalido', 'cep_invalido', 'endereco_incompleto', 'parcelas_invalidas']);
});

test('CPF é persistido apenas como hash e máscara', async () => {
  const { pedido } = await novoPedido();
  assert.equal(pedido.cpf_hash.length, 64);
  assert.notEqual(pedido.cpf_hash, CPF);
  assert.equal(pedido.cpf_mascarado, '***.982.247-**');
  assert.ok(!JSON.stringify(pedido).includes(CPF));
});

test('pedido direto é idempotente e não duplica reserva', async () => {
  await limparPedidos();
  const sessao = await novaSessao('idempotencia');
  const primeiro = await novoPedido(sessao);
  const segundo = await novoPedido(sessao);
  assert.equal(primeiro.criado, true);
  assert.equal(segundo.criado, false);
  assert.equal(segundo.pedido.id, primeiro.pedido.id);
  const estoque = await db.v3Repo.obterEstoque(produtoId);
  assert.equal(estoque.reservado, 1);
});

test('concorrência não deixa estoque negativo', async () => {
  await limparPedidos();
  await db.v3Repo.definirEstoque(produtoId, 1);
  const sessoes = await Promise.all(Array.from({ length: 5 }, (_, indice) => novaSessao(`concorrencia ${indice}`)));
  const resultados = await Promise.allSettled(sessoes.map((sessao) => novoPedido(sessao)));
  const sucessos = resultados.filter((item) => item.status === 'fulfilled');
  const falhas = resultados.filter((item) => item.status === 'rejected');
  assert.equal(sucessos.length, 1);
  assert.equal(falhas.length, 4);
  const estoque = await db.v3Repo.obterEstoque(produtoId);
  assert.equal(estoque.quantidade, 1);
  assert.equal(estoque.reservado, 1);
  assert.equal(estoque.disponivel, 0);
  await db.v3Repo.definirEstoque(produtoId, 20);
});

test('reserva expirada é liberada e o pedido é cancelado', async () => {
  await limparPedidos();
  const { pedido } = await novoPedido();
  await db.query(`update reservas_estoque set expira_em = now() - interval '1 minute' where pedido_id = $1`, [pedido.id]);
  const expiradas = await db.pedidosRepo.expirarReservas();
  assert.ok(expiradas >= 1);
  const atual = (await db.pedidosRepo.listarPedidos(10)).find((item) => item.id === pedido.id)!;
  assert.equal(atual.status, 'cancelado');
  const reserva = await db.query<{ status: string }>('select status from reservas_estoque where pedido_id = $1', [pedido.id]);
  assert.equal(reserva.rows[0]?.status, 'expirada');
  const estoque = await db.v3Repo.obterEstoque(produtoId);
  assert.equal(estoque.reservado, 0);
});

test('comprovante não confirma pagamento e logística exige confirmação', async () => {
  await limparPedidos();
  const { pedido } = await novoPedido();
  await db.pedidosRepo.confirmarDadosPedido(pedido.id, true);
  await db.pedidosRepo.obterInstrucaoPagamento(pedido.id, 'pix');
  const comprovante = await db.pedidosRepo.registrarComprovante(pedido.id, 'comprovante-teste-123');
  assert.equal(comprovante.pedido.status, 'comprovante_recebido');
  assert.equal(comprovante.pedido.pagamento_confirmado_em, null);
  await assert.rejects(
    () => db.pedidosRepo.encaminharLogistica(pedido.id),
    /LOGISTICA_EXIGE_PAGAMENTO_CONFIRMADO/,
  );
  const pago = await db.pedidosRepo.confirmarPagamento(pedido.id, null);
  assert.equal(pago.status, 'pago_confirmado');
  const logistica = await db.pedidosRepo.encaminharLogistica(pedido.id);
  assert.equal(logistica.pedido.status, 'encaminhado_logistica');
  assert.equal(logistica.criado, true);
  const repetida = await db.pedidosRepo.encaminharLogistica(pedido.id);
  assert.equal(repetida.criado, false);
  assert.equal(repetida.encaminhamentoId, logistica.encaminhamentoId);
});

test('cadência de follow-up respeita horário comercial e pausas', () => {
  const grade = {
    seg: { abre: '08:00', fecha: '18:00' }, ter: { abre: '08:00', fecha: '18:00' },
    qua: { abre: '08:00', fecha: '18:00' }, qui: { abre: '08:00', fecha: '18:00' },
    sex: { abre: '08:00', fecha: '18:00' }, sab: { abre: '08:00', fecha: '12:00' }, dom: null,
  };
  const agenda = core.agendaFollowup(new Date('2026-12-09T12:00:00-03:00'), 'America/Fortaleza', grade);
  assert.equal(agenda.length, 5);
  assert.ok(agenda[0]!.getTime() > new Date('2026-12-09T12:00:00-03:00').getTime());
  assert.equal(core.devePausarFollowup({ respondeu: true }), 'resposta_do_cliente');
  assert.equal(core.devePausarFollowup({ optOut: true }), 'opt_out');
  assert.equal(core.devePausarFollowup({ comprovantePendente: true }), 'comprovante_pendente');
  assert.equal(core.devePausarFollowup({}), null);
  assert.equal(core.GRADE_COMERCIAL_PADRAO.sab, null);
  assert.equal(core.GRADE_COMERCIAL_PADRAO.dom, null);
  assert.deepEqual(core.GRADE_COMERCIAL_PADRAO.sex, { abre: '08:00', fecha: '18:00' });
  const segunda = core.proximoHorarioComercial(
    new Date('2026-12-12T10:00:00-03:00'), 'America/Fortaleza', core.GRADE_COMERCIAL_PADRAO,
  );
  assert.equal(segunda.toISOString(), '2026-12-14T11:00:00.000Z');
});

test('rotas administrativas exigem autenticação e confirmam pagamento com auditoria', async () => {
  await limparPedidos();
  const semToken = await app.inject({ method: 'GET', url: '/api/v1/comercial/v3/pedidos' });
  assert.equal(semToken.statusCode, 401);
  const listagem = await app.inject({
    method: 'GET', url: '/api/v1/comercial/v3/pedidos', headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(listagem.statusCode, 200);
  assert.ok(Array.isArray(listagem.json().pedidos));
  assert.ok(!listagem.body.includes(CPF));

  const { pedido } = await novoPedido();
  await db.pedidosRepo.confirmarDadosPedido(pedido.id, true);
  await db.pedidosRepo.obterInstrucaoPagamento(pedido.id, 'pix');
  const confirmacao = await app.inject({
    method: 'POST', url: `/api/v1/comercial/v3/pedidos/${pedido.id}/pagamento/confirmar`,
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(confirmacao.statusCode, 200, confirmacao.body);
  assert.equal(confirmacao.json().pedido.status, 'pago_confirmado');
  const auditoria = await db.query<{ total: string }>(
    `select count(*)::text as total from logs_auditoria where acao = 'pedido.pagamento_confirmado' and entidade_id = $1`,
    [pedido.id],
  );
  assert.equal(Number(auditoria.rows[0]?.total), 1);
});

test('RLS restringe pedidos a equipe autenticada e bloqueia escrita', async () => {
  await limparPedidos();
  await novoPedido();
  await client.query('insert into auth.users (id, email) values ($1, $2)', [authUserId, `rls.${authUserId}@teste.local`]);
  await client.query(
    `insert into perfis (nome, email, papel, ativo, auth_user_id) values ('Perfil Pedidos', $1, 'admin', true, $2)`,
    [`rls.${authUserId}@teste.local`, authUserId],
  );
  await client.query('set role authenticated');
  await client.query(`select set_config('request.jwt.claim.sub', '', false)`);
  const semPerfil = await client.query<{ total: string }>('select count(*)::text as total from pedidos_diretos');
  assert.equal(Number(semPerfil.rows[0]?.total), 0);
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [authUserId]);
  const comPerfil = await client.query<{ total: string }>('select count(*)::text as total from pedidos_diretos');
  assert.ok(Number(comPerfil.rows[0]?.total) >= 1);
  await assert.rejects(
    () => client.query(`insert into pedidos_diretos (lead_id, produto_id, nome_completo, cpf_hash, cpf_mascarado, valor_tabela, total, meio_pagamento, idempotency_key) values (gen_random_uuid(), gen_random_uuid(), 'x', 'x', '***.***.***-**', 0, 0, 'pix', 'x')`),
    (erro: { code?: string }) => erro.code === '42501',
  );
  await client.query('reset role');
});
