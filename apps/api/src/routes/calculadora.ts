import type { FastifyInstance } from 'fastify';
import { aplicarCupom, calcularOferta, calcularTaxa } from '@maria-clara/core';
import { calculadoraOfertaSchema, calculadoraTaxaSchema } from '@maria-clara/shared';
import { autenticar } from '../auth/middleware';

export async function rotasCalculadora(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/calculadora/taxa', { preHandler: autenticar }, async (request) => {
    const dados = calculadoraTaxaSchema.parse(request.body);
    return { resultado: calcularTaxa(dados.valor, dados.percentual) };
  });

  app.post('/api/v1/calculadora/oferta', { preHandler: autenticar }, async (request) => {
    const dados = calculadoraOfertaSchema.parse(request.body);
    const oferta = calcularOferta(dados.valorTabela, dados.descontoPercentual);

    if (dados.cupomTipo && dados.cupomValor) {
      const cupom = aplicarCupom(oferta.valorFinal, dados.cupomTipo, dados.cupomValor);
      return { oferta, cupom };
    }

    return { oferta };
  });
}
