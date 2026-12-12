import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  auditoriaRepo, catalogoRepo, cuponsRepo, produtosRepo, v3Repo,
} from '@maria-clara/db';
import {
  catalogoCondicaoSchema, estadoCatalogoSchema, resolverConflitoCatalogoSchema,
} from '@maria-clara/shared';
import { autenticar, exigirPapel } from '../auth/middleware';
import { HttpError } from '../errors';
import {
  condicaoCatalogoParaJson,
  condicaoVersaoParaJson,
  conflitoCatalogoParaJson,
  cupomParaJson,
  midiaParaJson,
  produtoParaJson,
} from '../serializadores';

const ORDEM_MODALIDADE: Record<string, number> = {
  ton_convencional: 1,
  ton_pronta_entrega: 2,
  stone_pre_venda: 3,
  outra: 4,
};

function ordenarCondicoes(lista: catalogoRepo.CatalogoCondicaoRow[]) {
  return [...lista].sort((a, b) => {
    const oa = ORDEM_MODALIDADE[a.modalidade] ?? 99;
    const ob = ORDEM_MODALIDADE[b.modalidade] ?? 99;
    if (oa !== ob) return oa - ob;
    return a.modalidade.localeCompare(b.modalidade);
  });
}

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function condicaoEstaVigente(condicao: catalogoRepo.CatalogoCondicaoRow, hoje: string): boolean {
  if (condicao.estado !== 'publicado') return false;
  const inicio = condicao.vigencia_inicio ? String(condicao.vigencia_inicio).slice(0, 10) : null;
  const fim = condicao.vigencia_fim ? String(condicao.vigencia_fim).slice(0, 10) : null;
  if (inicio && inicio > hoje) return false;
  if (fim && fim < hoje) return false;
  return true;
}

export async function rotasCatalogo(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/catalogo/produtos', { preHandler: autenticar }, async (request) => {
    const incluirInativos = (request.query as { incluirInativos?: string }).incluirInativos !== '0';
    const hoje = hojeISO();
    const [produtos, midias, condicoes, cupons, conflitos, versaoCatalogo] = await Promise.all([
      produtosRepo.listar(incluirInativos),
      produtosRepo.listarTodasMidias(),
      catalogoRepo.listarCondicoes(),
      cuponsRepo.listar(),
      catalogoRepo.listarConflitos('pendente'),
      catalogoRepo.resumoVersaoCatalogo(),
    ]);

    const estoques = await Promise.all(
      produtos.map(async (produto) => [produto.id, await v3Repo.obterEstoque(produto.id)] as const),
    );
    const mapaEstoque = new Map(estoques);

    const itens = produtos.map((produto) => {
      const midiasProduto = midias
        .filter((midia) => midia.produto_id === produto.id)
        .map(midiaParaJson);
      const condicoesProduto = ordenarCondicoes(
        condicoes.filter((condicao) => condicao.produto_id === produto.id),
      );
      const condicoesIds = new Set(condicoesProduto.map((item) => item.id));
      const cuponsProduto = cupons
        .filter((cupom) => cupom.produto_id === produto.id
          || (cupom.condicao_id && condicoesIds.has(cupom.condicao_id)))
        .map(cupomParaJson);
      const conflitosProduto = conflitos
        .filter((conflito) => conflito.produto_id === produto.id)
        .map(conflitoCatalogoParaJson);
      const estoque = mapaEstoque.get(produto.id) ?? { quantidade: 0, reservado: 0, disponivel: 0 };
      const vigentes = condicoesProduto.filter((item) => condicaoEstaVigente(item, hoje));

      return {
        ...produtoParaJson(produto),
        midias: midiasProduto,
        condicoes: condicoesProduto.map(condicaoCatalogoParaJson),
        cupons: cuponsProduto,
        estoque,
        conflitosPendentes: conflitosProduto,
        resumoProntidao: {
          temDescricao: Boolean(produto.descricao?.trim()),
          temConteudo: (produto.caracteristicas?.length ?? 0) > 0 || (produto.beneficios?.length ?? 0) > 0,
          temMidia: midiasProduto.length > 0,
          temCondicaoVigente: vigentes.length > 0,
          temLinkPublicado: vigentes.some((item) => Boolean(
            item.link_contratacao_efetivo || item.link_contratacao
            || item.link_cartao_efetivo || item.link_cartao,
          )),
          temConflitoPendente: conflitosProduto.length > 0,
        },
      };
    });

    return {
      produtos: itens,
      conflitosPendentes: conflitos.map(conflitoCatalogoParaJson),
      versaoCatalogo,
    };
  });

  app.get('/api/v1/catalogo/produtos/:id', { preHandler: autenticar }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const produto = await produtosRepo.buscar(id);
    if (!produto) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    const [midias, condicoes, cupons, estoque, versoes, conflitos] = await Promise.all([
      produtosRepo.listarMidias(id),
      catalogoRepo.listarCondicoes(id),
      cuponsRepo.listar({ produtoId: id }),
      v3Repo.obterEstoque(id),
      catalogoRepo.listarVersoesCondicao(id),
      catalogoRepo.listarConflitos(),
    ]);
    return {
      produto: produtoParaJson(produto),
      midias: midias.map(midiaParaJson),
      condicoes: ordenarCondicoes(condicoes).map(condicaoCatalogoParaJson),
      cupons: cupons.map(cupomParaJson),
      estoque,
      versoes: versoes.map(condicaoVersaoParaJson),
      conflitos: conflitos.filter((item) => item.produto_id === id).map(conflitoCatalogoParaJson),
    };
  });

  app.put('/api/v1/catalogo/produtos/:id/condicoes', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const produto = await produtosRepo.buscar(id);
    if (!produto) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }

    const dados = catalogoCondicaoSchema.parse(request.body);
    let referencia: catalogoRepo.CatalogoCondicaoRow | null = null;
    if (dados.referenciaCondicaoId) {
      referencia = await catalogoRepo.buscarCondicao(dados.referenciaCondicaoId);
      if (!referencia || referencia.produto_id !== id) {
        throw new HttpError(
          422,
          'Referência inválida',
          'A condição referenciada precisa pertencer ao mesmo produto',
          'urn:maria-clara:validacao',
        );
      }
    }

    if (dados.estado === 'publicado') {
      if (dados.simulacao) {
        throw new HttpError(
          422,
          'Condição simulada',
          'Desative o modo de simulação antes de publicar a condição para atendimento real',
          'urn:maria-clara:validacao',
        );
      }
      if (dados.valorTabela === null || dados.valorTabela === undefined) {
        throw new HttpError(
          422,
          'Condição incompleta',
          'Informe o preço de tabela antes de publicar a condição',
          'urn:maria-clara:validacao',
        );
      }
      let linkEfetivo = dados.linkContratacao || dados.linkCartao;
      if (!linkEfetivo && dados.compartilharLink && referencia) {
        linkEfetivo = referencia.link_contratacao_efetivo || referencia.link_contratacao
          || referencia.link_cartao_efetivo || referencia.link_cartao || null;
      }
      if (dados.modalidade === 'ton_convencional' && !linkEfetivo) {
        throw new HttpError(
          422,
          'Link obrigatório',
          'Informe o link de contratação (ou compartilhe o link de outra condição) antes de publicar a venda convencional',
          'urn:maria-clara:validacao',
        );
      }
    }

    const conflitosPendentes = (await catalogoRepo.listarConflitos('pendente'))
      .filter((item) => item.produto_id === id && item.modalidade === dados.modalidade);
    if (conflitosPendentes.length > 0 && dados.estado === 'publicado') {
      throw new HttpError(
        409,
        'Conflito cadastral pendente',
        'Resolva explicitamente o conflito cadastral desta modalidade antes de publicar',
        'urn:maria-clara:conflito-cadastral',
      );
    }

    const { condicao, versao } = await catalogoRepo.salvarCondicao({
      produtoId: id,
      modalidade: dados.modalidade,
      rotuloModalidade: dados.rotuloModalidade ?? null,
      referenciaCondicaoId: dados.referenciaCondicaoId ?? null,
      compartilharLink: dados.compartilharLink,
      valorTabela: dados.valorTabela ?? null,
      tipoDesconto: dados.tipoDesconto,
      descontoPercentual: dados.descontoPercentual,
      descontoValor: dados.descontoValor,
      parcelasMax: dados.parcelasMax,
      condicoesParcelamento: dados.condicoesParcelamento ?? null,
      jurosPercentual: dados.jurosPercentual,
      freteGratis: dados.freteGratis,
      freteValor: dados.freteValor,
      condicoesEntrega: dados.condicoesEntrega ?? null,
      prazoMinDias: dados.prazoMinDias ?? null,
      prazoMaxDias: dados.prazoMaxDias ?? null,
      linkContratacao: dados.linkContratacao ?? null,
      linkCartao: dados.linkCartao ?? null,
      cupom: dados.cupom ?? null,
      pixChaveMascarada: dados.pixChaveMascarada ?? null,
      pixBeneficiario: dados.pixBeneficiario ?? null,
      territorio: dados.territorio,
      aplicativos: dados.aplicativos,
      canais: dados.canais,
      simulacao: dados.simulacao,
      estado: dados.estado,
      vigenciaInicio: dados.vigenciaInicio ?? null,
      vigenciaFim: dados.vigenciaFim ?? null,
      atorId: request.perfil.id,
      motivo: dados.motivo ?? 'atualizacao_catalogo',
    });

    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'catalogo.condicao_salva',
      entidade: 'catalogo_condicoes',
      entidadeId: condicao.id,
      dados: {
        produtoId: id,
        modalidade: condicao.modalidade,
        versao: condicao.versao_atual,
        estado: condicao.estado,
        valorFinal: condicao.valor_final,
      },
      ip: request.ip,
    });

    return reply.status(200).send({
      condicao: condicaoCatalogoParaJson(condicao),
      versao: condicaoVersaoParaJson(versao),
    });
  });

  app.patch('/api/v1/catalogo/condicoes/:id/estado', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { estado, motivo } = estadoCatalogoSchema.parse(request.body);
    const atual = await catalogoRepo.buscarCondicao(id);
    if (!atual) {
      throw new HttpError(404, 'Condição não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }

    if (estado === 'publicado') {
      if (atual.simulacao) {
        throw new HttpError(
          422,
          'Condição simulada',
          'Desative o modo de simulação antes de publicar a condição para atendimento real',
          'urn:maria-clara:validacao',
        );
      }
      if (atual.valor_tabela === null) {
        throw new HttpError(
          422,
          'Condição incompleta',
          'Informe o preço de tabela antes de publicar',
          'urn:maria-clara:validacao',
        );
      }
      const link = atual.link_contratacao_efetivo || atual.link_contratacao
        || atual.link_cartao_efetivo || atual.link_cartao;
      if (atual.modalidade === 'ton_convencional' && !link) {
        throw new HttpError(
          422,
          'Link obrigatório',
          'Informe o link de contratação antes de publicar',
          'urn:maria-clara:validacao',
        );
      }
      const pendentes = (await catalogoRepo.listarConflitos('pendente'))
        .filter((item) => item.produto_id === atual.produto_id && item.modalidade === atual.modalidade);
      if (pendentes.length > 0) {
        throw new HttpError(
          409,
          'Conflito cadastral pendente',
          'Resolva o conflito cadastral desta modalidade antes de publicar',
          'urn:maria-clara:conflito-cadastral',
        );
      }
    }

    const alterado = await catalogoRepo.definirEstadoCondicao(id, estado, request.perfil.id, motivo);
    if (!alterado) {
      throw new HttpError(404, 'Condição não encontrada', id, 'urn:maria-clara:nao-encontrado');
    }
    const { condicao, versao } = alterado;
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: `catalogo.condicao_${estado}`,
      entidade: 'catalogo_condicoes',
      entidadeId: id,
      dados: { estadoAnterior: atual.estado, estado, versao: condicao.versao_atual },
      ip: request.ip,
    });

    return {
      condicao: condicaoCatalogoParaJson(condicao),
      versao: condicaoVersaoParaJson(versao),
    };
  });

  app.get('/api/v1/catalogo/produtos/:id/versoes', { preHandler: autenticar }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const versoes = await catalogoRepo.listarVersoesCondicao(id);
    return { versoes: versoes.map(condicaoVersaoParaJson) };
  });

  app.put('/api/v1/catalogo/produtos/:id/estoque', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { quantidade } = z.object({ quantidade: z.number().int().min(0).max(100_000) }).strict().parse(request.body);
    const produto = await produtosRepo.buscar(id);
    if (!produto) {
      throw new HttpError(404, 'Produto não encontrado', id, 'urn:maria-clara:nao-encontrado');
    }
    await v3Repo.definirEstoque(id, quantidade);
    const estoque = await v3Repo.obterEstoque(id);
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'catalogo.estoque_atualizado',
      entidade: 'estoque_produtos',
      entidadeId: id,
      dados: { quantidade, disponivel: estoque.disponivel },
      ip: request.ip,
    });
    return { estoque };
  });

  app.get('/api/v1/catalogo/conflitos', { preHandler: autenticar }, async (request) => {
    const status = (request.query as { status?: 'pendente' | 'resolvido' }).status;
    const conflitos = await catalogoRepo.listarConflitos(status);
    return { conflitos: conflitos.map(conflitoCatalogoParaJson) };
  });

  app.post('/api/v1/catalogo/conflitos/:id/resolver', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const dados = resolverConflitoCatalogoSchema.parse(request.body);
    try {
      const resultado = await catalogoRepo.resolverConflito({
        conflitoId: id,
        origemEscolhida: dados.origemEscolhida,
        publicar: dados.publicar,
        motivo: dados.motivo,
        personalizado: dados.personalizado,
        atorId: request.perfil.id,
      });

      await auditoriaRepo.registrar({
        atorId: request.perfil.id,
        acao: 'catalogo.conflito_resolvido',
        entidade: 'catalogo_conflitos',
        entidadeId: id,
        dados: {
          origemEscolhida: dados.origemEscolhida,
          condicaoId: resultado.condicao.id,
          versao: resultado.condicao.versao_atual,
          estado: resultado.condicao.estado,
        },
        ip: request.ip,
      });

      return {
        conflito: conflitoCatalogoParaJson(resultado.conflito),
        condicao: condicaoCatalogoParaJson(resultado.condicao),
        versao: condicaoVersaoParaJson(resultado.versao),
      };
    } catch (erro) {
      const msg = erro instanceof Error ? erro.message : 'erro_resolucao';
      if (msg === 'CONFLITO_NAO_ENCONTRADO') {
        throw new HttpError(404, 'Conflito não encontrado', id, 'urn:maria-clara:nao-encontrado');
      }
      throw erro;
    }
  });

  app.post('/api/v1/catalogo/sincronizar', {
    preHandler: [autenticar, exigirPapel('admin', 'gestor')],
  }, async (request) => {
    const resultado = await catalogoRepo.sincronizarCatalogoLegado();
    await auditoriaRepo.registrar({
      atorId: request.perfil.id,
      acao: 'catalogo.conflitos_verificados',
      entidade: 'catalogo_conflitos',
      dados: resultado,
      ip: request.ip,
    });
    return resultado;
  });
}
