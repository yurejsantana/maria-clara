import type { FastifyInstance } from 'fastify';
import { gerarHashSenha } from '@maria-clara/core';
import { auditoriaRepo, perfisRepo } from '@maria-clara/db';
import { criarUsuarioSchema } from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';

export async function rotasUsuarios(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/usuarios', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async () => {
    const perfis = await perfisRepo.listar();
    return {
      usuarios: perfis.map((perfil) => ({
        id: perfil.id,
        nome: perfil.nome,
        email: perfil.email,
        papel: perfil.papel,
        ativo: perfil.ativo,
        criadoEm: perfil.criado_em,
      })),
    };
  });

  app.post('/api/v1/usuarios', {
    preHandler: [autenticar, exigirPapel('admin')],
  }, async (request, reply) => {
    const dados = criarUsuarioSchema.parse(request.body);

    if (await perfisRepo.buscarPorEmail(dados.email)) {
      throw new HttpError(409, 'E-mail já cadastrado', dados.email, 'urn:maria-clara:conflito');
    }

    const senhaHash = await gerarHashSenha(dados.senha);
    const perfil = await perfisRepo.criar({
      nome: dados.nome,
      email: dados.email,
      senhaHash,
      papel: dados.papel,
    });

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'usuario.criado',
      entidade: 'perfis',
      entidadeId: perfil.id,
      dados: { email: perfil.email, papel: perfil.papel },
      ip: request.ip,
    });

    return reply.status(201).send({
      usuario: {
        id: perfil.id,
        nome: perfil.nome,
        email: perfil.email,
        papel: perfil.papel,
        ativo: perfil.ativo,
      },
    });
  });
}
