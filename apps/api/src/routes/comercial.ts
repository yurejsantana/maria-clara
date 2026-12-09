import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comercialRepo } from '@maria-clara/db';
import { autenticar } from '../auth/middleware';
import { HttpError } from '../errors';
import {
  avaliarComercial,
  criarSnapshotTaxa,
  executarTransicao,
  persistirAvaliacao,
} from '../comercial/servico';

const numeroOpcional = z.union([z.number(), z.string()]).nullish().transform((valor) => {
  if (valor === null || valor === undefined || valor === '') return null;
  const convertido = Number(valor);
  return Number.isFinite(convertido) ? convertido : valor;
});

const fatosSchema = z.object({
  telefone: z.string().trim().min(8).max(30).optional(),
  nome: z.string().trim().max(200).nullish(),
  estabelecimento: z.string().trim().max(200).nullish(),
  cidade: z.string().trim().max(120).nullish(),
  uf: z.string().trim().length(2).transform((valor) => valor.toUpperCase()).nullish(),
  negocioEmOperacao: z.boolean().nullish(),
  faturamentoInformado: numeroOpcional,
  faturamentoProjetado: numeroOpcional,
  faturamentoMin: numeroOpcional,
  faturamentoMax: numeroOpcional,
  tipoCliente: z.enum(['indefinido', 'novo', 'cliente_stone', 'cliente_ton', 'cliente_ambos']).optional(),
  intencao: z.string().trim().max(40).optional(),
  marcaInteresse: z.enum(['ton', 'stone']).nullish(),
  preferenciaAtendimento: z.enum(['whatsapp', 'visita', 'indefinida']).nullish(),
  disponibilidade: z.string().trim().max(200).nullish(),
  observacoes: z.string().trim().max(2000).nullish(),
}).strict();

const persistirSchema = fatosSchema.extend({
  telefone: z.string().trim().min(8).max(30),
  manual: z.boolean().optional(),
  justificativa: z.string().trim().max(1000).nullish(),
});

const transicaoSchema = z.object({
  funil: z.enum(['ton', 'stone']).optional(),
  para: z.string().trim().min(1).max(40),
  motivo: z.string().trim().max(1000).nullish(),
}).strict();

const snapshotSchema = z.object({
  leadId: z.string().uuid().nullish(),
}).strict();

function validarFatos(corpo: unknown): z.infer<typeof fatosSchema> {
  const resultado = fatosSchema.safeParse(corpo);
  if (!resultado.success) {
    throw new HttpError(422, 'Dados inválidos', resultado.error.issues[0]?.message ?? 'Verifique os campos', 'urn:maria-clara:validacao');
  }
  return resultado.data;
}

export async function rotasComercial(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/comercial/avaliar', { preHandler: autenticar }, async (request) => {
    return avaliarComercial(validarFatos(request.body));
  });

  app.post('/api/v1/comercial/leads', { preHandler: autenticar }, async (request, reply) => {
    const resultado = persistirSchema.safeParse(request.body);
    if (!resultado.success) {
      throw new HttpError(422, 'Dados inválidos', resultado.error.issues[0]?.message ?? 'Verifique os campos', 'urn:maria-clara:validacao');
    }
    const { manual, justificativa, ...fatos } = resultado.data;
    const persistido = await persistirAvaliacao(fatos, {
      atorId: request.perfil.id,
      manual: manual ?? false,
      justificativa: justificativa ?? null,
    });
    return reply.status(201).send(persistido);
  });

  app.get('/api/v1/comercial/leads/:id', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    const lead = await comercialRepo.buscarLeadPorId(id);
    if (!lead) throw new HttpError(404, 'Lead não encontrado', id, 'urn:maria-clara:nao-encontrado');
    const historico = await comercialRepo.listarHistoricoComercial(id);
    const acoesPendentes = await comercialRepo.listarAcoesPendentes(id);
    return { lead, historico, acoesPendentes };
  });

  app.post('/api/v1/comercial/leads/:id/transicoes', { preHandler: autenticar }, async (request) => {
    const { id } = request.params as { id: string };
    const resultado = transicaoSchema.safeParse(request.body);
    if (!resultado.success) {
      throw new HttpError(422, 'Dados inválidos', resultado.error.issues[0]?.message ?? 'Verifique os campos', 'urn:maria-clara:validacao');
    }
    return executarTransicao(id, resultado.data.para as never, {
      funil: resultado.data.funil,
      motivo: resultado.data.motivo ?? null,
      atorId: request.perfil.id,
    });
  });

  app.post('/api/v1/comercial/taxas/:taxaId/snapshots', { preHandler: autenticar }, async (request, reply) => {
    const { taxaId } = request.params as { taxaId: string };
    const resultado = snapshotSchema.safeParse(request.body ?? {});
    if (!resultado.success) {
      throw new HttpError(422, 'Dados inválidos', resultado.error.issues[0]?.message ?? 'Verifique os campos', 'urn:maria-clara:validacao');
    }
    const snapshot = await criarSnapshotTaxa(taxaId, {
      leadId: resultado.data.leadId ?? null,
      atorId: request.perfil.id,
    });
    return reply.status(201).send(snapshot);
  });
}
