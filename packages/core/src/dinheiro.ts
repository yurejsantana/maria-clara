import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface ResultadoTaxa {
  valor: string;
  percentual: string;
  valorTaxa: string;
  valorLiquido: string;
}

export interface ResultadoOferta {
  valorTabela: string;
  descontoPercentual: string;
  valorDesconto: string;
  valorFinal: string;
}

export interface ResultadoCupom {
  valorBase: string;
  tipo: 'percentual' | 'valor_fixo';
  valorCupom: string;
  desconto: string;
  valorFinal: string;
}

function exigirNaoNegativo(valor: Decimal, rotulo: string): void {
  if (valor.isNegative()) {
    throw new Error(`${rotulo} não pode ser negativo`);
  }
}

function formatar(valor: Decimal): string {
  return valor.toDecimalPlaces(2).toFixed(2);
}

/** Taxa da maquininha e valor líquido, com arredondamento comercial em duas casas. */
export function calcularTaxa(valor: string | number, percentual: string | number): ResultadoTaxa {
  const base = new Decimal(valor);
  const taxa = new Decimal(percentual);

  exigirNaoNegativo(base, 'Valor');
  if (taxa.isNegative() || taxa.greaterThanOrEqualTo(100)) {
    throw new Error('Percentual deve estar entre 0 e 99,99');
  }

  const valorTaxa = base.mul(taxa).div(100);
  const valorLiquido = base.minus(valorTaxa);

  return {
    valor: formatar(base),
    percentual: taxa.toFixed(2),
    valorTaxa: formatar(valorTaxa),
    valorLiquido: formatar(valorLiquido),
  };
}

/** Preço final de uma oferta: desconto percentual aplicado sobre o valor de tabela. */
export function calcularOferta(
  valorTabela: string | number,
  descontoPercentual: string | number,
): ResultadoOferta {
  const tabela = new Decimal(valorTabela);
  const desconto = new Decimal(descontoPercentual);

  exigirNaoNegativo(tabela, 'Valor de tabela');
  if (desconto.isNegative() || desconto.greaterThan(100)) {
    throw new Error('Desconto deve estar entre 0 e 100');
  }

  const valorDesconto = tabela.mul(desconto).div(100);
  const valorFinal = tabela.minus(valorDesconto);

  return {
    valorTabela: formatar(tabela),
    descontoPercentual: desconto.toFixed(2),
    valorDesconto: formatar(valorDesconto),
    valorFinal: formatar(valorFinal),
  };
}

/** Aplica cupom percentual ou de valor fixo sem deixar o total abaixo de zero. */
export function aplicarCupom(
  valorBase: string | number,
  tipo: 'percentual' | 'valor_fixo',
  valorCupom: string | number,
): ResultadoCupom {
  const base = new Decimal(valorBase);
  const cupom = new Decimal(valorCupom);

  exigirNaoNegativo(base, 'Valor base');
  if (cupom.isNegative() || cupom.isZero()) {
    throw new Error('Cupom deve ter valor positivo');
  }
  if (tipo === 'percentual' && cupom.greaterThan(100)) {
    throw new Error('Cupom percentual não pode passar de 100%');
  }

  const bruto = tipo === 'percentual' ? base.mul(cupom).div(100) : cupom;
  const desconto = Decimal.min(bruto, base);

  return {
    valorBase: formatar(base),
    tipo,
    valorCupom: formatar(cupom),
    desconto: formatar(desconto),
    valorFinal: formatar(base.minus(desconto)),
  };
}
