import { z } from 'zod';

export type TipoConfiguracao = 'numero' | 'inteiro' | 'booleano' | 'texto' | 'json' | 'horario' | 'url';

export interface DefinicaoConfiguracao {
  tipo: TipoConfiguracao;
  descricao: string;
  minimo?: number;
  maximo?: number;
  opcoes?: string[];
  unidade?: string;
  schema: z.ZodTypeAny;
  /** Chave correlata e regra de comparação, quando o valor depende de outro. */
  par?: { chave: string; regra: 'menor_ou_igual' | 'maior_ou_igual'; mensagem: string };
}

const numero = (min: number, max: number, descricao: string, unidade?: string) => ({
  tipo: 'numero' as const,
  descricao,
  minimo: min,
  maximo: max,
  unidade,
  schema: z.number().finite().min(min).max(max),
});

const inteiro = (min: number, max: number, descricao: string, unidade?: string) => ({
  tipo: 'inteiro' as const,
  descricao,
  minimo: min,
  maximo: max,
  unidade,
  schema: z.number().int().min(min).max(max),
});

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM');

const horarioComercial = z.record(
  z.enum(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']),
  z.object({ abre: hora, fecha: hora }).nullable(),
);

export const DEFINICOES_CONFIGURACAO: Record<string, DefinicaoConfiguracao> = {
  'classificacao.limite_stone': {
    ...numero(0, 100_000_000, 'Faturamento mínimo (R$) para perfil Stone', 'R$'),
  },
  'comercial.desconto_adesao_percentual': {
    ...numero(0, 100, 'Desconto aplicado somente à adesão', '%'),
  },
  'comercial.parcelas_max': { ...inteiro(1, 24, 'Parcelamento máximo da adesão', 'parcelas') },
  'comercial.followup_max_dias': { ...inteiro(1, 90, 'Prazo máximo padrão de cadência', 'dias') },
  'comercial.retorno_sugerido_horas': { ...inteiro(1, 720, 'Sugestão de retorno para "vou pensar"', 'horas') },
  'comunicacao.debounce_min_segundos': {
    ...inteiro(0, 60, 'Agrupamento mínimo de mensagens', 'segundos'),
    par: { chave: 'comunicacao.debounce_max_segundos', regra: 'menor_ou_igual', mensagem: 'O mínimo deve ser menor ou igual ao máximo' },
  },
  'comunicacao.debounce_max_segundos': {
    ...inteiro(0, 120, 'Agrupamento máximo de mensagens', 'segundos'),
    par: { chave: 'comunicacao.debounce_min_segundos', regra: 'maior_ou_igual', mensagem: 'O máximo deve ser maior ou igual ao mínimo' },
  },
  'comunicacao.intervalo_min_segundos': {
    ...inteiro(0, 30, 'Intervalo mínimo entre envios', 'segundos'),
    par: { chave: 'comunicacao.intervalo_max_segundos', regra: 'menor_ou_igual', mensagem: 'O mínimo deve ser menor ou igual ao máximo' },
  },
  'comunicacao.intervalo_max_segundos': {
    ...inteiro(0, 60, 'Intervalo máximo entre envios', 'segundos'),
    par: { chave: 'comunicacao.intervalo_min_segundos', regra: 'maior_ou_igual', mensagem: 'O máximo deve ser maior ou igual ao mínimo' },
  },
  'comunicacao.max_mensagens_por_turno': { ...inteiro(1, 5, 'Mensagens por resposta') },
  'comunicacao.janela_atendimento_horas': { ...inteiro(1, 24, 'Janela oficial do WhatsApp', 'horas') },
  'comunicacao.atendimento_24h': {
    tipo: 'booleano',
    descricao: 'Receptivo 24 horas; follow-up segue horário comercial',
    schema: z.boolean(),
  },
  'comunicacao.fuso': {
    tipo: 'texto',
    descricao: 'Fuso de referência',
    opcoes: ['America/Fortaleza', 'America/Sao_Paulo', 'America/Manaus', 'America/Belem', 'America/Recife'],
    schema: z.enum(['America/Fortaleza', 'America/Sao_Paulo', 'America/Manaus', 'America/Belem', 'America/Recife']),
  },
  'comunicacao.horario_comercial': {
    tipo: 'horario',
    descricao: 'Horário de envio de follow-up',
    schema: horarioComercial,
  },
  'ia.modelo': {
    tipo: 'texto',
    descricao: 'Modelo da Responses API (configurável)',
    schema: z.string().min(1).max(100),
  },
  'ia.max_tokens_resposta': { ...inteiro(100, 16_000, 'Limite de saída por turno', 'tokens') },
  'ia.temperatura': { ...numero(0, 2, 'Temperatura do modelo') },
  'ia.max_tentativas': { ...inteiro(1, 5, 'Tentativas em caso de saída inválida') },
  'ia.limite_mensal_estimado': {
    ...numero(0, 1_000_000, 'Teto mensal estimado de consumo real da IA', 'US$'),
  },
  'ia.limite_mensal_simulado': {
    ...numero(0, 1_000_000, 'Teto mensal estimado de consumo simulado', 'US$'),
  },
  'ia.max_chamadas_por_turno': {
    ...inteiro(1, 20, 'Limite de chamadas de ferramenta por turno'),
  },
  'ia.max_mensagens_por_resposta': {
    ...inteiro(1, 3, 'Máximo de partes por resposta'),
  },
  'ia.max_caracteres_resposta': {
    ...inteiro(200, 2_000, 'Máximo de caracteres por resposta'),
  },
  'ia.preco_entrada_por_milhao': {
    ...numero(0, 1_000, 'Estimativa por milhão de tokens de entrada', 'US$/1M'),
  },
  'ia.preco_entrada_cache_por_milhao': {
    ...numero(0, 1_000, 'Estimativa por milhão de tokens de entrada cacheados', 'US$/1M'),
  },
  'ia.preco_saida_por_milhao': {
    ...numero(0, 1_000, 'Estimativa por milhão de tokens de saída', 'US$/1M'),
  },
  'ia.modo_padrao': {
    tipo: 'texto',
    descricao: 'Modo padrão do laboratório',
    opcoes: ['simulado', 'openai'],
    schema: z.enum(['simulado', 'openai']),
  },
  'laboratorio.reter_sessoes_dias': {
    ...inteiro(1, 365, 'Retenção sugerida das sessões de teste', 'dias'),
  },
  'territorio.uf': {
    tipo: 'texto',
    descricao: 'UF atendida pela Stone local',
    opcoes: ['CE', 'RN', 'PI', 'PE', 'PB', 'BA', 'MA', 'PA', 'SP', 'RJ', 'MG'],
    schema: z.enum(['CE', 'RN', 'PI', 'PE', 'PB', 'BA', 'MA', 'PA', 'SP', 'RJ', 'MG']),
  },
  'pix.taxa_pos_promocional': { ...numero(0, 100, 'Pix sem chave elegível após promoção', '%') },
  'pix.chaves_elegiveis': {
    tipo: 'json',
    descricao: 'Chaves que mantêm taxa zero',
    schema: z.array(z.enum(['cpf', 'cnpj', 'telefone', 'email', 'aleatoria'])).min(1),
  },
  'ton.promocao_dias': { ...inteiro(1, 365, 'Duração da promoção', 'dias') },
  'ton.promocao_volume': { ...numero(0, 10_000_000, 'Volume transacional que encerra a promoção', 'R$') },
  'links.banco_curriculos': {
    tipo: 'url',
    descricao: 'Pendente de fornecimento',
    schema: z.string().url().max(500).nullable(),
  },
};

export interface ConfiguracaoCompleta {
  chave: string;
  valor: unknown;
  categoria: string;
  descricao: string | null;
  atualizadoEm: string;
}

export function definicaoDe(chave: string): DefinicaoConfiguracao | undefined {
  return DEFINICOES_CONFIGURACAO[chave];
}

/** Valida um valor isolado e devolve mensagem legível em português. */
export function validarValorConfiguracao(chave: string, valor: unknown): string | null {
  const definicao = definicaoDe(chave);
  if (!definicao) {
    return 'Parâmetro sem regra de validação definida';
  }

  const resultado = definicao.schema.safeParse(valor);
  if (resultado.success) {
    return null;
  }

  const primeiro = resultado.error.issues[0];
  if (!primeiro) {
    return 'Valor inválido';
  }

  if (definicao.tipo === 'numero' || definicao.tipo === 'inteiro') {
    const unidade = definicao.unidade ? ` ${definicao.unidade}` : '';
    return `Valor deve estar entre ${definicao.minimo ?? 0} e ${definicao.maximo ?? '∞'}${unidade}`;
  }

  if (definicao.opcoes) {
    return `Use um destes valores: ${definicao.opcoes.join(', ')}`;
  }

  if (definicao.tipo === 'booleano') {
    return 'Use verdadeiro ou falso';
  }

  return primeiro?.message ?? 'Valor inválido';
}

/** Valida relações entre pares (mínimo/máximo) considerando o valor atual da outra chave. */
export function validarParConfiguracao(
  chave: string,
  valor: unknown,
  valorDaOutraChave: unknown,
): string | null {
  const definicao = definicaoDe(chave);
  if (!definicao?.par || typeof valor !== 'number' || typeof valorDaOutraChave !== 'number') {
    return null;
  }

  const ok = definicao.par.regra === 'menor_ou_igual'
    ? valor <= valorDaOutraChave
    : valor >= valorDaOutraChave;

  return ok ? null : definicao.par.mensagem;
}

/** Lista os parâmetros conhecidos que ainda não existem no banco. */
export function chavesFaltantes(existentes: string[]): string[] {
  return Object.keys(DEFINICOES_CONFIGURACAO).filter((chave) => !existentes.includes(chave));
}
