import { createHash } from 'node:crypto';
import {
  mascararCpf,
  validarDadosPedido,
  validarTransicaoPedido,
  type StatusPedido,
} from '@maria-clara/core';
import { query, withTransaction } from '../client';
import { registrarEventoComercial } from './v3';

export interface PedidoRow {
  id: string;
  lead_id: string;
  sessao_teste_id: string | null;
  produto_id: string;
  condicao_id: string | null;
  catalogo_condicao_versao_id?: string | null;
  snapshot_condicao?: Record<string, unknown> | null;
  status: StatusPedido;
  nome_completo: string;
  cpf_hash: string;
  cpf_mascarado: string;
  endereco: Record<string, unknown>;
  cep: string | null;
  referencia: string | null;
  valor_tabela: string;
  desconto_percentual: string;
  parcelas: number;
  total: string;
  frete: string;
  prazo_min_dias: number | null;
  prazo_max_dias: number | null;
  meio_pagamento: 'pix' | 'cartao';
  idempotency_key: string;
  reserva_expira_em: Date | null;
  dados_confirmados_em: Date | null;
  pagamento_confirmado_em: Date | null;
  encaminhado_em: Date | null;
  simulado: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export interface ReservaRow {
  id: string; pedido_id: string; produto_id: string; quantidade: number;
  status: 'ativa' | 'liberada' | 'consumida' | 'expirada'; expira_em: Date;
}

function hashCpf(cpf: string): string {
  const pepper = process.env.CPF_HASH_PEPPER ?? 'maria-clara-desenvolvimento-nao-usar-em-producao';
  return createHash('sha256').update(`${pepper}:${cpf.replace(/\D/g, '')}`).digest('hex');
}

function chavePedido(dados: {
  sessaoId: string; cpf: string; produtoId: string; parcelas: number; meio: string; cep: string;
}): string {
  return createHash('sha256').update(JSON.stringify({
    sessao: dados.sessaoId, cpf: hashCpf(dados.cpf), produto: dados.produtoId,
    parcelas: dados.parcelas, meio: dados.meio, cep: dados.cep.replace(/\D/g, ''),
  })).digest('hex');
}

export async function criarPedidoDireto(dados: {
  leadId: string;
  sessaoId: string;
  produtoId: string;
  condicaoId: string | null;
  catalogoCondicaoVersaoId?: string | null;
  snapshotCondicao?: Record<string, unknown> | null;
  nomeCompleto: string;
  cpf: string;
  cep: string;
  endereco: string;
  referencia: string | null;
  parcelas: number;
  meio: 'pix' | 'cartao';
  valorTabela: number;
  prazoMinDias: number | null;
  prazoMaxDias: number | null;
  freteGratis: boolean;
  reservaMinutos: number;
  simulado: boolean;
}): Promise<{ pedido: PedidoRow; reserva: ReservaRow; criado: boolean }> {
  const erros = validarDadosPedido({
    produto: dados.produtoId, nomeCompleto: dados.nomeCompleto, cpf: dados.cpf,
    cep: dados.cep, endereco: dados.endereco, referencia: dados.referencia,
    parcelas: dados.parcelas, meio: dados.meio,
  });
  if (erros.length) throw new Error(`DADOS_PEDIDO_INVALIDOS:${erros.join(',')}`);
  const chave = chavePedido({
    sessaoId: dados.sessaoId, cpf: dados.cpf, produtoId: dados.produtoId,
    parcelas: dados.parcelas, meio: dados.meio, cep: dados.cep,
  });

  return withTransaction(async (client) => {
    const existente = await client.query<PedidoRow>('select * from pedidos_diretos where idempotency_key = $1', [chave]);
    if (existente.rows[0]) {
      const reserva = await client.query<ReservaRow>('select * from reservas_estoque where pedido_id = $1', [existente.rows[0].id]);
      return { pedido: existente.rows[0], reserva: reserva.rows[0]!, criado: false };
    }

    const estoque = await client.query<{ quantidade: number; reservado: number }>(
      'select quantidade, reservado from estoque_produtos where produto_id = $1 for update',
      [dados.produtoId],
    );
    const linha = estoque.rows[0];
    if (!linha || Number(linha.quantidade) - Number(linha.reservado) < 1) {
      throw new Error('ESTOQUE_INDISPONIVEL');
    }

    const pedido = await client.query<PedidoRow>(
      `insert into pedidos_diretos (
         lead_id, sessao_teste_id, produto_id, condicao_id, catalogo_condicao_versao_id, snapshot_condicao, status, nome_completo,
         cpf_hash, cpf_mascarado, endereco, cep, referencia, valor_tabela,
         desconto_percentual, parcelas, total, frete, prazo_min_dias, prazo_max_dias,
         meio_pagamento, idempotency_key, reserva_expira_em, simulado
       ) values ($1,$2,$3,$4,$5,$6::jsonb,'rascunho',$7,$8,$9,$10::jsonb,$11,$12,$13,0,$14,$13,$15,$16,$17,$18,$19,$20,$21)
       returning *`,
      [
        dados.leadId, dados.sessaoId, dados.produtoId, dados.condicaoId,
        dados.catalogoCondicaoVersaoId ?? null,
        dados.snapshotCondicao ? JSON.stringify(dados.snapshotCondicao) : null,
        dados.nomeCompleto.slice(0, 200), hashCpf(dados.cpf), mascararCpf(dados.cpf),
        JSON.stringify({ endereco: dados.endereco.slice(0, 500), referencia: dados.referencia?.slice(0, 200) ?? null }),
        dados.cep.replace(/\D/g, '').slice(0, 8), dados.referencia?.slice(0, 200) ?? null,
        dados.valorTabela, dados.parcelas, dados.freteGratis ? 0 : 0,
        dados.prazoMinDias, dados.prazoMaxDias, dados.meio,
        chave, new Date(Date.now() + dados.reservaMinutos * 60_000), dados.simulado,
      ],
    );
    const pedidoRow = pedido.rows[0]!;
    const reserva = await client.query<ReservaRow>(
      `insert into reservas_estoque (pedido_id, produto_id, quantidade, expira_em)
       values ($1,$2,1,now() + ($3 || ' minutes')::interval) returning *`,
      [pedidoRow.id, dados.produtoId, dados.reservaMinutos],
    );
    await client.query(
      'update estoque_produtos set reservado = reservado + 1 where produto_id = $1',
      [dados.produtoId],
    );
    await registrarEventoComercial({
      leadId: dados.leadId, sessaoId: dados.sessaoId, pedidoId: pedidoRow.id,
      tipo: 'pedido_criado', dados: { simulacao: dados.simulado, meio: dados.meio },
      executor: client,
    });
    return { pedido: pedidoRow, reserva: reserva.rows[0]!, criado: true };
  });
}

async function liberarReserva(client: { query: typeof query }, pedidoId: string, status: 'liberada' | 'expirada'): Promise<void> {
  const reserva = await client.query<ReservaRow>(
    `select * from reservas_estoque where pedido_id = $1 and status = 'ativa' for update`, [pedidoId],
  );
  const row = reserva.rows[0];
  if (!row) return;
  await client.query(
    `update reservas_estoque set status = $2, liberada_em = now() where id = $1`, [row.id, status],
  );
  await client.query(
    'update estoque_produtos set reservado = greatest(0, reservado - $2) where produto_id = $1',
    [row.produto_id, row.quantidade],
  );
}

export async function confirmarDadosPedido(
  pedidoId: string,
  confirmado: boolean,
  reservaMinutos = 30,
): Promise<PedidoRow> {
  return withTransaction(async (client) => {
    const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [pedidoId]);
    const pedido = atual.rows[0];
    if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO');
    if (!confirmado) {
      const transicao = validarTransicaoPedido(pedido.status, 'cancelado');
      if (!transicao.permitida) throw new Error(`TRANSICAO_INVALIDA:${transicao.motivo}`);
      await liberarReserva(client, pedidoId, 'liberada');
      const { rows } = await client.query<PedidoRow>(
        `update pedidos_diretos set status = 'cancelado', atualizado_em = now() where id = $1 returning *`, [pedidoId],
      );
      return rows[0]!;
    }
    const transicao = validarTransicaoPedido(pedido.status, 'dados_confirmados');
    if (!transicao.permitida) throw new Error(`TRANSICAO_INVALIDA:${transicao.motivo}`);
    await client.query(
      `update reservas_estoque set expira_em = now() + ($2 || ' minutes')::interval
       where pedido_id = $1 and status = 'ativa'`, [pedidoId, reservaMinutos],
    );
    const { rows } = await client.query<PedidoRow>(
      `update pedidos_diretos set status = 'dados_confirmados', dados_confirmados_em = now(),
         reserva_expira_em = now() + ($2 || ' minutes')::interval, atualizado_em = now()
       where id = $1 returning *`, [pedidoId, reservaMinutos],
    );
    return rows[0]!;
  });
}

export async function obterInstrucaoPagamento(pedidoId: string, meio: 'pix' | 'cartao'): Promise<{
  pedido: PedidoRow; instrucao: Record<string, unknown>;
}> {
  return withTransaction(async (client) => {
    const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [pedidoId]);
    const pedido = atual.rows[0];
    if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO');
    if (pedido.status === 'dados_confirmados') {
      const transicao = validarTransicaoPedido(pedido.status, 'aguardando_pagamento');
      if (!transicao.permitida) throw new Error(`TRANSICAO_INVALIDA:${transicao.motivo}`);
      await client.query(`update pedidos_diretos set status = 'aguardando_pagamento', atualizado_em = now() where id = $1`, [pedidoId]);
      pedido.status = 'aguardando_pagamento';
    }
    if (pedido.status !== 'aguardando_pagamento') throw new Error('PAGAMENTO_NAO_LIBERADO');
    if (meio !== pedido.meio_pagamento) throw new Error('MEIO_DIVERGENTE_DO_PEDIDO');
    return {
      pedido,
      instrucao: {
        meio, valor: Number(pedido.total), beneficiario: 'empresa',
        observacao: 'pagamento antecipado à empresa; não use dados pessoais de terceiros',
        simulado: pedido.simulado, efeitoExterno: false,
      },
    };
  });
}

export async function registrarComprovante(
  pedidoId: string,
  referencia: string,
): Promise<{ pedido: PedidoRow; pagamentoId: string }> {
  return withTransaction(async (client) => {
    const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [pedidoId]);
    const pedido = atual.rows[0];
    if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO');
    const transicao = validarTransicaoPedido(pedido.status, 'comprovante_recebido');
    if (!transicao.permitida) throw new Error(`TRANSICAO_INVALIDA:${transicao.motivo}`);
    const chave = `comprovante:${pedidoId}:${createHash('sha256').update(referencia).digest('hex').slice(0, 16)}`;
    const existente = await client.query<{ id: string }>('select id from pagamentos_pedido where idempotency_key = $1', [chave]);
    let pagamentoId = existente.rows[0]?.id;
    if (!pagamentoId) {
      const pagamento = await client.query<{ id: string }>(
        `insert into pagamentos_pedido (pedido_id, tipo, status, valor, referencia_hash, idempotency_key, evidencia)
         values ($1,'comprovante','comprovante',$2,$3,$4,$5::jsonb) returning id`,
        [pedidoId, Number(pedido.total), createHash('sha256').update(referencia).digest('hex'),
          chave, JSON.stringify({ referencia: referencia.slice(0, 200), simulado: pedido.simulado })],
      );
      pagamentoId = pagamento.rows[0]!.id;
    }
    const { rows } = await client.query<PedidoRow>(
      `update pedidos_diretos set status = 'comprovante_recebido', atualizado_em = now()
       where id = $1 returning *`, [pedidoId],
    );
    await registrarEventoComercial({
      leadId: pedido.lead_id, sessaoId: pedido.sessao_teste_id, pedidoId,
      tipo: 'comprovante_recebido', dados: { pagamentoId, validacaoPendente: true },
      executor: client,
    });
    return { pedido: rows[0]!, pagamentoId };
  });
}

/** Confirmação exclusiva do backoffice; nunca é exposta como ferramenta da IA. */
export async function confirmarPagamento(
  pedidoId: string,
  confirmadoPor: string | null,
  referencia = 'validacao_manual',
): Promise<PedidoRow> {
  return withTransaction(async (client) => {
    const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [pedidoId]);
    const pedido = atual.rows[0];
    if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO');
    const transicao = validarTransicaoPedido(pedido.status, 'pago_confirmado');
    if (!transicao.permitida) throw new Error(`TRANSICAO_INVALIDA:${transicao.motivo}`);
    const reserva = await client.query<ReservaRow>(
      `select * from reservas_estoque where pedido_id = $1 and status = 'ativa' for update`, [pedidoId],
    );
    if (!reserva.rows[0] || reserva.rows[0].expira_em.getTime() < Date.now()) {
      throw new Error('RESERVA_INVALIDA_OU_EXPIRADA');
    }
    await client.query(`update reservas_estoque set status = 'consumida' where id = $1`, [reserva.rows[0].id]);
    await client.query(
      `update estoque_produtos set quantidade = quantidade - $2, reservado = greatest(0, reservado - $2)
       where produto_id = $1`, [reserva.rows[0].produto_id, reserva.rows[0].quantidade],
    );
    const chave = `confirmacao:${pedidoId}`;
    await client.query(
      `insert into pagamentos_pedido (pedido_id, tipo, status, valor, referencia_hash, idempotency_key, confirmado_por, confirmado_em)
       values ($1,'confirmacao_manual','confirmado',$2,$3,$4,$5,now())
       on conflict (idempotency_key) do nothing`,
      [pedidoId, Number(pedido.total), createHash('sha256').update(referencia).digest('hex'), chave, confirmadoPor],
    );
    const { rows } = await client.query<PedidoRow>(
      `update pedidos_diretos set status = 'pago_confirmado', pagamento_confirmado_em = now(), atualizado_em = now()
       where id = $1 returning *`, [pedidoId],
    );
    await registrarEventoComercial({
      leadId: pedido.lead_id, sessaoId: pedido.sessao_teste_id, pedidoId,
      tipo: 'pagamento_confirmado', dados: { confirmadoPor, simulado: pedido.simulado },
      executor: client,
    });
    return rows[0]!;
  });
}

export async function encaminharLogistica(pedidoId: string): Promise<{ pedido: PedidoRow; encaminhamentoId: string; criado: boolean }> {
  return withTransaction(async (client) => {
    const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [pedidoId]);
    const pedido = atual.rows[0];
    if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO');
    if (pedido.status !== 'pago_confirmado' && pedido.status !== 'encaminhado_logistica') {
      throw new Error('LOGISTICA_EXIGE_PAGAMENTO_CONFIRMADO');
    }
    const chave = `logistica:${pedidoId}`;
    const existente = await client.query<{ id: string }>('select id from encaminhamentos where idempotency_key = $1', [chave]);
    let encaminhamentoId = existente.rows[0]?.id;
    const criado = !encaminhamentoId;
    if (!encaminhamentoId) {
      const encaminhamento = await client.query<{ id: string }>(
        `insert into encaminhamentos (lead_id, pedido_id, tipo, status, contexto, idempotency_key)
         values ($1,$2,'logistica','pendente',$3::jsonb,$4) returning id`,
        [pedido.lead_id, pedidoId, JSON.stringify({
          cep: pedido.cep, prazoMinDias: pedido.prazo_min_dias, prazoMaxDias: pedido.prazo_max_dias,
          simulado: pedido.simulado,
        }), chave],
      );
      encaminhamentoId = encaminhamento.rows[0]!.id;
    }
    if (pedido.status !== 'encaminhado_logistica') {
      await client.query(
        `update pedidos_diretos set status = 'encaminhado_logistica', encaminhado_em = now(), atualizado_em = now()
         where id = $1`, [pedidoId],
      );
    }
    return { pedido: { ...pedido, status: 'encaminhado_logistica' }, encaminhamentoId, criado };
  });
}

export async function cancelarPedido(pedidoId: string): Promise<PedidoRow> {
  return withTransaction(async (client) => {
    const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [pedidoId]);
    const pedido = atual.rows[0];
    if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO');
    const transicao = validarTransicaoPedido(pedido.status, 'cancelado');
    if (!transicao.permitida) throw new Error(`TRANSICAO_INVALIDA:${transicao.motivo}`);
    await liberarReserva(client, pedidoId, 'liberada');
    const { rows } = await client.query<PedidoRow>(
      `update pedidos_diretos set status = 'cancelado', atualizado_em = now() where id = $1 returning *`, [pedidoId],
    );
    return rows[0]!;
  });
}

export async function expirarReservas(): Promise<number> {
  const { rows } = await query<{ pedido_id: string }>(
    `select r.pedido_id from reservas_estoque r join pedidos_diretos p on p.id = r.pedido_id
     where r.status = 'ativa' and r.expira_em < now()
       and p.status in ('rascunho','dados_confirmados','aguardando_pagamento')`,
  );
  let total = 0;
  for (const row of rows) {
    await withTransaction(async (client) => {
      const atual = await client.query<PedidoRow>('select * from pedidos_diretos where id = $1 for update', [row.pedido_id]);
      const pedido = atual.rows[0];
      if (!pedido) return;
      await liberarReserva(client, pedido.id, 'expirada');
      await client.query(
        `update pedidos_diretos set status = 'cancelado', atualizado_em = now() where id = $1`, [pedido.id],
      );
      total += 1;
    });
  }
  return total;
}

export async function listarPedidos(limite = 50): Promise<PedidoRow[]> {
  const { rows } = await query<PedidoRow>(
    'select * from pedidos_diretos order by criado_em desc limit $1', [Math.min(Math.max(limite, 1), 200)],
  );
  return rows;
}

export async function buscarPedidoDaSessao(pedidoId: string, sessaoId: string): Promise<PedidoRow | null> {
  const { rows } = await query<PedidoRow>(
    'select * from pedidos_diretos where id = $1 and sessao_teste_id = $2', [pedidoId, sessaoId],
  );
  return rows[0] ?? null;
}

export async function criarTarefasFollowup(dados: {
  leadId: string;
  sessaoId: string | null;
  agendamentos: Date[];
  estagio: string | null;
}): Promise<number> {
  let criadas = 0;
  for (const [indice, data] of dados.agendamentos.entries()) {
    const sequencia = indice + 1;
    const chave = `followup:${dados.leadId}:${dados.sessaoId ?? 'sem-sessao'}:${sequencia}`;
    const { rowCount } = await query(
      `insert into tarefas_followup (lead_id, sessao_teste_id, sequencia, agendada_para, estagio, idempotency_key)
       values ($1,$2,$3,$4,$5,$6) on conflict (idempotency_key) do nothing`,
      [dados.leadId, dados.sessaoId, sequencia, data, dados.estagio, chave],
    );
    criadas += rowCount ?? 0;
  }
  return criadas;
}

export async function cancelarFollowups(leadId: string, motivo: string): Promise<number> {
  const { rowCount } = await query(
    `update tarefas_followup set status = 'cancelada', payload = payload || $2::jsonb, atualizado_em = now()
     where lead_id = $1 and status in ('pendente','enfileirada')`,
    [leadId, JSON.stringify({ motivo })],
  );
  return rowCount ?? 0;
}

export async function listarTarefasFollowupPendentes(limite = 50): Promise<Array<{
  id: string; lead_id: string; sessao_teste_id: string | null; sequencia: number; agendada_para: Date; payload: Record<string, unknown>;
}>> {
  const { rows } = await query<{
    id: string; lead_id: string; sessao_teste_id: string | null; sequencia: number;
    agendada_para: Date; payload: Record<string, unknown>;
  }>(
    `select id, lead_id, sessao_teste_id, sequencia, agendada_para, payload
     from tarefas_followup where status = 'pendente' and agendada_para <= now()
     order by agendada_para limit $1`, [Math.min(Math.max(limite, 1), 200)],
  );
  return rows;
}

export async function marcarTarefaFollowup(id: string, status: 'enfileirada' | 'pulada' | 'falha', payload: Record<string, unknown> = {}): Promise<void> {
  await query(
    `update tarefas_followup set status = $2, payload = payload || $3::jsonb, atualizado_em = now()
     where id = $1 and status = 'pendente'`, [id, status, JSON.stringify(payload)],
  );
}
