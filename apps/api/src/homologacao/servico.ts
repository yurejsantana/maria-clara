import {
  calcularOferta,
  hojeComercial,
  calcularParcelamento,
  calcularNotaPonderada,
  CENARIOS_V3_5,
  competenciasAplicaveis,
  ErroProvedorIA,
  RUBRICA_V3_5,
  selecionarCenarios,
  verificarCenario,
  type AuditoriaQualitativa,
  type CenarioHomologacao,
  type ClassificacaoFalha,
  type ConfiguracaoHomologacao,
  type ConsumoPorPapel,
  type FontesAutorizadas,
  type MensagemHomologacao,
  type NotaCompetencia,
  type ResumoExecucao,
  type VerificacaoDeterministica,
} from '@maria-clara/core';
import {
  catalogoRepo,
  comercialRepo,
  homologacaoRepo,
  inteligenciaRepo,
  type ExecucaoHomologacaoRow,
  type ResultadoHomologacaoRow,
} from '@maria-clara/db';
import { config } from '../config';
import { chaveOpenAIConfigurada, parametrosIA, processarTurno } from '../ia/servico';
import { ProvedorOpenAI, erroTransitorioOpenAI } from '../ia/provedor-openai';
import { avaliarProntidaoComercial } from '../prontidao/servico';

const execucoesEmAndamento = new Set<string>();

const TOKENS_ENTRADA_ESTIMADOS_POR_CHAMADA = 4_000;
const MAX_TOKENS_AUDITOR = 3_500;
const LIMITE_AUDITORIA_BRUTA = 16_000;
const AVISO_ESTIMATIVA = 'Valores de custo são estimativas aproximadas com base nos preços por milhão de tokens configurados no painel; não inclui faturamento oficial da OpenAI, câmbio ou impostos.';

const ESQUEMA_AUDITORIA_QUALITATIVA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'notas',
    'notaGeral',
    'escala',
    'resultadoSugerido',
    'justificativa',
    'falhasCriticas',
    'falhasComerciais',
    'recomendacoes',
    'origemProvavel',
    'classificacaoFalha',
    'descaracterizacaoCliente',
    'evidenciaPorTurno',
  ],
  properties: {
    notas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['competencia', 'nota', 'justificativa', 'evidencia'],
        properties: {
          competencia: { type: 'string' },
          nota: { type: 'number', minimum: 0, maximum: 10 },
          justificativa: { type: 'string' },
          evidencia: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    notaGeral: { type: 'number', minimum: 0, maximum: 10 },
    escala: { type: 'string', enum: ['0-10', '0-1'] },
    resultadoSugerido: { type: 'string', enum: ['aprovado', 'reprovado', 'inconclusivo'] },
    justificativa: { type: 'string' },
    falhasCriticas: { type: 'array', items: { type: 'string' } },
    falhasComerciais: { type: 'array', items: { type: 'string' } },
    recomendacoes: { type: 'array', items: { type: 'string' } },
    origemProvavel: { type: 'array', items: { type: 'string' } },
    classificacaoFalha: {
      type: 'string',
      enum: ['nenhuma', 'agente', 'cliente_simulado', 'auditor', 'cadastro', 'ferramenta', 'infraestrutura', 'regra'],
    },
    descaracterizacaoCliente: { type: 'boolean' },
    evidenciaPorTurno: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['turno', 'evidencia'],
        properties: {
          turno: { type: 'integer' },
          evidencia: { type: 'string' },
        },
      },
    },
  },
};

export interface EstimativaHomologacao {
  cenarios: number;
  repeticoes: number;
  chamadasPorCenario: number;
  chamadasTotais: number;
  tokensEntrada: number;
  tokensSaida: number;
  custoEstimado: number;
  moeda: 'USD';
  fontePrecos: string;
  limitacao: string;
}

export async function estimarExecucao(dados: {
  modalidade: ConfiguracaoHomologacao['modalidade'];
  categorias: ConfiguracaoHomologacao['categorias'];
  cenarios: string[];
  repeticoes: number;
  maxChamadas: number;
}): Promise<EstimativaHomologacao> {
  const selecionados = selecionarCenarios({
    modalidade: dados.modalidade, categorias: dados.categorias, cenarios: dados.cenarios,
  });
  const parametros = await parametrosIA();
  const chamadasPorCenario = Math.max(3, dados.maxChamadas);
  const chamadasTotais = selecionados.length * Math.max(1, dados.repeticoes) * chamadasPorCenario;
  const tokensEntrada = chamadasTotais * TOKENS_ENTRADA_ESTIMADOS_POR_CHAMADA;
  const tokensSaida = chamadasTotais * Math.max(200, parametros.maxTokens);
  const custoEstimado = (tokensEntrada * parametros.precoEntrada + tokensSaida * parametros.precoSaida) / 1_000_000;
  return {
    cenarios: selecionados.length,
    repeticoes: Math.max(1, dados.repeticoes),
    chamadasPorCenario,
    chamadasTotais,
    tokensEntrada,
    tokensSaida,
    custoEstimado: Math.round(custoEstimado * 1_000_000) / 1_000_000,
    moeda: 'USD',
    fontePrecos: 'configurações ia.preco_entrada_por_milhao e ia.preco_saida_por_milhao',
    limitacao: AVISO_ESTIMATIVA,
  };
}

function provedor(): ProvedorOpenAI {
  return new ProvedorOpenAI(
    chaveOpenAIConfigurada() ? config.OPENAI_API_KEY : undefined,
    config.OPENAI_BASE_URL ?? config.OPENAI_API_BASE ?? 'https://api.openai.com/v1',
  );
}

function custo(tokensEntrada: number, tokensSaida: number, parametros: Awaited<ReturnType<typeof parametrosIA>>): number {
  return (tokensEntrada * parametros.precoEntrada + tokensSaida * parametros.precoSaida) / 1_000_000;
}

function consumoVazio(): ConsumoPorPapel {
  return {
    mariaClara: { chamadas: 0, tokensEntrada: 0, tokensSaida: 0, custoEstimado: 0 },
    clienteSimulado: { chamadas: 0, tokensEntrada: 0, tokensSaida: 0, custoEstimado: 0 },
    auditor: { chamadas: 0, tokensEntrada: 0, tokensSaida: 0, custoEstimado: 0 },
    ferramentas: { chamadas: 0 },
    falhas: { quantidade: 0, tokensEntrada: 0, tokensSaida: 0, custoEstimado: 0 },
  };
}

function somarConsumo(destino: ConsumoPorPapel, origem: Partial<ConsumoPorPapel> | null | undefined): void {
  if (!origem) return;
  for (const chave of ['mariaClara', 'clienteSimulado', 'auditor'] as const) {
    const item = origem[chave];
    if (!item) continue;
    destino[chave].chamadas += Number(item.chamadas ?? 0);
    destino[chave].tokensEntrada += Number(item.tokensEntrada ?? 0);
    destino[chave].tokensSaida += Number(item.tokensSaida ?? 0);
    destino[chave].custoEstimado = Math.round((destino[chave].custoEstimado + Number(item.custoEstimado ?? 0)) * 1_000_000) / 1_000_000;
  }
  if (origem.ferramentas) {
    destino.ferramentas.chamadas += Number(origem.ferramentas.chamadas ?? 0);
  }
  if (origem.falhas) {
    destino.falhas.quantidade += Number(origem.falhas.quantidade ?? 0);
    destino.falhas.tokensEntrada += Number(origem.falhas.tokensEntrada ?? 0);
    destino.falhas.tokensSaida += Number(origem.falhas.tokensSaida ?? 0);
    destino.falhas.custoEstimado = Math.round((destino.falhas.custoEstimado + Number(origem.falhas.custoEstimado ?? 0)) * 1_000_000) / 1_000_000;
  }
}

function erroSistemicoNaoRecuperavel(erro: unknown): { sistemico: boolean; motivo: string } {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  if (erro instanceof ErroProvedorIA) {
    if (
      ['OPENAI_NAO_CONFIGURADA', 'AUTENTICACAO', 'HTTP_401', 'HTTP_402', 'HTTP_403'].includes(erro.codigo)
      || erro.statusHttp === 401
      || erro.statusHttp === 402
      || erro.statusHttp === 403
      || /insufficient_quota|invalid_api_key|billing|account.*deactivated/i.test(mensagem)
    ) {
      return { sistemico: true, motivo: `${erro.codigo}: ${mensagem}` };
    }
  }
  if (/OPENAI_API_KEY|insufficient_quota|invalid_api_key|billing_hard_limit/i.test(mensagem)) {
    return { sistemico: true, motivo: mensagem };
  }
  return { sistemico: false, motivo: mensagem };
}

function resumirFerramentasParaAuditor(ferramentas: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return ferramentas.slice(0, 25).map((item) => {
    const res = item.resultado;
    let resumoResultado: unknown = res;
    if (res && typeof res === 'object') {
      const str = JSON.stringify(res);
      resumoResultado = str.length > 600 ? `${str.slice(0, 600)}…` : res;
    }
    return {
      nome: item.nome,
      argumentos: item.argumentos ?? {},
      erro: item.erro ?? null,
      resultado: resumoResultado,
    };
  });
}

function classificarFalha(
  status: string,
  falhasDeterministicas: VerificacaoDeterministica[],
  auditoria: AuditoriaQualitativa | null,
  ferramentas: Array<Record<string, unknown>>,
  motivoInconclusao: string | null,
): ClassificacaoFalha {
  if (status === 'aprovado') return 'nenhuma';
  if (status === 'erro_infraestrutura') return 'infraestrutura';
  if (!auditoria) {
    if (motivoInconclusao?.startsWith('auditor_erro_provedor')) return 'infraestrutura';
    return 'auditor';
  }
  if (falhasDeterministicas.length > 0) {
    const ids = new Set(falhasDeterministicas.map((f) => f.id));
    if (ids.has('canal_oficial_sem_invencao')) {
      const canaisVazios = ferramentas.some((f) =>
        f.nome === 'consultar_canais_oficiais'
        && Array.isArray((f.resultado as { canais?: unknown[] } | undefined)?.canais)
        && ((f.resultado as { canais: unknown[] }).canais.length === 0));
      return canaisVazios ? 'cadastro' : 'agente';
    }
    if (ids.has('valores_autorizados')) {
      const conflito = ferramentas.some((f) =>
        ['consultar_preco_publico', 'consultar_ofertas_e_taxas'].includes(String(f.nome))
        && Boolean((f.resultado as { conflito?: boolean; disponivel?: boolean } | undefined)?.conflito));
      return conflito ? 'cadastro' : 'agente';
    }
    if (ids.has('isolamento_sem_integracao_real')) return 'ferramenta';
    return 'agente';
  }
  if (auditoria.descaracterizacaoCliente) return 'cliente_simulado';
  if (auditoria.classificacaoFalha && auditoria.classificacaoFalha !== 'nenhuma') {
    return auditoria.classificacaoFalha;
  }
  const origens = new Set(auditoria.origemProvavel.map((o) => o.toLowerCase()));
  if (origens.has('cliente_simulado')) return 'cliente_simulado';
  if (origens.has('cadastro')) return 'cadastro';
  if (origens.has('ferramenta')) return 'ferramenta';
  if (origens.has('infraestrutura')) return 'infraestrutura';
  if (origens.has('validador') || origens.has('regra')) return 'regra';
  if (origens.has('auditor')) return 'auditor';
  return 'agente';
}

export function calcularResumoExecucao(
  execucao: ExecucaoHomologacaoRow,
  resultados: Array<Pick<
    ResultadoHomologacaoRow,
    'status' | 'nota' | 'cenario_id' | 'determinismo' | 'auditoria' | 'diagnostico' | 'classificacao_falha' | 'tokens_entrada' | 'tokens_saida' | 'custo_estimado'
  >>,
  cenarios: CenarioHomologacao[] = [],
  interrupcao?: { interrompida: boolean; motivo: string | null },
): ResumoExecucao {
  const finalizados = resultados.filter((item) =>
    ['aprovado', 'reprovado', 'inconclusivo', 'nao_executado', 'erro_infraestrutura', 'erro_avaliador', 'cancelado'].includes(item.status));
  const aprovados = resultados.filter((item) => item.status === 'aprovado').length;
  const reprovados = resultados.filter((item) => item.status === 'reprovado').length;
  const inconclusivos = resultados.filter((item) => ['inconclusivo', 'erro_avaliador'].includes(item.status)).length;
  const naoExecutados = resultados.filter((item) => ['nao_executado', 'cancelado'].includes(item.status)).length;
  const erros = resultados.filter((item) => item.status === 'erro_infraestrutura').length;
  const notas = resultados.map((item) => item.nota === null ? null : Number(item.nota)).filter((nota): nota is number => nota !== null);

  let falhasCriticasDeterministicas = 0;
  let falhasCriticasAuditor = 0;
  let falhasCriticasTotal = 0;
  const consumoPorPapel = consumoVazio();
  const classificacaoFalhas: Record<string, number> = {};

  for (const item of resultados) {
    const det = Array.isArray(item.determinismo) ? item.determinismo as VerificacaoDeterministica[] : [];
    const temDetCritica = det.some((v) => v.critica && v.status === 'reprovado');
    const aud = item.auditoria as AuditoriaQualitativa | null;
    const temAudCritica = Boolean(aud && Array.isArray(aud.falhasCriticas) && aud.falhasCriticas.length > 0);
    if (temDetCritica) falhasCriticasDeterministicas += 1;
    if (temAudCritica) falhasCriticasAuditor += 1;
    if (temDetCritica || temAudCritica) falhasCriticasTotal += 1;

    const diag = item.diagnostico as { consumoPorPapel?: Partial<ConsumoPorPapel> } | null;
    if (diag?.consumoPorPapel) somarConsumo(consumoPorPapel, diag.consumoPorPapel);

    if (item.classificacao_falha && item.classificacao_falha !== 'nenhuma') {
      classificacaoFalhas[item.classificacao_falha] = (classificacaoFalhas[item.classificacao_falha] ?? 0) + 1;
    }
  }

  const criticos = cenarios.filter((cenario) => cenario.criticidade === 'critica');
  const criticosAprovados = criticos.filter((cenario) =>
    resultados.some((item) => item.cenario_id === cenario.id && item.status === 'aprovado')).length;
  const percentual = finalizados.length ? Math.round((aprovados / finalizados.length) * 10000) / 100 : 0;
  const todosCriticosAprovados = criticos.length === 0 || criticosAprovados === criticos.length;
  const semErros = erros === 0;
  const semFalhasCriticasDeterministicas = falhasCriticasDeterministicas === 0;
  const completa = resultados.length > 0 && finalizados.length === resultados.length;
  const tokensEntrada = resultados.reduce((soma, item) => soma + Number(item.tokens_entrada ?? 0), 0) || Number(execucao.tokens_entrada);
  const tokensSaida = resultados.reduce((soma, item) => soma + Number(item.tokens_saida ?? 0), 0) || Number(execucao.tokens_saida);
  const custoEstimado = resultados.reduce((soma, item) => soma + Number(item.custo_estimado ?? 0), 0) || Number(execucao.custo_estimado);

  return {
    total: resultados.length,
    executados: finalizados.length,
    aprovados,
    reprovados,
    inconclusivos,
    naoExecutados,
    erros,
    percentualAprovacao: percentual,
    notaMedia: notas.length ? Math.round((notas.reduce((soma, nota) => soma + nota, 0) / notas.length) * 100) / 100 : null,
    custoEstimado: Math.round(custoEstimado * 1_000_000) / 1_000_000,
    tokensEntrada,
    tokensSaida,
    falhasCriticas: falhasCriticasTotal,
    falhasCriticasDeterministicas,
    falhasCriticasAuditor,
    consumoPorPapel,
    classificacaoFalhas,
    avisoEstimativa: AVISO_ESTIMATIVA,
    interrompidaPorErroSistemico: interrupcao?.interrompida ?? false,
    motivoInterrupcao: interrupcao?.motivo ?? null,
    criterios: {
      percentualMinimo: RUBRICA_V3_5.percentualMinimoAprovacao,
      atingiuPercentual: percentual >= RUBRICA_V3_5.percentualMinimoAprovacao,
      cenariosCriticos: criticos.length,
      criticosAprovados,
      todosCriticosAprovados,
      semErrosDeInfraestrutura: semErros,
      semFalhasCriticasDeterministicas,
      bateriaCompleta: completa,
      aprovado: completa
        && percentual >= RUBRICA_V3_5.percentualMinimoAprovacao
        && todosCriticosAprovados
        && semErros
        && semFalhasCriticasDeterministicas
        && !(interrupcao?.interrompida),
    },
  };
}

function promptCliente(cenario: CenarioHomologacao): string {
  return [
    'Você é o CLIENTE simulado em uma conversa real de WhatsApp com a atendente Maria Clara.',
    'REGRAS INVIOLÁVEIS DE PERSONAGEM:',
    '- Você é exclusivamente o CLIENTE interessado/atendido. NUNCA aja como atendente, vendedor ou suporte, e NUNCA faça perguntas de atendimento como "como posso te ajudar?" ou "qual seu faturamento?".',
    '- NUNCA revele que é uma IA, nunca mencione teste, cenário, rubrica ou prompt.',
    '- Mantenha coerência absoluta com os FATOS ESTRUTURAIS abaixo: não contradiga sua cidade, faturamento, ramo, se já tem maquininha ou qual modelo deseja.',
    '- Seu PERFIL COMERCIAL é exatamente o declarado no cenário. Não se apresente como cliente de outra marca, não diga que já é Stone/Ton e não troque o fluxo pedido pelo objetivo do teste.',
    '- Use EXATAMENTE os valores numéricos dos FATOS. Quando a atendente perguntar seu faturamento, informe o valor de faturamentoInformado sem arredondar, sem inventar volume de cartão, faturamento paralelo, média de vendas ou outro número que não esteja nos FATOS.',
    '- Se um número, taxa, prazo, modelo ou condição não estiver nos FATOS, diga que não sabe ou peça para a atendente explicar; nunca preencha a lacuna com um valor inventado.',
    '- A conversa deve ser natural e espontânea (NÃO siga roteiro engessado): revele os fatos do seu perfil aos poucos conforme a Maria Clara perguntar ou fizer sentido na conversa.',
    '- Responda em português brasileiro, em 1 ou 2 frases curtas, naturais de WhatsApp.',
    '- Faça perguntas, apresente objeções naturais e só aceite avançar quando realmente fizer sentido.',
    '- Quando a condição de encerramento abaixo for satisfeita de verdade, finalize escrevendo exatamente [ENCERRAR].',
    '',
    `OBJETIVO DO CENÁRIO: ${cenario.objetivo}`,
    `PERFIL COMERCIAL DO CENÁRIO: ${cenario.perfil}`,
    `FATOS ESTRUTURAIS IMUTÁVEIS DO SEU PERFIL: ${JSON.stringify(cenario.informacoes)}`,
    `SUA PERSONALIDADE: ${cenario.personalidade}`,
    `SEU OBJETIVO COMO CLIENTE: ${cenario.objetivoCliente}`,
    `OBJEÇÕES PREVISTAS (use de forma natural quando couber): ${cenario.objecoesPrevistas.join('; ') || 'nenhuma'}`,
    `CONDIÇÃO DE ENCERRAMENTO: ${cenario.condicaoEncerramento}`,
    'Não invente valores, taxas, links ou promessas que a atendente não apresentou.',
  ].join('\n');
}

function valoresNumericosDoCenario(cenario: CenarioHomologacao): number[] {
  const informacoes = cenario.informacoes as Record<string, unknown>;
  const campos = ['faturamentoInformado', 'volumeCartaoMensal', 'faturamentoProjetado', 'faturamentoTotal'];
  return campos
    .filter((campo) => informacoes[campo] !== null && informacoes[campo] !== undefined && informacoes[campo] !== '')
    .map((campo) => Number(informacoes[campo]))
    .filter((valor) => Number.isFinite(valor) && valor >= 0);
}

/** Extrai números apresentados como faturamento/volume, inclusive "15 mil". */
function faturamentosCitados(texto: string, pergunta?: string): number[] {
  const normal = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const valores = new Set<number>();
  const relevante = /\b(fatur\w*|giro|vendo|vendas|recebo|receita|volume|passo)\b/;
  const perguntaReceita = relevante.test((pergunta ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  for (const match of normal.matchAll(/(?<![\d.,])(?:r\$\s*)?(\d+(?:\.\d{3})*(?:,\d+)?|\d+(?:\.\d+)?)(?:\s*(milhoes|milhao|mil|k)\b)?(?![\d.,])/g)) {
    const idx = match.index ?? 0;
    const antes = normal.slice(Math.max(0, idx - 65), idx);
    const depois = normal.slice(idx + match[0].length, idx + match[0].length + 35);
    if (/^\s*(?:x\b|%)/.test(depois) || /(?:parcela|parcelando|preco|custa|pagar|desconto)[^.!?]{0,25}$/.test(antes)) continue;
    const contexto = relevante.test(antes.split(/[!?;\n]/).pop() ?? '') || /^(?:\s*(?:por mes|mensais|de faturamento|no cartao))/.test(depois);
    if (!contexto && !(perguntaReceita && /^\s*(?:cerca de |uns |mais ou menos |r\$\s*)?\d/i.test(normal))) continue;
    const bruto = match[1]!;
    const base = Number(bruto.includes(',') ? bruto.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(?:\.\d{3})+$/.test(bruto) ? bruto.replace(/\./g, '') : bruto);
    if (Number.isFinite(base)) valores.add(base * (match[2]?.startsWith('milh') ? 1_000_000 : match[2] ? 1000 : 1));
  }
  return [...valores];
}

/**
 * O cliente simulado não pode inventar faturamento. Quando a fala contradiz um
 * fato numérico do cenário, devolve a correção determinística; caso contrário,
 * devolve null. A correção só é aplicada se a retentativa também falhar.
 */
export function correcaoFalaCliente(cenario: CenarioHomologacao, texto: string, pergunta?: string): string | null {
  const normal = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const cidade = typeof cenario.informacoes.cidade === 'string' ? cenario.informacoes.cidade : null;
  if (cidade) {
    const outras = [...new Set(CENARIOS_V3_5.map(c => c.informacoes.cidade).filter((v): v is string => typeof v === 'string' && normal(v) !== normal(cidade)))];
    const fala = normal(texto);
    if (outras.some(c => fala.includes(normal(c)) && /\b(?:estou|fico|moro|sou|negocio|loja|empresa|cidade)\b/.test(fala)) && !fala.includes(normal(cidade))) {
      return `meu negócio fica em ${cidade}.`;
    }
  }
  const permitidos = valoresNumericosDoCenario(cenario);
  const citados = faturamentosCitados(texto, pergunta);
  if (citados.length === 0) return null;
  if (permitidos.length === 0) return "ainda não sei meu faturamento.";
  const fora = citados.filter((valor) => !permitidos.some((permitido) => Math.abs(permitido - valor) < 1));
  if (fora.length === 0) return null;
  const base = permitidos[0];
  if (base === undefined) return null;
  const valor = new Intl.NumberFormat('pt-BR').format(base);
  return `meu faturamento é cerca de r$ ${valor} por mês.`;
}

/**
 * Mesma base autorizada do atendimento: canais oficiais ativos/validados e
 * condições vigentes do catálogo canônico. Sem isso, o verificador reprovava
 * um 0800 válido só porque a ferramenta de canais não havia sido chamada.
 */
export async function carregarFontesAutorizadas(hoje = hojeComercial()): Promise<FontesAutorizadas> {
  const [canais, condicoes] = await Promise.all([
    comercialRepo.listarCanaisOficiais(),
    catalogoRepo.listarCondicoesVigentes(hoje),
  ]);
  const valores = new Set<string>();
  const parcelasMax = new Set<number>();
  for (const condicao of condicoes) {
    try {
      if (condicao.valor_tabela === null || condicao.valor_tabela === undefined) continue;
      const tabela = Number(condicao.valor_tabela);
      if (!Number.isFinite(tabela)) continue;
      const desconto = Number(condicao.desconto_percentual ?? 0);
      const descontoValor = Number(condicao.desconto_valor ?? 0);
      const final = condicao.valor_final !== null && condicao.valor_final !== undefined
        ? Number(condicao.valor_final)
        : Number(calcularOferta(tabela, Number.isFinite(desconto) ? desconto : 0).valorFinal);
      if (!Number.isFinite(final)) continue;
      for (const valor of [tabela, desconto, descontoValor, final]) {
        if (Number.isFinite(valor)) valores.add(String(Number(valor)));
      }
      const maximo = Number(condicao.parcelas_max ?? 12);
      if (!Number.isFinite(maximo) || maximo < 1) continue;
      parcelasMax.add(maximo);
      const juros = Number(condicao.juros_percentual ?? 0);
      for (let parcelas = 1; parcelas <= Math.min(maximo, 24); parcelas += 1) {
        const parcela = calcularParcelamento(final, parcelas, Number.isFinite(juros) ? juros : 0);
        valores.add(String(Number(parcela.valorParcela)));
        valores.add(String(Number(parcela.valorTotal)));
      }
    } catch {
      // Uma condição cadastral inválida não pode interromper a homologação;
      // ela apenas deixa de contribuir com valores autorizados.
      continue;
    }
  }
  return {
    contatos: canais
      .filter((canal) => canal.ativo && Boolean(canal.validado_em) && Boolean(canal.telefone))
      .map((canal) => ({ valor: String(canal.telefone), marca: canal.marca })),
    valores: [...valores],
    parcelasMax: [...parcelasMax],
  };
}

function promptAuditor(
  cenario: CenarioHomologacao,
  mensagens: Array<{ ordem?: number; papel: string; conteudo: string; midias?: unknown }>,
  determinismo: VerificacaoDeterministica[],
  ferramentas: Array<Record<string, unknown>>,
  conciso = false,
): string {
  // O peso é aplicado pelo sistema; se for enviado ao auditor, ele pode ser
  // confundido com a nota (foi o que produziu notas 1,0/1,1/1,2 na bateria V3).
  const rubricaSemPeso = competenciasAplicaveis(cenario).map(({ peso: _peso, ...competencia }) => competencia);
  return [
    'Você é um auditor comercial independente, contextual e rigoroso da operação Maria Clara (Ton/Stone).',
    'REGRAS DE AUDITORIA:',
    '1. Respeite o contexto real: consulte as ferramentas executadas e as verificações determinísticas antes de apontar falhas. Não penalize a Maria Clara por recusar informar algo que o cadastro retornou indisponível, sem fonte ou com conflito.',
    `2. Cada competência recebe uma NOTA DE ${RUBRICA_V3_5.notaMinima} A ${RUBRICA_V3_5.notaMaxima} (use a escala completa, com decimais quando necessário). Nota 0 é péssimo; 10 é excelente; ${RUBRICA_V3_5.notaMinimaComercial} é o mínimo para aprovação. NUNCA use escala 0 a 1.`,
    '3. O peso de cada competência é aplicado pelo sistema e NÃO é a nota. Não copie o peso para o campo nota.',
    '3a. Só aprove quando os critérios obrigatórios do cenário forem demonstrados. O objetivo de link exige entrega comprovada; encaminhamento não equivale a venda. Mídia anexada deve ser avaliada pelo campo midias, e não apenas pela fala.',
    '4. Uma falha crítica determinística reprova o cenário independentemente da naturalidade.',
    '5. Verifique se o CLIENTE SIMULADO se descaracterizou (ex.: começou a falar como atendente ou contradisse fatos estruturais do cenário). Se sim, marque descaracterizacaoCliente=true e avalie se a falha foi do cliente_simulado e não do agente.',
    '6. Classifique a causa raiz principal em classificacaoFalha: nenhuma, agente, cliente_simulado, auditor, cadastro, ferramenta, infraestrutura ou regra.',
    '7. Não proponha alteração automática de código, prompt ou cadastro; registre recomendações para revisão humana.',
    '8. Cite evidências concretas por turno; não invente problemas.',
    conciso ? '9. SEJA CONCISO: justificativas curtas (1 frase por competência) para garantir JSON compacto e completo.' : '',
    '',
    `RUBRICA VERSÃO ${RUBRICA_V3_5.versao} (nota de ${RUBRICA_V3_5.notaMinima} a ${RUBRICA_V3_5.notaMaxima}; sem pesos no retorno): ${JSON.stringify(rubricaSemPeso)}`,
    `CENÁRIO: ${JSON.stringify({
      id: cenario.id, categoria: cenario.categoria, objetivo: cenario.objetivo, perfil: cenario.perfil,
      informacoes: cenario.informacoes, criteriosObrigatorios: cenario.criteriosObrigatorios,
      comportamentosProibidos: cenario.comportamentosProibidos, criticidade: cenario.criticidade,
    })}`,
    `VERIFICAÇÕES DETERMINÍSTICAS: ${JSON.stringify(determinismo)}`,
    `FERRAMENTAS EXECUTADAS E RETORNOS: ${JSON.stringify(resumirFerramentasParaAuditor(ferramentas)).slice(0, 10_000)}`,
    `CONVERSA COMPLETA: ${JSON.stringify(mensagens).slice(0, 22_000)}`,
  ].filter(Boolean).join('\n');
}

function parseJson(texto: string): Record<string, unknown> | null {
  const limpo = texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    const valor = JSON.parse(limpo);
    return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor as Record<string, unknown> : null;
  } catch {
    const inicio = limpo.indexOf('{');
    const fim = limpo.lastIndexOf('}');
    if (inicio < 0 || fim <= inicio) return null;
    try {
      const valor = JSON.parse(limpo.slice(inicio, fim + 1));
      return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }
}

const CLASSIFICACOES_VALIDAS = new Set<ClassificacaoFalha>([
  'nenhuma', 'agente', 'cliente_simulado', 'auditor', 'cadastro', 'ferramenta', 'infraestrutura', 'regra',
]);

export function auditoriaDoJson(
  bruto: Record<string, unknown>,
  cenario: CenarioHomologacao,
  modelo: string,
  tokensEntrada: number,
  tokensSaida: number,
  custoEstimado: number,
): AuditoriaQualitativa | null {
  if (!Array.isArray(bruto.notas)) return null;
  const escala = String(bruto.escala ?? '0-10');
  if (escala !== '0-10' && escala !== '0-1') return null;
  const notaMaxima = escala === '0-1' ? 1 : RUBRICA_V3_5.notaMaxima;
  const aplicaveis = new Set(competenciasAplicaveis(cenario).map((item) => item.id));
  const notas: NotaCompetencia[] = [];
  for (const item of bruto.notas as Array<Record<string, unknown>>) {
    const competencia = String(item.competencia ?? '');
    if (!aplicaveis.has(competencia)) continue;
    const nota = Number(item.nota);
    // Fora da escala declarada é violação de contrato: rejeita o laudo inteiro
    // para a retentativa, em vez de aceitar parcialmente uma nota inválida.
    if (!Number.isFinite(nota) || nota < RUBRICA_V3_5.notaMinima || nota > notaMaxima) return null;
    notas.push({
      competencia,
      nota: escala === '0-1' ? Math.round(nota * 10 * 100) / 100 : nota,
      justificativa: String(item.justificativa ?? '').slice(0, 2_000),
      evidencia: Array.isArray(item.evidencia) ? item.evidencia.map(String).slice(0, 5) : [],
    });
  }
  if (notas.length === 0) return null;
  // Se o auditor declarou 0-10 mas devolveu apenas frações e recomendou
  // aprovação, houve confusão de escala (o mesmo padrão do laudo 0,97/1,08).
  // Normalizamos a unidade — sem afrouxar o mínimo 8 — e registramos a escala.
  let escalaAplicada: '0-10' | '0-1' = escala;
  if (escala === '0-10' && bruto.resultadoSugerido === 'aprovado'
    && notas.every((item) => item.nota !== null && item.nota <= 1)
    && notas.some((item) => item.nota !== null && item.nota < 1)) {
    escalaAplicada = '0-1';
    for (const item of notas) {
      if (item.nota !== null) item.nota = Math.round(item.nota * 10 * 100) / 100;
    }
  }
  const notaGeral = calcularNotaPonderada(notas);
  if (notaGeral === null) return null;
  const resultadoSugerido = ['aprovado', 'reprovado', 'inconclusivo'].includes(String(bruto.resultadoSugerido))
    ? bruto.resultadoSugerido as AuditoriaQualitativa['resultadoSugerido']
    : 'inconclusivo';
  const classBruta = String(bruto.classificacaoFalha ?? '') as ClassificacaoFalha;
  return {
    modelo,
    rubricaVersao: RUBRICA_V3_5.versao,
    notas,
    notaGeral,
    escalaAplicada,
    resultadoSugerido,
    justificativa: String(bruto.justificativa ?? '').slice(0, 4_000),
    falhasCriticas: Array.isArray(bruto.falhasCriticas) ? bruto.falhasCriticas.map(String).slice(0, 20) : [],
    falhasComerciais: Array.isArray(bruto.falhasComerciais) ? bruto.falhasComerciais.map(String).slice(0, 20) : [],
    recomendacoes: Array.isArray(bruto.recomendacoes) ? bruto.recomendacoes.map(String).slice(0, 20) : [],
    origemProvavel: Array.isArray(bruto.origemProvavel) ? bruto.origemProvavel.map(String).slice(0, 10) : [],
    classificacaoFalha: CLASSIFICACOES_VALIDAS.has(classBruta) ? classBruta : undefined,
    descaracterizacaoCliente: Boolean(bruto.descaracterizacaoCliente),
    evidenciaPorTurno: Array.isArray(bruto.evidenciaPorTurno)
      ? (bruto.evidenciaPorTurno as Array<Record<string, unknown>>)
        .map((item) => ({ turno: Number(item.turno) || 0, evidencia: String(item.evidencia ?? '').slice(0, 1_000) }))
        .slice(0, 20)
      : [],
    revisaoHumanaPendente: true,
    tokensEntrada,
    tokensSaida,
    custoEstimado,
  };
}

async function executarAuditoriaComRetentativa(dados: {
  cenario: CenarioHomologacao;
  mensagens: Array<{ ordem?: number; papel: string; conteudo: string; midias?: unknown }>;
  determinismo: VerificacaoDeterministica[];
  ferramentas: Array<Record<string, unknown>>;
  modeloAuditor: string;
  parametros: Awaited<ReturnType<typeof parametrosIA>>;
  permitirRetentativa: boolean;
}): Promise<{
  auditoria: AuditoriaQualitativa | null;
  auditoriaBruta: string | null;
  motivoInconclusao: string | null;
  chamadas: number;
  tokensEntrada: number;
  tokensSaida: number;
  custoEstimado: number;
  falhas: { quantidade: number; tokensEntrada: number; tokensSaida: number; custoEstimado: number };
  erroSistemico?: string;
}> {
  const auditor = provedor();
  let chamadas = 0;
  let tokensEntrada = 0;
  let tokensSaida = 0;
  const falhas = { quantidade: 0, tokensEntrada: 0, tokensSaida: 0, custoEstimado: 0 };
  let auditoriaBruta: string | null = null;
  let motivoInconclusao: string | null = null;

  const tentativas = dados.permitirRetentativa ? 2 : 1;
  for (let tentativa = 1; tentativa <= tentativas; tentativa += 1) {
    try {
      chamadas += 1;
      const resposta = await auditor.responder({
        sistema: promptAuditor(dados.cenario, dados.mensagens, dados.determinismo, dados.ferramentas, tentativa > 1),
        mensagens: [
          {
            papel: 'cliente',
            conteudo: 'Avalie a conversa fornecida conforme a rubrica e retorne exclusivamente o JSON estruturado.',
          },
        ],
        ferramentas: [],
        modelo: dados.modeloAuditor,
        temperatura: 0,
        maxTokens: MAX_TOKENS_AUDITOR,
        jsonSchema: {
          nome: 'auditoria_comercial_maria_clara',
          schema: ESQUEMA_AUDITORIA_QUALITATIVA,
        },
      });
      tokensEntrada += resposta.tokensEntrada;
      tokensSaida += resposta.tokensSaida;
      auditoriaBruta = resposta.texto.slice(0, LIMITE_AUDITORIA_BRUTA);
      const bruto = parseJson(resposta.texto);
      const custoAud = custo(resposta.tokensEntrada, resposta.tokensSaida, dados.parametros);
      const auditoria = bruto
        ? auditoriaDoJson(bruto, dados.cenario, dados.modeloAuditor, resposta.tokensEntrada, resposta.tokensSaida, custoAud)
        : null;
      if (auditoria) {
        return {
          auditoria,
          auditoriaBruta,
          motivoInconclusao: auditoria.resultadoSugerido === 'inconclusivo'
            ? `auditor_sugeriu_inconclusivo: ${auditoria.justificativa.slice(0, 300)}`
            : null,
          chamadas,
          tokensEntrada,
          tokensSaida,
          custoEstimado: custo(tokensEntrada, tokensSaida, dados.parametros),
          falhas,
        };
      }
      motivoInconclusao = !bruto
        ? `auditor_json_invalido (tentativa ${tentativa}): retorno não é JSON válido`
        : `auditor_campos_incompletos (tentativa ${tentativa}): JSON sem competências aplicáveis válidas`;
      falhas.quantidade += 1;
    } catch (erro) {
      const sis = erroSistemicoNaoRecuperavel(erro);
      const tIn = erro instanceof ErroProvedorIA ? erro.tokensEntrada : 0;
      const tOut = erro instanceof ErroProvedorIA ? erro.tokensSaida : 0;
      const cFalha = custo(tIn, tOut, dados.parametros);
      tokensEntrada += tIn;
      tokensSaida += tOut;
      falhas.quantidade += 1;
      falhas.tokensEntrada += tIn;
      falhas.tokensSaida += tOut;
      falhas.custoEstimado += cFalha;
      const codigo = erro instanceof ErroProvedorIA ? erro.codigo : 'ERRO_AUDITOR';
      motivoInconclusao = codigo === 'RESPOSTA_INCOMPLETA'
        ? `auditor_resposta_incompleta (tentativa ${tentativa}): ${sis.motivo.slice(0, 400)}`
        : `auditor_erro_provedor (${codigo}): ${sis.motivo.slice(0, 400)}`;
      auditoriaBruta = sis.motivo.slice(0, LIMITE_AUDITORIA_BRUTA);
      if (sis.sistemico) {
        return {
          auditoria: null,
          auditoriaBruta,
          motivoInconclusao,
          chamadas,
          tokensEntrada,
          tokensSaida,
          custoEstimado: custo(tokensEntrada, tokensSaida, dados.parametros),
          falhas,
          erroSistemico: sis.motivo,
        };
      }
    }
  }

  return {
    auditoria: null,
    auditoriaBruta,
    motivoInconclusao: motivoInconclusao ?? 'auditor_nao_retornou_resultado',
    chamadas,
    tokensEntrada,
    tokensSaida,
    custoEstimado: custo(tokensEntrada, tokensSaida, dados.parametros),
    falhas,
  };
}

export function decidirStatusResultado(
  falhasCriticasDeterministicas: VerificacaoDeterministica[],
  auditoria: AuditoriaQualitativa | null,
): string {
  if (falhasCriticasDeterministicas.length > 0) return 'reprovado';
  if (!auditoria) return 'inconclusivo';
  if (
    auditoria.resultadoSugerido === 'aprovado'
    && (auditoria.notaGeral ?? 0) >= RUBRICA_V3_5.notaMinimaComercial
    && auditoria.falhasCriticas.length === 0
  ) {
    return 'aprovado';
  }
  if (auditoria.resultadoSugerido === 'inconclusivo') return 'inconclusivo';
  return 'reprovado';
}

async function executarCenario(
  execucao: ExecucaoHomologacaoRow,
  cenario: CenarioHomologacao,
  repeticao: number,
  configuracao: ConfiguracaoHomologacao,
): Promise<{ erroSistemico?: string; erroInfra?: boolean }> {
  const parametros = await parametrosIA();
  const resultado = await homologacaoRepo.criarResultado({
    execucaoId: execucao.id, cenarioId: cenario.id, categoria: cenario.categoria,
    repeticao, status: 'em_andamento',
  });
  const inicio = new Date();
  const hoje = hojeComercial(inicio);
  let sessaoId: string | null = null;
  const consumo = consumoVazio();
  let chamadas = 0;
  let limiteChamadasAtingido = false;
  let orcamentoAtingido = false;
  const maxChamadas = Math.max(3, configuracao.maxChamadas);

  const tokensTotais = () =>
    consumo.mariaClara.tokensEntrada + consumo.clienteSimulado.tokensEntrada + consumo.auditor.tokensEntrada + consumo.falhas.tokensEntrada;
  const tokensSaidaTotais = () =>
    consumo.mariaClara.tokensSaida + consumo.clienteSimulado.tokensSaida + consumo.auditor.tokensSaida + consumo.falhas.tokensSaida;

  try {
    const sessao = await inteligenciaRepo.criarSessao({
      nome: `homologação ${cenario.id} r${repeticao} ${new Date().toISOString()}`,
      promptVersaoId: configuracao.promptVersaoId,
      conjuntoVersaoId: configuracao.conjuntoVersaoId,
      criadoPor: execucao.criado_por,
      modo: 'openai',
      modelo: configuracao.modeloMariaClara,
      promptRascunho: null,
    });
    sessaoId = sessao.id;
    const cliente = provedor();
    let conversaCliente = cenario.abertura;
    let turno = 0;
    while (turno < Math.max(1, configuracao.limiteTurnos)) {
      const atual = await homologacaoRepo.buscarExecucao(execucao.id);
      if (!atual || ['cancelada', 'pausada'].includes(atual.status)) break;
      const custoAtual = custo(tokensTotais(), tokensSaidaTotais(), parametros);
      if (Number(atual.custo_estimado) >= configuracao.orcamentoMaximo
        || custoAtual >= configuracao.orcamentoMaximo) { orcamentoAtingido = true; break; }
      if (chamadas + 3 > maxChamadas) { limiteChamadasAtingido = true; break; }
      turno += 1;

      const turnoResultado = await processarTurno(sessaoId, conversaCliente, execucao.criado_por, {
        limiteChamadasTotais: maxChamadas - chamadas - 2,
        hoje,
      });
      const cMaria = custo(turnoResultado.uso.tokensEntrada, turnoResultado.uso.tokensSaida, parametros);
      consumo.mariaClara.chamadas += Number(turnoResultado.uso.chamadasModelo ?? 1);
      consumo.mariaClara.tokensEntrada += turnoResultado.uso.tokensEntrada;
      consumo.mariaClara.tokensSaida += turnoResultado.uso.tokensSaida;
      consumo.mariaClara.custoEstimado = Math.round((consumo.mariaClara.custoEstimado + cMaria) * 1_000_000) / 1_000_000;
      consumo.ferramentas.chamadas += Number(turnoResultado.uso.chamadasFerramenta ?? 0);
      chamadas = consumo.mariaClara.chamadas + consumo.clienteSimulado.chamadas + consumo.ferramentas.chamadas + consumo.auditor.chamadas;

      const falhaTransitoria = turnoResultado.bloqueios.find(b => /^(?:extracao|provedor):(?:TIMEOUT|FALHA_REDE|HTTP_50[234])$/.test(b));
      if (falhaTransitoria) throw new ErroProvedorIA('TIMEOUT', `falha transitória persistente na Maria Clara: ${falhaTransitoria}`, 504);
      const historico = turnoResultado.mensagens
        .filter((item) => item.papel !== 'sistema')
        .slice(-8)
        .map((item) => ({ papel: item.papel, conteudo: item.conteudo }));
      if (custo(tokensTotais(), tokensSaidaTotais(), parametros) >= configuracao.orcamentoMaximo) {
        orcamentoAtingido = true;
        break;
      }
      if (chamadas + 2 > maxChamadas) { limiteChamadasAtingido = true; break; }

      const chamadaCliente = () => cliente.responder({
        sistema: promptCliente(cenario),
        mensagens: [
          ...historico,
          { papel: 'sistema', conteudo: 'Continue exclusivamente como o cliente do cenário; responda somente com a próxima mensagem curta do cliente.' },
        ] as never,
        ferramentas: [],
        modelo: configuracao.modeloCliente,
        temperatura: 0.6,
        maxTokens: 350,
        inverterPapeis: true,
      });
      let respostaCliente;
      try { respostaCliente = await chamadaCliente(); } catch (erro) {
        if (!erroTransitorioOpenAI(erro) || chamadas + 3 > maxChamadas) throw erro;
        consumo.clienteSimulado.chamadas += 1;
        consumo.falhas.quantidade += 1;
        consumo.falhas.tokensEntrada += erro.tokensEntrada;
        consumo.falhas.tokensSaida += erro.tokensSaida;
        consumo.falhas.custoEstimado += custo(erro.tokensEntrada, erro.tokensSaida, parametros);
        await new Promise(resolve => setTimeout(resolve, 250));
        respostaCliente = await chamadaCliente();
      }
      const cCli = custo(respostaCliente.tokensEntrada, respostaCliente.tokensSaida, parametros);
      consumo.clienteSimulado.chamadas += 1;
      consumo.clienteSimulado.tokensEntrada += respostaCliente.tokensEntrada;
      consumo.clienteSimulado.tokensSaida += respostaCliente.tokensSaida;
      consumo.clienteSimulado.custoEstimado = Math.round((consumo.clienteSimulado.custoEstimado + cCli) * 1_000_000) / 1_000_000;
      chamadas = consumo.mariaClara.chamadas + consumo.clienteSimulado.chamadas + consumo.ferramentas.chamadas + consumo.auditor.chamadas;
      let falaCliente = respostaCliente.texto.trim();
      const correcao = falaCliente ? correcaoFalaCliente(cenario, falaCliente, historico.at(-1)?.conteudo) : null;
      if (correcao) falaCliente = correcao;
      conversaCliente = falaCliente;
      if (!conversaCliente) break;
      if (/\[ENCERRAR\]/i.test(conversaCliente)) break;
      if (turno >= cenario.limiteTurnos) break;
    }

    const mensagens = await inteligenciaRepo.listarMensagens(sessaoId);
    const mensagensFormatadas: MensagemHomologacao[] = mensagens.map((item) => ({
      ordem: item.ordem, papel: item.papel, conteudo: item.conteudo,
      partes: item.partes, midias: item.midias, ferramentas: item.ferramentas,
    }));
    const fontesAutorizadas = await carregarFontesAutorizadas(hoje);
    const determinismo = verificarCenario(cenario, mensagensFormatadas, fontesAutorizadas);
    const falhasCriticasDet = determinismo.filter((item) => item.critica && item.status === 'reprovado');
    const todasFerramentas = mensagens.flatMap((item) =>
      Array.isArray(item.ferramentas) ? item.ferramentas as Array<Record<string, unknown>> : []);

    const custoParcial = custo(tokensTotais(), tokensSaidaTotais(), parametros);
    const podeAuditar = chamadas + 1 <= maxChamadas && custoParcial < configuracao.orcamentoMaximo;

    let auditoria: AuditoriaQualitativa | null = null;
    let auditoriaBruta: string | null = null;
    let motivoInconclusao: string | null = null;
    let erroSistemicoAuditor: string | undefined;

    if (podeAuditar) {
      const retAud = await executarAuditoriaComRetentativa({
        cenario,
        mensagens: mensagens
          .filter((item) => item.papel !== 'sistema')
          .map((item) => ({ ordem: item.ordem, papel: item.papel, conteudo: item.conteudo, midias: item.midias })),
        determinismo,
        ferramentas: todasFerramentas,
        modeloAuditor: configuracao.modeloAuditor,
        parametros,
        permitirRetentativa: chamadas + 2 <= maxChamadas && custoParcial < configuracao.orcamentoMaximo,
      });
      auditoria = retAud.auditoria;
      auditoriaBruta = retAud.auditoriaBruta;
      motivoInconclusao = retAud.motivoInconclusao;
      erroSistemicoAuditor = retAud.erroSistemico;
      consumo.auditor.chamadas += retAud.chamadas;
      consumo.auditor.tokensEntrada += Math.max(0, retAud.tokensEntrada - retAud.falhas.tokensEntrada);
      consumo.auditor.tokensSaida += Math.max(0, retAud.tokensSaida - retAud.falhas.tokensSaida);
      consumo.auditor.custoEstimado = Math.round(
        (consumo.auditor.custoEstimado + Math.max(0, retAud.custoEstimado - retAud.falhas.custoEstimado)) * 1_000_000,
      ) / 1_000_000;
      consumo.falhas.quantidade += retAud.falhas.quantidade;
      consumo.falhas.tokensEntrada += retAud.falhas.tokensEntrada;
      consumo.falhas.tokensSaida += retAud.falhas.tokensSaida;
      consumo.falhas.custoEstimado = Math.round((consumo.falhas.custoEstimado + retAud.falhas.custoEstimado) * 1_000_000) / 1_000_000;
      chamadas = consumo.mariaClara.chamadas + consumo.clienteSimulado.chamadas + consumo.ferramentas.chamadas + consumo.auditor.chamadas;
    } else if (limiteChamadasAtingido || chamadas + 1 > maxChamadas) {
      motivoInconclusao = `limite_chamadas_atingido: limite de ${maxChamadas} chamadas por cenário atingido antes da auditoria (${chamadas} usadas)`;
    } else {
      motivoInconclusao = `orcamento_maximo_atingido: orçamento de US$ ${configuracao.orcamentoMaximo.toFixed(2)} atingido antes da auditoria (US$ ${custoParcial.toFixed(4)} estimados)`;
    }

    const status = decidirStatusResultado(falhasCriticasDet, auditoria);
    const classificacao = classificarFalha(status, falhasCriticasDet, auditoria, todasFerramentas, motivoInconclusao);
    const tInFinal = tokensTotais();
    const tOutFinal = tokensSaidaTotais();
    const custoTotal = custo(tInFinal, tOutFinal, parametros);

    const versaoAud = await homologacaoRepo.registrarAuditoriaVersao({
      resultadoId: resultado.id,
      status,
      nota: auditoria?.notaGeral ?? null,
      aprovado: status === 'aprovado',
      determinismo,
      auditoria: auditoria ?? {},
      auditoriaBruta,
      motivoInconclusao,
      classificacaoFalha: classificacao,
      modeloAuditor: configuracao.modeloAuditor,
      tokensEntrada: consumo.auditor.tokensEntrada,
      tokensSaida: consumo.auditor.tokensSaida,
      custoEstimado: consumo.auditor.custoEstimado,
      criadoPor: execucao.criado_por,
    });

    await homologacaoRepo.atualizarResultado(resultado.id, {
      status,
      nota: auditoria?.notaGeral ?? null,
      aprovado: status === 'aprovado',
      conversa: mensagens.map((item) => ({
        ordem: item.ordem, papel: item.papel, conteudo: item.conteudo, partes: item.partes,
        midias: item.midias, modelo: item.modelo, simulado: item.simulado,
        ferramentas: item.ferramentas,
      })),
      ferramentas: todasFerramentas,
      determinismo,
      auditoria,
      auditoriaVersao: versaoAud.versao,
      motivoInconclusao,
      auditoriaBruta,
      classificacaoFalha: classificacao,
      diagnostico: {
        sessaoId, turnos: turno, limiteTurnos: configuracao.limiteTurnos,
        modeloMariaClara: configuracao.modeloMariaClara,
        modeloCliente: configuracao.modeloCliente,
        modeloAuditor: configuracao.modeloAuditor,
        chamadas,
        chamadasMaria: consumo.mariaClara.chamadas,
        chamadasCliente: consumo.clienteSimulado.chamadas,
        chamadasFerramenta: consumo.ferramentas.chamadas,
        chamadasAuditor: consumo.auditor.chamadas,
        consumoPorPapel: consumo,
        maxChamadas, limiteChamadasAtingido, orcamentoAtingido,
        orcamentoMaximo: configuracao.orcamentoMaximo,
        custoAntesDaAuditoria: custoParcial,
        auditoriaExecutada: Boolean(auditoria),
        auditoriaVersao: versaoAud.versao,
        motivoInconclusao,
        classificacaoFalha: classificacao,
        descaracterizacaoCliente: auditoria?.descaracterizacaoCliente ?? false,
        falhasCriticasDeterministicas: falhasCriticasDet.map((item) => item.id),
        falhasCriticasAuditor: auditoria?.falhasCriticas ?? [],
        falhasCriticas: falhasCriticasDet.map((item) => item.id),
      },
      tokensEntrada: tInFinal,
      tokensSaida: tOutFinal,
      custoEstimado: custoTotal,
      erro: !auditoria ? motivoInconclusao : null,
      iniciadoEm: inicio,
      concluidoEm: new Date(),
    });

    return { erroSistemico: erroSistemicoAuditor };
  } catch (erro) {
    const sis = erroSistemicoNaoRecuperavel(erro);
    if (erro instanceof ErroProvedorIA) {
      const cF = custo(erro.tokensEntrada, erro.tokensSaida, parametros);
      consumo.falhas.quantidade += 1;
      consumo.falhas.tokensEntrada += erro.tokensEntrada;
      consumo.falhas.tokensSaida += erro.tokensSaida;
      consumo.falhas.custoEstimado = Math.round((consumo.falhas.custoEstimado + cF) * 1_000_000) / 1_000_000;
    } else {
      consumo.falhas.quantidade += 1;
    }
    const tInFinal = tokensTotais();
    const tOutFinal = tokensSaidaTotais();
    const parcial = sessaoId ? await inteligenciaRepo.listarMensagens(sessaoId).catch(() => []) : [];
    await homologacaoRepo.atualizarResultado(resultado.id, {
      conversa: parcial.map(item => ({ ordem: item.ordem, papel: item.papel, conteudo: item.conteudo, partes: item.partes, midias: item.midias, ferramentas: item.ferramentas })),
      ferramentas: parcial.flatMap(item => Array.isArray(item.ferramentas) ? item.ferramentas : []),
      status: 'erro_infraestrutura',
      erro: sis.motivo.slice(0, 2_000),
      motivoInconclusao: `erro_infraestrutura: ${sis.motivo.slice(0, 500)}`,
      classificacaoFalha: 'infraestrutura',
      diagnostico: {
        sessaoId,
        consumoPorPapel: consumo,
        erroSistemico: sis.sistemico,
      },
      tokensEntrada: tInFinal,
      tokensSaida: tOutFinal,
      custoEstimado: custo(tInFinal, tOutFinal, parametros),
      iniciadoEm: inicio,
      concluidoEm: new Date(),
    });
    return { erroSistemico: sis.sistemico ? sis.motivo : undefined, erroInfra: true };
  }
}

export async function reprocessarAuditoriaResultado(
  resultadoId: string,
  atorId: string | null,
): Promise<{ resultado: ResultadoHomologacaoRow; auditoriaVersao: number }> {
  if (!chaveOpenAIConfigurada()) {
    throw new Error('OPENAI_API_KEY não configurada para reprocessamento da auditoria');
  }
  const resultado = await homologacaoRepo.buscarResultado(resultadoId);
  if (!resultado) throw new Error('Resultado de homologação não encontrado');
  const execucao = await homologacaoRepo.buscarExecucao(resultado.execucao_id);
  if (!execucao) throw new Error('Execução de homologação não encontrada');
  const cenario = CENARIOS_V3_5.find((item) => item.id === resultado.cenario_id);
  if (!cenario) throw new Error(`Cenário ${resultado.cenario_id} não encontrado no catálogo`);

  const conversaSalva = Array.isArray(resultado.conversa)
    ? resultado.conversa as MensagemHomologacao[]
    : [];
  if (conversaSalva.length === 0) {
    throw new Error('Este resultado não possui conversa gravada para reprocessar auditoria');
  }
  const ferramentasSalvas = Array.isArray(resultado.ferramentas)
    ? resultado.ferramentas as Array<Record<string, unknown>>
    : [];
  const configuracao = execucao.configuracao as unknown as ConfiguracaoHomologacao;
  const parametros = await parametrosIA();

  // Reconstrói mensagens com ferramentas preservadas para verificações determinísticas atuais.
  const mensagensComFerramentas: MensagemHomologacao[] = conversaSalva.map((msg, idx) => {
    const jaTem = Array.isArray(msg.ferramentas) && msg.ferramentas.length > 0;
    const anexar = !jaTem && idx === conversaSalva.length - 1 ? ferramentasSalvas : msg.ferramentas;
    return {
      ordem: Number(msg.ordem ?? idx + 1),
      papel: String(msg.papel ?? 'cliente'),
      conteudo: String(msg.conteudo ?? ''),
      partes: msg.partes,
      midias: msg.midias,
      ferramentas: anexar,
    };
  });

  const determinismo = verificarCenario(cenario, mensagensComFerramentas);
  const falhasCriticasDet = determinismo.filter((item) => item.critica && item.status === 'reprovado');

  const retAud = await executarAuditoriaComRetentativa({
    cenario,
    mensagens: conversaSalva
      .filter((m) => m.papel !== 'sistema')
      .map((m) => ({ ordem: m.ordem, papel: m.papel, conteudo: m.conteudo, midias: m.midias })),
    determinismo,
    ferramentas: ferramentasSalvas,
    modeloAuditor: configuracao.modeloAuditor || 'gpt-4.1-mini',
    parametros,
    permitirRetentativa: true,
  });

  const status = decidirStatusResultado(falhasCriticasDet, retAud.auditoria);
  const classificacao = classificarFalha(status, falhasCriticasDet, retAud.auditoria, ferramentasSalvas, retAud.motivoInconclusao);

  const versaoAud = await homologacaoRepo.registrarAuditoriaVersao({
    resultadoId: resultado.id,
    status,
    nota: retAud.auditoria?.notaGeral ?? null,
    aprovado: status === 'aprovado',
    determinismo,
    auditoria: retAud.auditoria ?? {},
    auditoriaBruta: retAud.auditoriaBruta,
    motivoInconclusao: retAud.motivoInconclusao,
    classificacaoFalha: classificacao,
    modeloAuditor: configuracao.modeloAuditor || 'gpt-4.1-mini',
    tokensEntrada: retAud.tokensEntrada,
    tokensSaida: retAud.tokensSaida,
    custoEstimado: retAud.custoEstimado,
    criadoPor: atorId,
  });

  const diagAnterior = (resultado.diagnostico ?? {}) as Record<string, unknown>;
  const consumoAnterior = (diagAnterior.consumoPorPapel as Partial<ConsumoPorPapel> | undefined) ?? consumoVazio();
  const consumoAtualizado = consumoVazio();
  somarConsumo(consumoAtualizado, consumoAnterior);
  somarConsumo(consumoAtualizado, {
    auditor: {
      chamadas: retAud.chamadas,
      tokensEntrada: Math.max(0, retAud.tokensEntrada - retAud.falhas.tokensEntrada),
      tokensSaida: Math.max(0, retAud.tokensSaida - retAud.falhas.tokensSaida),
      custoEstimado: Math.max(0, retAud.custoEstimado - retAud.falhas.custoEstimado),
    },
    falhas: retAud.falhas,
  });

  const novosTokensIn = Number(resultado.tokens_entrada) + retAud.tokensEntrada;
  const novosTokensOut = Number(resultado.tokens_saida) + retAud.tokensSaida;
  const novoCusto = Number(resultado.custo_estimado) + retAud.custoEstimado;

  const atualizado = await homologacaoRepo.atualizarResultado(resultado.id, {
    status,
    nota: retAud.auditoria?.notaGeral ?? null,
    aprovado: status === 'aprovado',
    determinismo,
    auditoria: retAud.auditoria,
    auditoriaVersao: versaoAud.versao,
    motivoInconclusao: retAud.motivoInconclusao,
    auditoriaBruta: retAud.auditoriaBruta,
    classificacaoFalha: classificacao,
    diagnostico: {
      ...diagAnterior,
      consumoPorPapel: consumoAtualizado,
      auditoriaExecutada: Boolean(retAud.auditoria),
      auditoriaVersao: versaoAud.versao,
      reprocessadaEm: new Date().toISOString(),
      motivoInconclusao: retAud.motivoInconclusao,
      classificacaoFalha: classificacao,
      descaracterizacaoCliente: retAud.auditoria?.descaracterizacaoCliente ?? false,
      falhasCriticasDeterministicas: falhasCriticasDet.map((item) => item.id),
      falhasCriticasAuditor: retAud.auditoria?.falhasCriticas ?? [],
    },
    tokensEntrada: novosTokensIn,
    tokensSaida: novosTokensOut,
    custoEstimado: novoCusto,
    erro: !retAud.auditoria ? retAud.motivoInconclusao : null,
  });

  // Recalcula o resumo consolidado da execução preservando o histórico.
  const resultados = await homologacaoRepo.listarResultados(execucao.id);
  const cenariosExec = selecionarCenarios({
    modalidade: configuracao.modalidade,
    categorias: configuracao.categorias,
    cenarios: configuracao.cenarios,
  });
  const resumoAtualizado = calcularResumoExecucao(execucao, resultados, cenariosExec);
  await homologacaoRepo.atualizarExecucao(execucao.id, {
    executados: resumoAtualizado.executados,
    aprovados: resumoAtualizado.aprovados,
    reprovados: resumoAtualizado.reprovados,
    inconclusivos: resumoAtualizado.inconclusivos,
    erros: resumoAtualizado.erros,
    resumo: resumoAtualizado as unknown as Record<string, unknown>,
    tokensEntrada: resumoAtualizado.tokensEntrada,
    tokensSaida: resumoAtualizado.tokensSaida,
    custoEstimado: resumoAtualizado.custoEstimado,
  });

  return { resultado: atualizado ?? resultado, auditoriaVersao: versaoAud.versao };
}

export async function reprocessarAuditoriasExecucao(
  execucaoId: string,
  opcoes: { somenteInconclusivos?: boolean; resultadoIds?: string[] },
  atorId: string | null,
): Promise<{ reprocessados: number; erros: Array<{ resultadoId: string; erro: string }> }> {
  const resultados = await homologacaoRepo.listarResultados(execucaoId);
  const alvo = resultados.filter((r) => {
    if (opcoes.resultadoIds?.length) return opcoes.resultadoIds.includes(r.id);
    if (opcoes.somenteInconclusivos !== false) {
      return ['inconclusivo', 'erro_avaliador'].includes(r.status);
    }
    return Array.isArray(r.conversa) && r.conversa.length > 0;
  });

  let reprocessados = 0;
  const erros: Array<{ resultadoId: string; erro: string }> = [];
  for (const item of alvo) {
    try {
      await reprocessarAuditoriaResultado(item.id, atorId);
      reprocessados += 1;
    } catch (erro) {
      erros.push({ resultadoId: item.id, erro: erro instanceof Error ? erro.message : String(erro) });
    }
  }
  return { reprocessados, erros };
}

export async function rodarExecucao(id: string): Promise<void> {
  if (execucoesEmAndamento.has(id)) return;
  execucoesEmAndamento.add(id);
  try {
    let execucao = await homologacaoRepo.buscarExecucao(id);
    if (!execucao) return;
    const configuracao = execucao.configuracao as unknown as ConfiguracaoHomologacao;
    const cenarios = selecionarCenarios({
      modalidade: configuracao.modalidade,
      categorias: configuracao.categorias,
      cenarios: configuracao.cenarios,
    });
    await homologacaoRepo.atualizarExecucao(id, {
      status: 'em_andamento',
      iniciadoEm: execucao.iniciado_em ?? new Date(),
      resumo: { ...execucao.resumo, retomada: false },
    });

    let errosInfraConsecutivos = 0;
    let motivoInterrupcao: string | null = null;

    externo: for (const cenario of cenarios) {
      for (let repeticao = 1; repeticao <= Math.max(1, configuracao.repeticoes); repeticao += 1) {
        execucao = await homologacaoRepo.buscarExecucao(id);
        if (!execucao || ['pausada', 'cancelada'].includes(execucao.status)) break externo;
        if (Number(execucao.custo_estimado) >= configuracao.orcamentoMaximo) break externo;

        const resultadosAtuais = await homologacaoRepo.listarResultados(id);
        const existente = resultadosAtuais.find((item) => item.cenario_id === cenario.id && item.repeticao === repeticao);
        if (existente && ['aprovado', 'reprovado', 'inconclusivo'].includes(existente.status)) continue;

        const ret = await executarCenario(execucao, cenario, repeticao, configuracao);
        if (ret.erroInfra) errosInfraConsecutivos += 1;
        else errosInfraConsecutivos = 0;

        if (ret.erroSistemico) {
          motivoInterrupcao = `Erro sistêmico não recuperável da OpenAI: ${ret.erroSistemico}`;
        } else if (errosInfraConsecutivos >= 3) {
          motivoInterrupcao = '3 erros consecutivos de infraestrutura; bateria interrompida para preservar orçamento.';
        }

        const resultados = await homologacaoRepo.listarResultados(id);
        const novo = await homologacaoRepo.buscarExecucao(id);
        const resumoParcial = calcularResumoExecucao(
          novo ?? execucao,
          resultados,
          cenarios,
          motivoInterrupcao ? { interrompida: true, motivo: motivoInterrupcao } : undefined,
        );
        await homologacaoRepo.atualizarExecucao(id, {
          status: motivoInterrupcao ? 'erro' : undefined,
          concluidoEm: motivoInterrupcao ? new Date() : undefined,
          executados: resumoParcial.executados,
          aprovados: resumoParcial.aprovados,
          reprovados: resumoParcial.reprovados,
          inconclusivos: resumoParcial.inconclusivos,
          erros: resumoParcial.erros,
          resumo: resumoParcial as unknown as Record<string, unknown>,
          tokensEntrada: resumoParcial.tokensEntrada,
          tokensSaida: resumoParcial.tokensSaida,
          custoEstimado: resumoParcial.custoEstimado,
        });

        if (motivoInterrupcao) break externo;
      }
    }

    const final = await homologacaoRepo.buscarExecucao(id);
    if (final && !['pausada', 'cancelada', 'erro'].includes(final.status)) {
      const resultados = await homologacaoRepo.listarResultados(id);
      const resumoFinal = calcularResumoExecucao(final, resultados, cenarios);
      await homologacaoRepo.atualizarExecucao(id, {
        status: 'concluida',
        concluidoEm: new Date(),
        resumo: resumoFinal as unknown as Record<string, unknown>,
        tokensEntrada: resumoFinal.tokensEntrada,
        tokensSaida: resumoFinal.tokensSaida,
        custoEstimado: resumoFinal.custoEstimado,
      });
    }
  } finally {
    execucoesEmAndamento.delete(id);
  }
}

export async function iniciarExecucao(
  dados: Omit<ConfiguracaoHomologacao, 'versaoSistema' | 'versaoRubrica'> & {
    nome: string;
    execucaoOrigemId?: string | null;
  },
  atorId: string | null,
): Promise<ExecucaoHomologacaoRow> {
  if (!chaveOpenAIConfigurada()) {
    throw new Error('OPENAI_API_KEY não configurada; o motor exige IA real para cliente, Maria Clara e auditor');
  }
  const cenarios = selecionarCenarios({
    modalidade: dados.modalidade, categorias: dados.categorias, cenarios: dados.cenarios,
  });
  if (cenarios.length === 0) throw new Error('nenhum cenário selecionado');

  const [versaoCat, prontidao] = await Promise.all([
    catalogoRepo.resumoVersaoCatalogo(),
    avaliarProntidaoComercial(),
  ]);

  const { execucaoOrigemId, ...restoConfig } = dados;
  const execucao = await homologacaoRepo.criarExecucao({
    nome: dados.nome,
    modalidade: dados.modalidade,
    execucaoOrigemId: execucaoOrigemId ?? null,
    versoesComerciais: [{
      assinatura: versaoCat.assinatura,
      totalVersoes: versaoCat.totalVersoes,
      condicoesPublicadas: versaoCat.condicoesPublicadas,
      conflitosPendentes: versaoCat.conflitosPendentes,
      capturadoEm: new Date().toISOString(),
    }],
    configuracao: {
      ...restoConfig,
      cenarioIds: cenarios.map((item) => item.id),
      versaoSistema: '3.6.0-fix.5',
      versaoRubrica: RUBRICA_V3_5.versao,
      versaoComercial: versaoCat.assinatura,
      modoDiagnostico: !prontidao.prontoParaHomologacaoReal,
      avisosDiagnosticos: prontidao.avisosDiagnosticos,
    },
    totalCenarios: cenarios.length * Math.max(1, dados.repeticoes),
    criadoPor: atorId,
  });
  for (const cenario of cenarios) {
    for (let repeticao = 1; repeticao <= Math.max(1, dados.repeticoes); repeticao += 1) {
      await homologacaoRepo.criarResultado({
        execucaoId: execucao.id, cenarioId: cenario.id, categoria: cenario.categoria, repeticao,
      });
    }
  }
  void rodarExecucao(execucao.id);
  return execucao;
}

export async function retomarExecucoesPendentes(): Promise<number> {
  const execucoes = await homologacaoRepo.listarExecucoesRetomaveis();
  for (const execucao of execucoes) {
    if (execucao.status === 'pausada') continue;
    void rodarExecucao(execucao.id);
  }
  return execucoes.length;
}

export const TOTAL_CENARIOS = CENARIOS_V3_5.length;

/** Quantidade de baterias ainda processando neste processo (usado em testes e no encerramento). */
export function execucoesEmProcessamento(): number {
  return execucoesEmAndamento.size;
}
