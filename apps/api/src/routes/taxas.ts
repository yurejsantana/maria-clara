import { hojeComercial, dataCivil } from '@maria-clara/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditoriaRepo, taxasRepo } from '@maria-clara/db';
import { atualizarTaxaSchema, taxaSchema } from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import { taxaParaJson } from '../serializadores';

const estadoSchema = z.object({ estado: z.enum(['rascunho', 'publicado', 'inativo']) });

const COLUNAS_CSV = [
  'plano', 'bandeira', 'prazo', 'modalidade', 'parcelas', 'periodo', 'percentual',
  'faixa_id', 'vigencia_inicio', 'vigencia_fim', 'promocao_inicio', 'promocao_fim', 'fonte', 'estado',
] as const;

function csvEscape(valor: unknown): string {
  const texto = valor === null || valor === undefined ? '' : String(valor);
  return texto.includes(';') || texto.includes('"') ? `"${texto.replaceAll('"', '""')}"` : texto;
}

function traduzirSobreposicao(erro: unknown): never {
  if (erro instanceof taxasRepo.TaxaSobrepostaError) {
    throw new HttpError(409, 'Vigência sobreposta', erro.message, 'urn:maria-clara:taxa-sobreposta');
  }
  throw erro;
}

export async function rotasTaxas(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/taxas', { preHandler: autenticar }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const taxas = await taxasRepo.listar({
      plano: query.plano,
      bandeira: query.bandeira,
      modalidade: query.modalidade,
      periodo: query.periodo,
      estado: query.estado,
    });
    return { taxas: taxas.map(taxaParaJson) };
  });

  app.get('/api/v1/taxas/vigentes', { preHandler: autenticar }, async (request) => {
    const data = (request.query as { data?: string }).data ?? hojeComercial();
    if (typeof data !== 'string' || dataCivil(data) !== data) {
      throw new HttpError(400, 'Data inválida', 'Use uma data no formato AAAA-MM-DD', 'urn:maria-clara:data-invalida');
    }
    const taxas = await taxasRepo.vigentesNaData(data);
    return { data, taxas: taxas.map(taxaParaJson) };
  });

  app.post('/api/v1/taxas', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const dados = taxaSchema.parse(request.body);
    try {
      const taxa = await taxasRepo.criar(dados, request.perfil.id);
      await auditoriaRepo.registrar({
        atorId: request.perfil.id,
        acao: 'taxa.criada',
        entidade: 'taxas',
        entidadeId: taxa.id,
        dados: { plano: taxa.plano, bandeira: taxa.bandeira, modalidade: taxa.modalidade, percentual: taxa.percentual },
        ip: request.ip,
      });
      return reply.status(201).send({ taxa: taxaParaJson(taxa) });
    } catch (erro) {
      return traduzirSobreposicao(erro);
    }
  });

  app.put('/api/v1/taxas/:id', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const parcial = atualizarTaxaSchema.parse(request.body);
    const atual = await taxasRepo.buscar(id);
    if (!atual) {
      throw new HttpError(404, 'Taxa não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }

    const mesclada = taxaSchema.parse({
      plano: atual.plano,
      bandeira: atual.bandeira,
      prazo: atual.prazo,
      modalidade: atual.modalidade,
      parcelas: atual.parcelas,
      faixaId: atual.faixa_id,
      periodo: atual.periodo,
      percentual: Number(atual.percentual),
      vigenciaInicio: atual.vigencia_inicio,
      vigenciaFim: atual.vigencia_fim,
      promocaoInicio: atual.promocao_inicio,
      promocaoFim: atual.promocao_fim,
      fonte: atual.fonte,
      regulamentoId: atual.regulamento_id,
      estado: atual.estado,
      ...parcial,
    });

    try {
      const taxa = await taxasRepo.atualizar(id, mesclada);
      await auditoriaRepo.registrar({
        atorId: request.perfil.id,
        acao: 'taxa.atualizada',
        entidade: 'taxas',
        entidadeId: id,
        dados: { anterior: taxaParaJson(atual), novo: taxa && taxaParaJson(taxa) },
        ip: request.ip,
      });
      return { taxa: taxa && taxaParaJson(taxa) };
    } catch (erro) {
      return traduzirSobreposicao(erro);
    }
  });

  app.patch('/api/v1/taxas/:id/estado', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request) => {
    const { id } = request.params as { id: string };
    const { estado } = estadoSchema.parse(request.body);
    const taxa = await taxasRepo.definirEstado(id, estado);
    if (!taxa) {
      throw new HttpError(404, 'Taxa não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: `taxa.${estado}`,
      entidade: 'taxas',
      entidadeId: id,
      dados: { estado },
      ip: request.ip,
    });
    return { taxa: taxaParaJson(taxa) };
  });

  app.get('/api/v1/taxas/export.csv', { preHandler: autenticar }, async (_request, reply) => {
    const taxas = await taxasRepo.listar();
    const linhas = [
      COLUNAS_CSV.join(';'),
      ...taxas.map((taxa) => [
        taxa.plano, taxa.bandeira, taxa.prazo, taxa.modalidade, taxa.parcelas, taxa.periodo,
        taxa.percentual, taxa.faixa_id ?? '', taxa.vigencia_inicio, taxa.vigencia_fim, taxa.promocao_inicio,
        taxa.promocao_fim, taxa.fonte, taxa.estado,
      ].map(csvEscape).join(';')),
    ];

    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="taxas.csv"')
      .send(`\uFEFF${linhas.join('\n')}\n`);
  });

  app.post('/api/v1/taxas/import', {
    preHandler: [autenticar, exigirPapel('admin')],
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const corpo = request.body as { csv?: string } | undefined;
    if (!corpo?.csv || typeof corpo.csv !== 'string') {
      throw new HttpError(422, 'Dados inválidos', 'Envie o conteúdo CSV no campo csv', 'urn:maria-clara:validacao');
    }

    const linhas = corpo.csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((linha) => linha.trim());
    if (linhas.length < 2) {
      throw new HttpError(422, 'CSV vazio', 'Inclua o cabeçalho e ao menos uma linha', 'urn:maria-clara:validacao');
    }

    const cabecalho = linhas[0]!.split(';').map((coluna) => coluna.trim());
    const importadas: string[] = [];
    const rejeitadas: { linha: number; motivo: string }[] = [];

    for (let indice = 1; indice < linhas.length; indice += 1) {
      const valores = linhas[indice]!.split(';').map((valor) => valor.trim());
      const registro = Object.fromEntries(cabecalho.map((coluna, posicao) => [coluna, valores[posicao] ?? '']));

      const bruto = {
        plano: registro.plano,
        bandeira: registro.bandeira,
        prazo: registro.prazo,
        modalidade: registro.modalidade,
        parcelas: registro.parcelas,
        faixaId: registro.faixa_id || null,
        periodo: registro.periodo,
        percentual: registro.percentual,
        vigenciaInicio: registro.vigencia_inicio,
        vigenciaFim: registro.vigencia_fim || null,
        promocaoInicio: registro.promocao_inicio || null,
        promocaoFim: registro.promocao_fim || null,
        fonte: registro.fonte,
        estado: registro.estado || 'rascunho',
      };

      if (!registro.percentual || !String(registro.percentual).trim()) {
        rejeitadas.push({ linha: indice + 1, motivo: 'Informe o percentual' });
        continue;
      }
      if (!registro.parcelas || !String(registro.parcelas).trim()) {
        rejeitadas.push({ linha: indice + 1, motivo: 'Informe o número de parcelas' });
        continue;
      }

      const validado = taxaSchema.safeParse(bruto);
      if (!validado.success) {
        rejeitadas.push({ linha: indice + 1, motivo: validado.error.issues[0]?.message ?? 'Linha inválida' });
        continue;
      }

      try {
        const taxa = await taxasRepo.criar(validado.data, request.perfil.id);
        importadas.push(taxa.id);
      } catch (erro) {
        const motivo = erro instanceof taxasRepo.TaxaSobrepostaError
          ? erro.message
          : 'Não foi possível gravar a linha';
        rejeitadas.push({ linha: indice + 1, motivo });
      }
    }

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'taxa.importada',
      entidade: 'taxas',
      dados: { importadas: importadas.length, rejeitadas: rejeitadas.length },
      ip: request.ip,
    });

    return reply.status(rejeitadas.length > 0 ? 207 : 201).send({
      importadas: importadas.length,
      rejeitadas,
    });
  });
}
