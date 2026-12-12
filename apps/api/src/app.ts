import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { config } from './config';
import { HttpError } from './errors';
import { rotasAuth } from './routes/auth';
import { rotasCalculadora } from './routes/calculadora';
import { rotasCatalogo } from './routes/catalogo';
import { rotasComercial } from './routes/comercial';
import { rotasConfiguracoes } from './routes/configuracoes';
import { rotasCupons } from './routes/cupons';
import { rotasSaude } from './routes/health';
import { rotasHistorico } from './routes/historico';
import { rotasHomologacao } from './routes/homologacao';
import { rotasInteligencia } from './routes/inteligencia';
import { rotasLaboratorio } from './routes/laboratorio';
import { rotasOfertas } from './routes/ofertas';
import { rotasProdutos } from './routes/produtos';
import { rotasProntidao } from './routes/prontidao';
import { rotasTaxas } from './routes/taxas';
import { rotasFaixas } from './routes/faixas';
import { rotasTreinamento } from './routes/treinamento';
import { rotasUsuarios } from './routes/usuarios';
import { rotasV3 } from './routes/v3';
import './tipos';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    bodyLimit: 1024 * 1024,
    trustProxy: true,
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: config.NODE_ENV === 'production' ? config.APP_URL : true,
  });
  await app.register(rateLimit, {
    max: config.NODE_ENV === 'test' ? 10_000 : 120,
    timeWindow: '1 minute',
  });
  await app.register(multipart, {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  });

  const pastaWeb = path.resolve(process.cwd(), 'apps/web/dist');
  const pastaStorage = path.resolve(process.cwd(), config.STORAGE_DIR);
  await mkdir(pastaStorage, { recursive: true });

  // Os tratadores precisam ser definidos no contexto raiz ANTES de registrar as
  // rotas: os contextos encapsulados herdam o tratador vigente no momento em que
  // são criados. Registrar depois faz as rotas caírem no tratador padrão do Fastify.
  app.setErrorHandler((erro, request, reply) => {
    if (erro instanceof ZodError) {
      const primeiro = erro.issues[0];
      return reply.status(422).type('application/problem+json').send({
        type: 'urn:maria-clara:validacao',
        title: 'Dados inválidos',
        status: 422,
        detail: primeiro?.message ?? 'Verifique os campos enviados',
        traceId: request.id,
      });
    }

    if (erro instanceof HttpError) {
      return reply.status(erro.status).type('application/problem+json').send({
        type: erro.tipo,
        title: erro.titulo,
        status: erro.status,
        detail: erro.detalhe,
        traceId: request.id,
      });
    }

    const codigo = (erro as { code?: string }).code;
    if (codigo === '23505') {
      return reply.status(409).type('application/problem+json').send({
        type: 'urn:maria-clara:conflito',
        title: 'Registro já existe',
        status: 409,
        detail: 'Já existe um registro com os mesmos dados',
        traceId: request.id,
      });
    }

    request.log.error({ err: erro }, 'erro não tratado');
    return reply.status(500).type('application/problem+json').send({
      type: 'urn:maria-clara:erro-interno',
      title: 'Erro interno',
      status: 500,
      detail: 'Tente novamente em alguns instantes',
      traceId: request.id,
    });
  });

  app.setNotFoundHandler((request, reply) => {
    const aceitaHtml = request.headers.accept?.includes('text/html');
    const ehApi = request.url.startsWith('/api') || request.url.startsWith('/health');

    if (request.method === 'GET' && aceitaHtml && !ehApi && existsSync(path.join(pastaWeb, 'index.html'))) {
      return reply.sendFile('index.html');
    }

    return reply.status(404).type('application/problem+json').send({
      type: 'urn:maria-clara:nao-encontrado',
      title: 'Recurso não encontrado',
      status: 404,
      detail: request.url,
      traceId: request.id,
    });
  });

  await app.register(rotasSaude);
  await app.register(rotasAuth);
  await app.register(rotasConfiguracoes);
  await app.register(rotasComercial);
  await app.register(rotasUsuarios);
  await app.register(rotasProdutos);
  await app.register(rotasCatalogo);
  await app.register(rotasProntidao);
  await app.register(rotasOfertas);
  await app.register(rotasCupons);
  await app.register(rotasTaxas);
  await app.register(rotasFaixas);
  await app.register(rotasCalculadora);
  await app.register(rotasHistorico);
  await app.register(rotasInteligencia);
  await app.register(rotasTreinamento);
  await app.register(rotasLaboratorio);
  await app.register(rotasV3);
  await app.register(rotasHomologacao);

  await app.register(fastifyStatic, {
    root: pastaStorage,
    prefix: '/media/',
    decorateReply: false,
  });

  if (existsSync(pastaWeb)) {
    await app.register(fastifyStatic, { root: pastaWeb, prefix: '/' });
  }

  return app;
}
