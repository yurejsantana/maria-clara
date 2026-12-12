import type {
  catalogoRepo, cuponsRepo, ofertasRepo, produtosRepo, taxasRepo, treinamentoRepo,
} from '@maria-clara/db';

export function produtoParaJson(produto: produtosRepo.ProdutoRow) {
  return {
    id: produto.id,
    codigo: produto.codigo,
    marca: produto.marca,
    nome: produto.nome,
    descricao: produto.descricao,
    caracteristicas: produto.caracteristicas ?? [],
    beneficios: produto.beneficios ?? [],
    diferenciais: produto.diferenciais ?? [],
    garantia: {
      autorizada: Boolean(produto.garantia?.autorizada),
      prazo: produto.garantia?.prazo ?? null,
      descricao: produto.garantia?.descricao ?? null,
      condicoes: produto.garantia?.condicoes ?? null,
    },
    disponivelProntaEntrega: Boolean(produto.disponivel_pronta_entrega),
    prioridade: produto.prioridade,
    ativo: produto.ativo,
    criadoEm: produto.criado_em,
    atualizadoEm: produto.atualizado_em,
  };
}

export function midiaParaJson(midia: produtosRepo.MidiaRow) {
  return {
    id: midia.id,
    produtoId: midia.produto_id,
    tipo: midia.tipo,
    caminho: midia.caminho,
    url: midia.url,
    textoAlt: midia.texto_alt,
    ordem: midia.ordem,
    oficial: Boolean(midia.oficial),
    criadoEm: midia.criado_em,
  };
}

export function condicaoCatalogoParaJson(condicao: catalogoRepo.CatalogoCondicaoRow) {
  const valorTabela = condicao.valor_tabela !== null ? Number(condicao.valor_tabela) : null;
  const descontoPercentual = Number(condicao.desconto_percentual ?? 0);
  const descontoValor = Number(condicao.desconto_valor ?? 0);
  const valorFinal = condicao.valor_final !== null ? Number(condicao.valor_final) : null;
  const parcelasMax = condicao.parcelas_max ?? 12;
  const jurosPercentual = Number(condicao.juros_percentual ?? 0);
  const valorParcela = valorFinal !== null && parcelasMax > 0 && jurosPercentual === 0
    ? Number((valorFinal / parcelasMax).toFixed(2))
    : null;
  const linkContratacaoEfetivo = condicao.link_contratacao_efetivo ?? condicao.link_contratacao;
  const linkCartaoEfetivo = condicao.link_cartao_efetivo ?? condicao.link_cartao;

  return {
    id: condicao.id,
    produtoId: condicao.produto_id,
    produtoNome: condicao.produto_nome,
    produtoCodigo: condicao.produto_codigo,
    produtoMarca: condicao.produto_marca,
    modalidade: condicao.modalidade,
    rotuloModalidade: condicao.rotulo_modalidade,
    referenciaCondicaoId: condicao.referencia_condicao_id,
    compartilharLink: Boolean(condicao.compartilhar_link),
    valorTabela,
    tipoDesconto: condicao.tipo_desconto,
    descontoPercentual,
    descontoValor,
    valorFinal,
    parcelasMax,
    condicoesParcelamento: condicao.condicoes_parcelamento,
    valorParcela,
    jurosPercentual,
    freteGratis: Boolean(condicao.frete_gratis),
    freteValor: Number(condicao.frete_valor ?? 0),
    condicoesEntrega: condicao.condicoes_entrega,
    prazoMinDias: condicao.prazo_min_dias,
    prazoMaxDias: condicao.prazo_max_dias,
    linkContratacao: condicao.link_contratacao,
    linkContratacaoEfetivo,
    linkCartao: condicao.link_cartao,
    linkCartaoEfetivo,
    cupom: condicao.cupom,
    pixChaveMascarada: condicao.pix_chave_mascarada,
    pixBeneficiario: condicao.pix_beneficiario,
    territorio: condicao.territorio ?? [],
    aplicativos: condicao.aplicativos ?? {},
    canais: condicao.canais ?? {},
    simulacao: Boolean(condicao.simulacao),
    estado: condicao.estado,
    ativo: condicao.estado !== 'inativo',
    vigenciaInicio: condicao.vigencia_inicio,
    vigenciaFim: condicao.vigencia_fim,
    versaoAtual: condicao.versao_atual,
    origemMigracao: condicao.origem_migracao,
    ofertaLegadaId: condicao.oferta_legada_id,
    condicaoV3Id: condicao.condicao_v3_id,
    criadoEm: condicao.criado_em,
    atualizadoEm: condicao.atualizado_em,
  };
}

export function condicaoVersaoParaJson(versao: catalogoRepo.CatalogoCondicaoVersaoRow) {
  return {
    id: versao.id,
    condicaoId: versao.condicao_id,
    produtoId: versao.produto_id,
    modalidade: versao.modalidade,
    versao: versao.versao,
    estado: versao.estado,
    valorFinal: versao.valor_final !== null ? Number(versao.valor_final) : null,
    dados: versao.dados,
    motivo: versao.motivo,
    criadaPor: versao.criada_por,
    autor: versao.autor ?? null,
    criadaEm: versao.criada_em,
  };
}

export function conflitoCatalogoParaJson(conflito: catalogoRepo.CatalogoConflitoRow) {
  return {
    id: conflito.id,
    produtoId: conflito.produto_id,
    produtoNome: conflito.produto_nome,
    produtoCodigo: conflito.produto_codigo,
    modalidade: conflito.modalidade,
    ofertaLegadaId: conflito.oferta_legada_id,
    condicaoV3Id: conflito.condicao_v3_id,
    camposDivergentes: conflito.campos_divergentes ?? [],
    snapshotOferta: conflito.snapshot_oferta ?? {},
    snapshotV3: conflito.snapshot_v3 ?? {},
    status: conflito.status,
    origemEscolhida: conflito.origem_escolhida,
    resolucao: conflito.resolucao,
    resolvidoPor: conflito.resolvido_por,
    resolvidoEm: conflito.resolvido_em,
    criadoEm: conflito.criado_em,
  };
}

export function exemploTreinamentoParaJson(exemplo: treinamentoRepo.ExemploTreinamentoRow) {
  return {
    id: exemplo.id,
    origem: exemplo.origem,
    sessaoTesteId: exemplo.sessao_teste_id,
    homologacaoResultadoId: exemplo.homologacao_resultado_id,
    mensagemCliente: exemplo.mensagem_cliente,
    respostaOriginal: exemplo.resposta_original,
    respostaDesejada: exemplo.resposta_desejada,
    explicacao: exemplo.explicacao,
    marca: exemplo.marca,
    fluxo: exemplo.fluxo,
    categoria: exemplo.categoria,
    contexto: exemplo.contexto,
    tags: exemplo.tags ?? [],
    status: exemplo.status,
    ativo: exemplo.status === 'aprovado',
    versao: exemplo.versao,
    aprovadoPor: exemplo.aprovado_por,
    aprovadoEm: exemplo.aprovado_em,
    criadoPor: exemplo.criado_por,
    criadoEm: exemplo.criado_em,
    atualizadoEm: exemplo.atualizado_em,
  };
}

export function ofertaParaJson(oferta: ofertasRepo.OfertaRow & { produto_nome?: string; produto_codigo?: string }) {
  return {
    id: oferta.id,
    produtoId: oferta.produto_id,
    produtoNome: oferta.produto_nome,
    produtoCodigo: oferta.produto_codigo,
    valorTabela: oferta.valor_tabela,
    descontoPercentual: oferta.desconto_percentual,
    valorFinal: oferta.valor_final,
    parcelasMax: oferta.parcelas_max,
    linkContratacao: oferta.link_contratacao,
    cupom: oferta.cupom,
    vigenciaInicio: oferta.vigencia_inicio,
    vigenciaFim: oferta.vigencia_fim,
    estado: oferta.estado,
    ativo: oferta.ativo,
    atualizadoEm: oferta.atualizado_em,
  };
}

export function versaoParaJson(versao: ofertasRepo.VersaoRow) {
  return {
    id: versao.id,
    ofertaId: versao.oferta_id,
    versao: versao.versao,
    dados: versao.dados,
    valorFinal: versao.valor_final,
    criadaEm: versao.criada_em,
  };
}

export function taxaParaJson(taxa: taxasRepo.TaxaRow) {
  return {
    id: taxa.id,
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
    regulamentoId: taxa.regulamento_id,
    estado: taxa.estado,
    ativo: taxa.ativo,
  };
}

export function cupomParaJson(cupom: cuponsRepo.CupomRow) {
  return {
    id: cupom.id,
    ofertaId: cupom.oferta_id,
    produtoId: cupom.produto_id,
    condicaoId: cupom.condicao_id,
    codigo: cupom.codigo,
    tipo: cupom.tipo,
    valor: cupom.valor,
    vigenciaInicio: cupom.vigencia_inicio,
    vigenciaFim: cupom.vigencia_fim,
    limiteUsos: cupom.limite_usos,
    usos: cupom.usos,
    estado: cupom.estado,
    descricao: cupom.descricao,
    criadoEm: cupom.criado_em,
  };
}
