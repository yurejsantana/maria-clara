import Decimal from 'decimal.js';

export const LIMITE_STONE_PADRAO = 10_000;

export type PerfilComercial = 'indefinido' | 'ton' | 'stone';
export type FonteFaturamento = 'informado' | 'projetado' | 'faixa' | 'ausente';

export interface FatosFaturamento {
  negocioEmOperacao?: boolean | null;
  /** Vendas mensais no cartão; tem precedência sobre o faturamento total. */
  volumeCartaoMensal?: Decimal.Value | null;
  volumeCartaoProjetado?: Decimal.Value | null;
  faturamentoInformado?: Decimal.Value | null;
  faturamentoProjetado?: Decimal.Value | null;
  faturamentoMin?: Decimal.Value | null;
  faturamentoMax?: Decimal.Value | null;
  faixaMin?: Decimal.Value | null;
  faixaMax?: Decimal.Value | null;
}

export interface ResultadoClassificacao {
  perfil: PerfilComercial;
  status: 'definido' | 'em_qualificacao';
  limite: number;
  faturamentoBase: number | null;
  fonteFaturamento: FonteFaturamento;
  motivo: string;
  camposFaltantes: string[];
  contraditorio: boolean;
  podeApresentarOferta: boolean;
}

function numero(valor: Decimal.Value | null | undefined): Decimal | null {
  if (valor === null || valor === undefined || valor === '') return null;
  try {
    const convertido = new Decimal(valor);
    return convertido.isFinite() ? convertido : null;
  } catch {
    return null;
  }
}

function positivoOuNulo(valor: Decimal | null): Decimal | null {
  return valor !== null && valor.greaterThanOrEqualTo(0) ? valor : null;
}

/**
 * Classificação determinística. O limite é sempre recebido por parâmetro para
 * que a configuração editável `classificacao.limite_stone` seja a única fonte.
 */
export function classificarFaturamento(
  fatos: FatosFaturamento,
  limiteInformado: Decimal.Value = LIMITE_STONE_PADRAO,
): ResultadoClassificacao {
  const limiteDecimal = numero(limiteInformado);
  const limite = limiteDecimal && limiteDecimal.greaterThanOrEqualTo(0)
    ? limiteDecimal.toNumber()
    : LIMITE_STONE_PADRAO;

  const volumeCartao = positivoOuNulo(numero(fatos.volumeCartaoMensal));
  const volumeCartaoProjetado = positivoOuNulo(numero(fatos.volumeCartaoProjetado));
  const informado = volumeCartao ?? positivoOuNulo(numero(fatos.faturamentoInformado));
  const projetado = volumeCartaoProjetado ?? positivoOuNulo(numero(fatos.faturamentoProjetado));
  const minimo = positivoOuNulo(numero(fatos.faturamentoMin));
  const maximo = positivoOuNulo(numero(fatos.faturamentoMax));
  const faixaMin = positivoOuNulo(numero(fatos.faixaMin));
  const faixaMax = positivoOuNulo(numero(fatos.faixaMax));

  const camposFaltantes: string[] = [];
  type ResultadoParcial = Omit<ResultadoClassificacao, 'limite' | 'podeApresentarOferta'>;
  const base = (resultado: ResultadoParcial): ResultadoClassificacao => ({
    ...resultado,
    limite,
    camposFaltantes: resultado.camposFaltantes,
    podeApresentarOferta: resultado.perfil !== 'indefinido' && resultado.status === 'definido',
  });

  if (minimo && maximo && minimo.greaterThan(maximo)) {
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'faixa', motivo: 'faixa_contraditoria', contraditorio: true,
      camposFaltantes: ['faturamento'],
    });
  }

  if (informado && minimo && informado.lessThan(minimo)) {
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: informado.toNumber(),
      fonteFaturamento: 'informado', motivo: 'faturamento_contraditorio', contraditorio: true,
      camposFaltantes: ['faturamento'],
    });
  }

  if (informado && maximo && informado.greaterThan(maximo)) {
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: informado.toNumber(),
      fonteFaturamento: 'informado', motivo: 'faturamento_contraditorio', contraditorio: true,
      camposFaltantes: ['faturamento'],
    });
  }

  const naoInaugurado = fatos.negocioEmOperacao === false;
  let escolhido: Decimal | null = null;
  let fonte: FonteFaturamento = 'ausente';

  // Negócio ainda não inaugurado só pode ser classificado pelo faturamento
  // projetado. O faturamento atual informado não substitui essa projeção.
  if (naoInaugurado && !projetado) {
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'ausente', motivo: 'projetado_ausente', contraditorio: false,
      camposFaltantes: ['faturamento_projetado'],
    });
  }

  if (naoInaugurado && projetado) {
    escolhido = projetado;
    fonte = 'projetado';
  } else if (informado) {
    escolhido = informado;
    fonte = 'informado';
  } else if (minimo && maximo) {
    if (maximo.lessThan(limite)) {
      return base({
        perfil: 'ton', status: 'definido', faturamentoBase: maximo.toNumber(),
        fonteFaturamento: 'faixa', motivo: 'faixa_inteiramente_ton', contraditorio: false,
        camposFaltantes: [],
      });
    }
    if (minimo.greaterThanOrEqualTo(limite)) {
      return base({
        perfil: 'stone', status: 'definido', faturamentoBase: minimo.toNumber(),
        fonteFaturamento: 'faixa', motivo: 'faixa_inteiramente_stone', contraditorio: false,
        camposFaltantes: [],
      });
    }
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'faixa', motivo: 'faixa_ambigua', contraditorio: false,
      camposFaltantes: ['faturamento_aproximado'],
    });
  } else if (minimo) {
    if (minimo.greaterThanOrEqualTo(limite)) {
      return base({
        perfil: 'stone', status: 'definido', faturamentoBase: minimo.toNumber(),
        fonteFaturamento: 'faixa', motivo: 'minimo_acima_do_limite', contraditorio: false,
        camposFaltantes: [],
      });
    }
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'faixa', motivo: 'faixa_ambigua', contraditorio: false,
      camposFaltantes: ['faturamento_aproximado'],
    });
  } else if (maximo) {
    if (maximo.lessThan(limite)) {
      return base({
        perfil: 'ton', status: 'definido', faturamentoBase: maximo.toNumber(),
        fonteFaturamento: 'faixa', motivo: 'maximo_abaixo_do_limite', contraditorio: false,
        camposFaltantes: [],
      });
    }
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'faixa', motivo: 'faixa_ambigua', contraditorio: false,
      camposFaltantes: ['faturamento_aproximado'],
    });
  } else if (faixaMin && faixaMax) {
    if (faixaMin.greaterThan(faixaMax)) {
      return base({
        perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
        fonteFaturamento: 'faixa', motivo: 'faixa_contraditoria', contraditorio: true,
        camposFaltantes: ['faturamento'],
      });
    }
    if (faixaMax.lessThan(limite)) {
      return base({
        perfil: 'ton', status: 'definido', faturamentoBase: faixaMax.toNumber(),
        fonteFaturamento: 'faixa', motivo: 'faixa_inteiramente_ton', contraditorio: false,
        camposFaltantes: [],
      });
    }
    if (faixaMin.greaterThanOrEqualTo(limite)) {
      return base({
        perfil: 'stone', status: 'definido', faturamentoBase: faixaMin.toNumber(),
        fonteFaturamento: 'faixa', motivo: 'faixa_inteiramente_stone', contraditorio: false,
        camposFaltantes: [],
      });
    }
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'faixa', motivo: 'faixa_ambigua', contraditorio: false,
      camposFaltantes: ['faturamento_aproximado'],
    });
  }

  if (!escolhido) {
    if (naoInaugurado) camposFaltantes.push('faturamento_projetado');
    else camposFaltantes.push('faturamento');
    return base({
      perfil: 'indefinido', status: 'em_qualificacao', faturamentoBase: null,
      fonteFaturamento: 'ausente', motivo: naoInaugurado ? 'projetado_ausente' : 'faturamento_ausente',
      contraditorio: false, camposFaltantes,
    });
  }

  const perfil: PerfilComercial = escolhido.lessThan(limite) ? 'ton' : 'stone';
  return base({
    perfil,
    status: 'definido',
    faturamentoBase: escolhido.toNumber(),
    fonteFaturamento: fonte,
    motivo: fonte === 'projetado' ? 'faturamento_projetado' : 'faturamento_informado',
    contraditorio: false,
    camposFaltantes: [],
  });
}

export interface HistoricoClassificacao {
  perfilAnterior: PerfilComercial;
  perfilNovo: PerfilComercial;
  reclassificado: boolean;
  exigeJustificativa: boolean;
}

export function compararClassificacao(
  anterior: PerfilComercial,
  novo: PerfilComercial,
  manual = false,
): HistoricoClassificacao {
  const reclassificado = anterior !== novo;
  return {
    perfilAnterior: anterior,
    perfilNovo: novo,
    reclassificado,
    exigeJustificativa: reclassificado && manual,
  };
}
