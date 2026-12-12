import { createHash } from 'node:crypto';
import {
  classificarFaturamento,
  compararClassificacao,
  canalValido,
  decidirIntencao,
  estagioInicial,
  funilDoPerfil,
  montarContextoV3,
  montarContextoIA,
  normalizarCidade,
  normalizarIntencao,
  normalizarTelefone,
  normalizarTipoCliente,
  proximaAcaoPermitida,
  permissoesV3,
  validarTerritorio,
  validarTransicao,
  type FatosFaturamento,
  type IntencaoComercial,
  type ResultadoClassificacao,
  type TipoClienteComercial,
  type ValidacaoTerritorio,
  type CanalOficial,
  type DecisaoIntencao,
  type EstagioFunil,
  type Funil,
} from '@maria-clara/core';
import { catalogoRepo, comercialRepo, configuracoesRepo, produtosRepo, taxasRepo, v3Repo } from '@maria-clara/db';
import { HttpError } from '../errors';
import { produtoDoTermo } from '../produto-util';

export interface FatosComerciais extends FatosFaturamento {
  nome?: string | null;
  estabelecimento?: string | null;
  cidade?: string | null;
  uf?: string | null;
  tipoCliente?: TipoClienteComercial | string | null;
  intencao?: IntencaoComercial | string | null;
  marcaInteresse?: 'ton' | 'stone' | null;
  marcaAtual?: 'ton' | 'stone' | 'concorrente' | null;
  marcaDesejada?: 'ton' | 'stone' | null;
  marcaMencionada?: 'ton' | 'stone' | null;
  mesmoCpfTon?: boolean | null;
  modelo?: string | null;
  segmento?: string | null;
  faturamentoTotal?: number | string | null;
  objecao?: string | null;
  objecoes?: string[] | null;
  tentativasObjecao?: number | null;
  produtosApresentados?: string[] | null;
  orcamento?: number | null;
  ultimaProposta?: string | null;
  intencaoCompra?: boolean | null;
  linkSolicitado?: boolean | null;
  estadoPedido?: string | null;
  acoesRealizadas?: string[] | null;
  origem?: string | null;
  preferenciaAtendimento?: 'whatsapp' | 'visita' | 'indefinida' | null;
  disponibilidade?: string | null;
  observacoes?: string | null;
}

export interface AvaliacaoComercial {
  classificacao: ResultadoClassificacao;
  territorio: ValidacaoTerritorio | null;
  intencao: DecisaoIntencao;
  funil: Funil | null;
  estagioInicial: EstagioFunil | null;
  proximaAcao: string | null;
  podeApresentarOferta: boolean;
  podeCriarOportunidadeStone: boolean;
  canalEncaminhamento: CanalOficial | null;
  contextoIA: ReturnType<typeof montarContextoIA>;
  contextoV3: ReturnType<typeof montarContextoV3>;
  permissoesV3: ReturnType<typeof permissoesV3>;
  produtoSugerido: { id: string; codigo: string; nome: string } | null;
  versoesComerciais: Array<{
    produtoId: string;
    produtoCodigo: string;
    modalidade: string;
    condicaoId: string;
    versao: number;
  }>;
  conflitosPendentes: number;
  conjunto: 'v2' | 'v3';
}

async function limiteConfigurado(): Promise<number> {
  const config = await configuracoesRepo.buscar('classificacao.limite_stone');
  const valor = config?.valor;
  if (typeof valor === 'number' && Number.isFinite(valor) && valor >= 0) return valor;
  if (typeof valor === 'string' && valor.trim() && Number.isFinite(Number(valor))) return Number(valor);
  return 10_000;
}

function dataISO(valor: string | Date | null | undefined): string | null {
  if (!valor) return null;
  if (valor instanceof Date) {
    const mes = String(valor.getMonth() + 1).padStart(2, '0');
    const dia = String(valor.getDate()).padStart(2, '0');
    return `${valor.getFullYear()}-${mes}-${dia}`;
  }
  return String(valor).slice(0, 10);
}

export async function avaliarComercial(
  fatos: FatosComerciais,
  opcoes: { conjunto?: 'v2' | 'v3'; hoje?: string } = {},
): Promise<AvaliacaoComercial> {
  const hoje = opcoes.hoje ?? new Date().toISOString().slice(0, 10);
  const conjunto = opcoes.conjunto ?? 'v2';
  const [limite, canais, municipiosTerritorio, produtos, condicoesCanonica, conflitosPendentes] = await Promise.all([
    limiteConfigurado(),
    comercialRepo.listarCanaisOficiais(),
    comercialRepo.listarMunicipiosDoTerritorio(),
    produtosRepo.listar(false),
    catalogoRepo.listarCondicoes(),
    catalogoRepo.listarConflitos('pendente'),
  ]);

  const classificacao = classificarFaturamento(fatos, limite);
  const cidade = fatos.cidade ?? null;
  const uf = fatos.uf ?? null;
  const cidadeNormalizada = normalizarCidade(cidade ?? '');
  const municipios = cidadeNormalizada
    ? await comercialRepo.buscarMunicipios(cidadeNormalizada, uf)
    : [];

  const territorio = validarTerritorio(
    cidade,
    municipios.map((municipio) => ({
      codigoIbge: municipio.codigo_ibge,
      nome: municipio.nome,
      uf: municipio.uf,
    })),
    municipiosTerritorio,
    { uf, tonNacional: true },
  );

  const intencao = decidirIntencao({
    tipoCliente: normalizarTipoCliente(fatos.tipoCliente),
    intencao: fatos.intencao ?? 'indefinida',
    marcaInteresse: fatos.marcaInteresse ?? null,
    faturamentoConhecido: fatos.faturamentoInformado != null
      || fatos.volumeCartaoMensal != null
      || fatos.faturamentoTotal != null,
    canais: canais.map((canal) => ({
      id: canal.id,
      marca: canal.marca,
      tipo: canal.tipo,
      rotulo: canal.rotulo,
      telefone: canal.telefone,
      url: canal.url,
      validadoEm: canal.validado_em,
      ativo: canal.ativo,
    })),
  });

  const canalStone = canais.find((canal) => canal.marca === 'stone'
    && (canal.tipo === 'relacionamento' || canal.tipo === 'backoffice')
    && canalValido({
      id: canal.id, marca: canal.marca, tipo: canal.tipo, rotulo: canal.rotulo,
      telefone: canal.telefone, url: canal.url, validadoEm: canal.validado_em, ativo: canal.ativo,
    }));
  const canalEncaminhamento = canalStone
    ? {
        id: canalStone.id, marca: canalStone.marca, tipo: canalStone.tipo, rotulo: canalStone.rotulo,
        telefone: canalStone.telefone, url: canalStone.url, validadoEm: canalStone.validado_em, ativo: canalStone.ativo,
      }
    : null;

  const perfilDefinido = classificacao.perfil !== 'indefinido';
  const comercial = intencao.comercial && intencao.rota === 'funil_comercial';
  const funil = comercial && perfilDefinido ? funilDoPerfil(classificacao.perfil) : null;

  let estagioInicial: EstagioFunil | null = null;
  if (comercial) {
    estagioInicial = !perfilDefinido
      ? 'em_qualificacao'
      : classificacao.perfil === 'stone' && territorio.resultado === 'fora'
        ? 'fora_do_territorio'
        : estagioInicialDoFunil(classificacao.perfil as 'ton' | 'stone');
  }

  const territorioOk = classificacao.perfil !== 'stone' || territorio.resultado === 'dentro';
  const podeApresentarOferta = comercial
    && classificacao.podeApresentarOferta
    && territorioOk
    && (!intencao.exigeTerritorio || territorio.resultado === 'dentro');
  const podeCriarOportunidadeStone = comercial
    && classificacao.perfil === 'stone'
    && territorio.resultado === 'dentro'
    && classificacao.status === 'definido';

  const proximaAcao = comercial
    ? !perfilDefinido ? 'coletar_faturamento'
      : classificacao.perfil === 'stone' && territorio.resultado === 'desconhecido' ? 'esclarecer_cidade'
        : classificacao.perfil === 'stone' && territorio.resultado === 'fora'
          ? canalEncaminhamento ? 'encaminhar_canal_oficial' : 'intervencao_humana'
          : proximaAcaoPermitida(classificacao.perfil as Funil, estagioInicial ?? 'novo')
    : intencao.rota === 'canal_oficial' ? 'encaminhar_canal_oficial'
      : intencao.rota === 'banco_curriculos' ? 'enviar_banco_curriculos'
        : 'intervencao_humana';

  const contextoIA = montarContextoIA({
    fatos: fatos as unknown as Record<string, unknown> & { faturamentoInformado?: string | number | null },
    classificacao,
    territorio,
    intencao,
    funil,
    estagioAtual: estagioInicial,
    proximaAcaoPermitida: proximaAcao,
    canalEncaminhamento,
  });

  const mapaProdutos = new Map(produtos.map((produto) => [produto.id, produto]));
  const conflitoChaves = new Set(conflitosPendentes.map((item) => `${item.produto_id}:${item.modalidade}`));
  const condicoesAprovadas = condicoesCanonica.filter((condicao) => {
    if (condicao.estado !== 'publicado') return false;
    if (conflitoChaves.has(`${condicao.produto_id}:${condicao.modalidade}`)) return false;
    const inicio = dataISO(condicao.vigencia_inicio);
    const fim = dataISO(condicao.vigencia_fim);
    return (!inicio || inicio <= hoje) && (!fim || fim >= hoje);
  });
  const ofertaTonVigente = condicoesAprovadas.some((condicao) => {
    const produto = mapaProdutos.get(condicao.produto_id);
    return produto?.marca === 'ton'
      && condicao.modalidade === 'ton_convencional'
      && condicao.valor_tabela !== null;
  });
  const linkTonConfigurado = condicoesAprovadas.some((condicao) => {
    const produto = mapaProdutos.get(condicao.produto_id);
    return produto?.marca === 'ton'
      && condicao.modalidade === 'ton_convencional'
      && Boolean(
        condicao.link_contratacao_efetivo || condicao.link_contratacao
        || condicao.link_cartao_efetivo || condicao.link_cartao,
      );
  });
  const contextoV3 = montarContextoV3({
    fatos: {
      nome: fatos.nome ?? null,
      segmento: fatos.segmento ?? null,
      cidade: fatos.cidade ?? null,
      uf: fatos.uf ?? null,
      negocioEmOperacao: fatos.negocioEmOperacao ?? null,
      volumeCartaoMensal: fatos.volumeCartaoMensal != null ? Number(fatos.volumeCartaoMensal) : null,
      volumeCartaoProjetado: fatos.volumeCartaoProjetado != null ? Number(fatos.volumeCartaoProjetado) : null,
      faturamentoTotal: fatos.faturamentoTotal != null ? Number(fatos.faturamentoTotal) : null,
      marcaAtual: fatos.marcaAtual ?? null,
      marcaDesejada: fatos.marcaDesejada ?? null,
      marcaMencionada: fatos.marcaMencionada ?? null,
      marcaInteresse: fatos.marcaInteresse ?? null,
      mesmoCpfTon: fatos.mesmoCpfTon ?? null,
      preferenciaAtendimento: fatos.preferenciaAtendimento ?? null,
      modelo: fatos.modelo ?? null,
      objecao: fatos.objecao ?? null,
      objecoes: fatos.objecoes ?? [],
      tentativasObjecao: fatos.tentativasObjecao ?? null,
      produtosApresentados: fatos.produtosApresentados ?? [],
      orcamento: fatos.orcamento != null ? Number(fatos.orcamento) : null,
      ultimaProposta: fatos.ultimaProposta ?? null,
      intencaoCompra: fatos.intencaoCompra ?? null,
      linkSolicitado: fatos.linkSolicitado ?? null,
      estadoPedido: fatos.estadoPedido ?? null,
      acoesRealizadas: fatos.acoesRealizadas ?? [],
      origem: fatos.origem ?? null,
    },
    classificacao,
    intencao,
    territorio,
    tipoCliente: intencao.tipoCliente,
    estagio: estagioInicial,
    objecao: fatos.objecao ?? null,
  });
  // No V3, a recomendação padrão da Ton é a T3 Smart. O cliente não precisa
  // repetir o modelo quando o backend já identificou o perfil Ton.
  const produtoSugerido = contextoV3.fluxo.startsWith('ton') && classificacao.perfil === 'ton'
    ? produtos.find((produto) => produto.ativo && produto.codigo === 't3_smart')
      ?? produtos.find((produto) => produto.ativo && produto.marca === 'ton')
      ?? null
    : null;
  const produtoParaPreco = fatos.modelo
    ? produtoDoTermo(produtos, fatos.modelo) ?? produtoSugerido
    : produtoSugerido;
  const resTon = produtoParaPreco
    ? await catalogoRepo.buscarCondicaoVigente(produtoParaPreco.id, 'ton_convencional', hoje)
    : { condicao: null, conflitoPendente: false };
  const condicaoTon = resTon.conflitoPendente ? null : resTon.condicao;
  const precoV3 = Boolean(condicaoTon?.valor_tabela !== null && condicaoTon?.valor_tabela !== undefined);
  const linkV3 = Boolean(
    condicaoTon?.link_contratacao_efetivo || condicaoTon?.link_contratacao
    || condicaoTon?.link_cartao_efetivo || condicaoTon?.link_cartao,
  );
  const produtoProntaEntrega = contextoV3.fluxo === 'ton_pronta_entrega'
    ? produtos.find((produto) => produto.codigo === 't3_smart' && produto.ativo) ?? null
    : null;
  const resPe = produtoProntaEntrega
    ? await catalogoRepo.buscarCondicaoVigente(produtoProntaEntrega.id, 'ton_pronta_entrega', hoje)
    : { condicao: null, conflitoPendente: false };
  const condicaoProntaEntrega = resPe.conflitoPendente ? null : resPe.condicao;
  const estoqueProntaEntrega = produtoProntaEntrega
    ? await v3Repo.obterEstoque(produtoProntaEntrega.id)
    : null;
  const versoesComerciais = [condicaoTon, condicaoProntaEntrega]
    .filter((item): item is catalogoRepo.CatalogoCondicaoRow => Boolean(item))
    .map((item) => ({
      produtoId: item.produto_id,
      produtoCodigo: item.produto_codigo ?? mapaProdutos.get(item.produto_id)?.codigo ?? '',
      modalidade: item.modalidade,
      condicaoId: item.id,
      versao: item.versao_atual,
    }));
  const permissoes = permissoesV3({
    contexto: contextoV3,
    classificacao,
    territorio,
    tipoCliente: intencao.tipoCliente,
    estagio: estagioInicial,
    produtoSolicitado: fatos.modelo ?? produtoSugerido?.nome ?? null,
    precoConfigurado: conjunto === 'v3' ? precoV3 : ofertaTonVigente,
    linkConvencionalConfigurado: conjunto === 'v3' ? linkV3 : linkTonConfigurado,
    linkDiretoConfigurado: Boolean(
      condicaoProntaEntrega?.link_contratacao_efetivo || condicaoProntaEntrega?.link_contratacao
      || condicaoProntaEntrega?.link_cartao_efetivo || condicaoProntaEntrega?.link_cartao,
    ),
    estoqueConfirmado: Boolean(condicaoProntaEntrega && estoqueProntaEntrega
      && estoqueProntaEntrega.disponivel > 0),
    canalOficialValidado: Boolean(canalEncaminhamento),
    fechamentoConfirmado: fatos.estadoPedido === 'dados_confirmados',
    intencaoCompraConfirmada: fatos.intencaoCompra === true,
  });

  return {
    classificacao,
    territorio,
    intencao,
    funil,
    estagioInicial,
    proximaAcao,
    podeApresentarOferta,
    podeCriarOportunidadeStone,
    canalEncaminhamento,
    contextoIA,
    contextoV3,
    permissoesV3: permissoes,
    produtoSugerido: produtoSugerido
      ? { id: produtoSugerido.id, codigo: produtoSugerido.codigo, nome: produtoSugerido.nome }
      : null,
    versoesComerciais,
    conflitosPendentes: conflitosPendentes.length,
    conjunto,
  };
}

function estagioInicialDoFunil(perfil: 'ton' | 'stone'): EstagioFunil {
  return estagioInicial(perfil);
}

function intencaoLegada(intencao: IntencaoComercial): string {
  if (intencao === 'nova_contratacao' || intencao === 'contratacao_adicional') return 'contratar';
  if (intencao === 'relacionamento') return 'duvida';
  return intencao;
}

export interface ResultadoPersistencia {
  lead: Awaited<ReturnType<typeof comercialRepo.criarOuAtualizarLead>>;
  avaliacao: AvaliacaoComercial;
  reclassificado: boolean;
  oportunidadeStone: { id: string; criada: boolean } | null;
}

export async function persistirAvaliacao(
  fatos: FatosComerciais & { telefone: string },
  opcoes: { atorId?: string | null; manual?: boolean; justificativa?: string | null } = {},
): Promise<ResultadoPersistencia> {
  const telefone = normalizarTelefone(fatos.telefone ?? '');
  if (!telefone) {
    throw new HttpError(422, 'Dados inválidos', 'Informe o telefone do lead', 'urn:maria-clara:validacao');
  }

  const anterior = await comercialRepo.buscarLeadPorTelefone(telefone);
  const fatosAvaliados: FatosComerciais = {
    ...fatos,
    tipoCliente: fatos.tipoCliente ?? anterior?.tipo_cliente ?? 'indefinido',
  };
  const avaliacao = await avaliarComercial(fatosAvaliados);
  const perfilAnterior = anterior?.perfil ?? 'indefinido';
  const comparacao = compararClassificacao(perfilAnterior, avaliacao.classificacao.perfil, opcoes.manual);

  if (comparacao.exigeJustificativa && !opcoes.justificativa?.trim()) {
    throw new HttpError(
      422,
      'Justificativa obrigatória',
      'Reclassificação manual exige justificativa e preserva o histórico anterior',
      'urn:maria-clara:validacao',
    );
  }

  const lead = await comercialRepo.criarOuAtualizarLead({
    telefone,
    nome: fatos.nome ?? null,
    estabelecimento: fatos.estabelecimento ?? null,
    cidade: fatos.cidade ?? null,
    uf: fatos.uf ?? null,
    municipioId: avaliacao.territorio?.municipio?.codigoIbge ?? null,
    territorioOk: avaliacao.territorio
      ? avaliacao.territorio.resultado === 'dentro'
      : null,
    tipoCliente: avaliacao.intencao.tipoCliente,
    intencaoLegada: intencaoLegada(avaliacao.intencao.intencao),
    intencaoDetalhada: avaliacao.intencao.intencao,
    negocioEmOperacao: fatos.negocioEmOperacao ?? null,
    faturamentoInformado: fatos.faturamentoInformado != null ? Number(fatos.faturamentoInformado) : null,
    faturamentoMin: fatos.faturamentoMin != null ? Number(fatos.faturamentoMin) : null,
    faturamentoMax: fatos.faturamentoMax != null ? Number(fatos.faturamentoMax) : null,
    faturamentoBase: avaliacao.classificacao.faturamentoBase,
    faturamentoProjetado: fatos.faturamentoProjetado != null ? Number(fatos.faturamentoProjetado) : null,
    // Atendimento não comercial não abre funil novo. Se o lead já era cliente
    // classificado, o perfil existente é preservado em vez de ser rebaixado.
    perfil: avaliacao.funil
      ? avaliacao.classificacao.perfil
      : anterior?.perfil ?? 'indefinido',
    marcaInteresse: fatos.marcaInteresse ?? null,
    classificacaoStatus: avaliacao.classificacao.status,
    territorioResultado: avaliacao.territorio?.resultado ?? null,
    proximaAcao: avaliacao.proximaAcao,
    iniciarFunil: Boolean(avaliacao.funil) || Boolean(anterior && anterior.perfil !== 'indefinido'),
    estagioInicial: avaliacao.estagioInicial ?? undefined,
  });

  await comercialRepo.registrarClassificacao({
    leadId: lead.id,
    perfilAnterior,
    perfilNovo: avaliacao.classificacao.perfil,
    status: avaliacao.classificacao.status,
    limite: avaliacao.classificacao.limite,
    faturamentoBase: avaliacao.classificacao.faturamentoBase,
    fonte: avaliacao.classificacao.fonteFaturamento,
    motivo: avaliacao.classificacao.motivo,
    contraditorio: avaliacao.classificacao.contraditorio,
    justificativa: opcoes.justificativa ?? null,
    fatos,
    atorId: opcoes.atorId ?? null,
  });

  await comercialRepo.registrarIntencao({
    leadId: lead.id,
    tipoCliente: avaliacao.intencao.tipoCliente,
    intencao: avaliacao.intencao.intencao,
    marcaInteresse: avaliacao.intencao.marcaFluxo,
    rota: avaliacao.intencao.rota,
    canalId: avaliacao.intencao.canal?.id ?? null,
    motivo: avaliacao.intencao.motivo,
  });

  if (comparacao.reclassificado && anterior) {
    await comercialRepo.cancelarAcoesPendentes(lead.id, `reclassificacao_${perfilAnterior}_para_${avaliacao.classificacao.perfil}`);
    if (perfilAnterior === 'stone' && avaliacao.classificacao.perfil !== 'stone') {
      await comercialRepo.cancelarOportunidadeStone(lead.id);
    }
  }

  let oportunidadeStone: { id: string; criada: boolean } | null = null;
  if (avaliacao.podeCriarOportunidadeStone && avaliacao.funil === 'stone') {
    oportunidadeStone = await comercialRepo.upsertOportunidadeStone({
      leadId: lead.id,
      estabelecimento: fatos.estabelecimento ?? null,
      cidade: fatos.cidade ?? null,
      faturamento: avaliacao.classificacao.faturamentoBase,
      preferencia: fatos.preferenciaAtendimento ?? 'indefinida',
      disponibilidade: fatos.disponibilidade ?? null,
      observacoes: fatos.observacoes ?? null,
    });
  }

  if ((!anterior && avaliacao.funil) || (anterior && comparacao.reclassificado && avaliacao.funil)) {
    await comercialRepo.registrarTransicao({
      leadId: lead.id,
      funil: avaliacao.funil,
      anterior: anterior?.perfil === 'ton' ? anterior.estagio_ton : anterior?.perfil === 'stone' ? anterior.estagio_stone : null,
      novo: avaliacao.estagioInicial ?? 'novo',
      motivo: comparacao.reclassificado ? 'reclassificacao_comercial' : 'abertura_funil',
      atorId: opcoes.atorId ?? null,
    });
  }

  return {
    lead,
    avaliacao,
    reclassificado: comparacao.reclassificado,
    oportunidadeStone,
  };
}

export async function executarTransicao(
  leadId: string,
  para: EstagioFunil,
  opcoes: { funil?: Funil; motivo?: string | null; atorId?: string | null } = {},
): Promise<{ lead: NonNullable<Awaited<ReturnType<typeof comercialRepo.atualizarEstagio>>>; transicao: ReturnType<typeof validarTransicao>; oportunidadeStone: { id: string; criada: boolean } | null }> {
  const lead = await comercialRepo.buscarLeadPorId(leadId);
  if (!lead) throw new HttpError(404, 'Lead não encontrado', leadId, 'urn:maria-clara:nao-encontrado');

  const funil = opcoes.funil ?? funilDoPerfil(lead.perfil);
  if (!funil) {
    throw new HttpError(422, 'Classificação indefinida', 'Não é possível iniciar funil sem perfil definido', 'urn:maria-clara:classificacao-indefinida');
  }

  const atual = funil === 'ton' ? lead.estagio_ton : lead.estagio_stone;
  if (!atual) {
    throw new HttpError(422, 'Funil não iniciado', 'O lead ainda não possui estágio neste funil', 'urn:maria-clara:funil-nao-iniciado');
  }

  const territorioDentro = lead.territorio_resultado === 'dentro';
  const oportunidadeExistente = funil === 'stone' ? await comercialRepo.buscarOportunidadeStone(lead.id) : null;
  const transicao = validarTransicao(funil, atual as EstagioFunil, para, {
    motivo: opcoes.motivo ?? null,
    territorioDentro,
    oportunidadeJaExiste: Boolean(oportunidadeExistente),
  });

  if (!transicao.permitida) {
    throw new HttpError(422, 'Transição não permitida', `${atual} -> ${para}: ${transicao.motivo}`, 'urn:maria-clara:transicao-proibida');
  }

  if (transicao.exigeMotivo && !opcoes.motivo?.trim()) {
    throw new HttpError(422, 'Motivo obrigatório', 'Informe o motivo da perda, encerramento ou reclassificação', 'urn:maria-clara:validacao');
  }

  if (funil === 'stone' && para === 'aguardando_comercial' && !territorioDentro) {
    throw new HttpError(422, 'Território inválido', 'Oportunidade Stone exige município dentro do território', 'urn:maria-clara:fora-do-territorio');
  }

  let oportunidadeStone = oportunidadeExistente ? { id: oportunidadeExistente.id, criada: false } : null;
  if (transicao.criaOportunidadeStone) {
    oportunidadeStone = await comercialRepo.upsertOportunidadeStone({
      leadId: lead.id,
      estabelecimento: lead.estabelecimento,
      cidade: lead.cidade,
      faturamento: lead.faturamento_base ? Number(lead.faturamento_base) : null,
      preferencia: 'indefinida',
      disponibilidade: null,
      observacoes: null,
    });
  }

  if (transicao.cancelaAcoesPendentes) {
    await comercialRepo.cancelarAcoesPendentes(lead.id, `transicao_${atual}_para_${para}`);
  }

  const atualizado = await comercialRepo.atualizarEstagio(
    lead.id,
    funil,
    para,
    proximaAcaoPermitida(funil, para),
    para === 'perdido' ? opcoes.motivo ?? null : null,
  );

  await comercialRepo.registrarTransicao({
    leadId: lead.id,
    funil,
    anterior: atual,
    novo: para,
    motivo: opcoes.motivo ?? transicao.motivo,
    atorId: opcoes.atorId ?? null,
  });

  return { lead: atualizado!, transicao, oportunidadeStone };
}

export async function criarSnapshotTaxa(
  taxaId: string,
  opcoes: { leadId?: string | null; atorId?: string | null } = {},
): Promise<{ id: string; criada: boolean; hash: string }> {
  const taxa = await taxasRepo.buscar(taxaId);
  if (!taxa) throw new HttpError(404, 'Taxa não encontrada', taxaId, 'urn:maria-clara:nao-encontrado');

  const dados = {
    taxaId: taxa.id,
    plano: taxa.plano,
    bandeira: taxa.bandeira,
    prazo: taxa.prazo,
    modalidade: taxa.modalidade,
    parcelas: taxa.parcelas,
    faixaId: taxa.faixa_id,
    periodo: taxa.periodo,
    percentual: taxa.percentual,
    vigenciaInicio: taxa.vigencia_inicio,
    vigenciaFim: taxa.vigencia_fim,
    promocaoInicio: taxa.promocao_inicio,
    promocaoFim: taxa.promocao_fim,
    fonte: taxa.fonte,
    estado: taxa.estado,
  };
  const hash = createHash('sha256').update(JSON.stringify(dados)).digest('hex');
  const snapshot = await comercialRepo.salvarSnapshotTaxa({
    taxaId,
    leadId: opcoes.leadId ?? null,
    dados,
    hash,
    atorId: opcoes.atorId ?? null,
  });
  return { ...snapshot, hash };
}

export async function criarAcaoPendenteParaTeste(leadId: string, tipo: string, chave: string): Promise<void> {
  await comercialRepo.criarAcaoPendente(leadId, tipo, chave);
}
