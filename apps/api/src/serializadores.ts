import type { cuponsRepo, ofertasRepo, produtosRepo, taxasRepo } from '@maria-clara/db';

export function produtoParaJson(produto: produtosRepo.ProdutoRow) {
  return {
    id: produto.id,
    codigo: produto.codigo,
    marca: produto.marca,
    nome: produto.nome,
    descricao: produto.descricao,
    caracteristicas: produto.caracteristicas,
    beneficios: produto.beneficios,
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
    criadoEm: midia.criado_em,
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
