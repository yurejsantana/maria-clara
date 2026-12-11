import Decimal from 'decimal.js';
import type { UsoIA } from './tipos';

export interface PrecosIA {
  entradaPorMilhao: number;
  saidaPorMilhao: number;
  /** Preço do token de entrada cacheado; ausente = mesmo preço da entrada. */
  entradaCachePorMilhao?: number;
}

/** Estimativa em dólares (US$), conforme preços configurados; não representa faturamento confirmado da OpenAI. */
export function calcularCustoEstimado(
  tokensEntrada: number,
  tokensSaida: number,
  precos: PrecosIA,
  tokensEntradaCache = 0,
): number {
  const cache = Math.min(Math.max(0, tokensEntradaCache), Math.max(0, tokensEntrada));
  const entradaCheia = Math.max(0, tokensEntrada) - cache;
  const precoCache = precos.entradaCachePorMilhao ?? precos.entradaPorMilhao;
  const entrada = new Decimal(entradaCheia).times(precos.entradaPorMilhao)
    .plus(new Decimal(cache).times(precoCache))
    .dividedBy(1_000_000);
  const saida = new Decimal(Math.max(0, tokensSaida)).times(precos.saidaPorMilhao).dividedBy(1_000_000);
  return Number(entrada.plus(saida).toDecimalPlaces(6, Decimal.ROUND_HALF_UP));
}

/** Estimativa conservadora usada no provedor simulado e no planejamento. */
export function estimarTokens(texto: string): number {
  return Math.max(1, Math.ceil(texto.length / 4));
}

export interface ParametrosOrcamentoTurno {
  tokensSistema: number;
  tokensMensagens: number;
  tokensFerramentas: number;
  maxTentativas: number;
  maxChamadasFerramenta: number;
  chamadasExtracao?: number;
  maxTokensSaida: number;
  precos: PrecosIA;
}

/**
 * Teto conservador para um turno. Cada tentativa reenvia o contexto; cada
 * chamada de ferramenta acrescenta ida e volta; a saída é limitada por
 * tentativa. Não é uma cobrança da OpenAI, mas uma reserva para impedir que
 * retries, continuações ou concorrência estourem o orçamento mensal.
 */
export function estimarCustoMaximoTurno(parametros: ParametrosOrcamentoTurno): number {
  const tentativas = Math.max(1, parametros.maxTentativas);
  const chamadas = Math.max(0, parametros.maxChamadasFerramenta);
  const extracao = Math.max(0, parametros.chamadasExtracao ?? 0);
  const chamadasProvedor = tentativas + chamadas + extracao;
  const entradaBase = Math.max(0, parametros.tokensSistema)
    + Math.max(0, parametros.tokensMensagens)
    + Math.max(0, parametros.tokensFerramentas);
  const entrada = entradaBase * chamadasProvedor + (chamadas + extracao) * 500;
  const saida = Math.max(1, parametros.maxTokensSaida) * chamadasProvedor;
  return calcularCustoEstimado(entrada, saida, parametros.precos);
}

export function somarUso(usos: UsoIA[]): UsoIA {
  return usos.reduce<UsoIA>((total, uso) => ({
    modelo: uso.modelo || total.modelo,
    tokensEntrada: total.tokensEntrada + uso.tokensEntrada,
    tokensEntradaCache: (total.tokensEntradaCache ?? 0) + (uso.tokensEntradaCache ?? 0),
    tokensSaida: total.tokensSaida + uso.tokensSaida,
    custoEstimado: Number((total.custoEstimado + uso.custoEstimado).toFixed(6)),
    chamadasFerramenta: total.chamadasFerramenta + uso.chamadasFerramenta,
    chamadasModelo: (total.chamadasModelo ?? 0) + (uso.chamadasModelo ?? 0),
    simulado: total.simulado && uso.simulado,
  }), {
    modelo: '', tokensEntrada: 0, tokensEntradaCache: 0, tokensSaida: 0, custoEstimado: 0,
    chamadasFerramenta: 0, chamadasModelo: 0, simulado: true,
  });
}

export function dentroDoOrcamento(custoAtual: number, custoNovo: number, limite: number): boolean {
  if (!Number.isFinite(limite) || limite <= 0) return false;
  return new Decimal(custoAtual).plus(custoNovo).lessThanOrEqualTo(limite);
}
