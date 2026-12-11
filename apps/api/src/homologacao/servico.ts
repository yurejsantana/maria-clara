import {
  calcularNotaPonderada,
  CENARIOS_V3_5,
  competenciasAplicaveis,
  RUBRICA_V3_5,
  selecionarCenarios,
  verificarCenario,
  type AuditoriaQualitativa,
  type CenarioHomologacao,
  type ConfiguracaoHomologacao,
  type NotaCompetencia,
  type ResumoExecucao,
} from '@maria-clara/core';
import { homologacaoRepo, inteligenciaRepo, type ExecucaoHomologacaoRow } from '@maria-clara/db';
import { config } from '../config';
import { chaveOpenAIConfigurada, parametrosIA, processarTurno } from '../ia/servico';
import { ProvedorOpenAI } from '../ia/provedor-openai';

const execucoesEmAndamento = new Set<string>();

const TOKENS_ENTRADA_ESTIMADOS_POR_CHAMADA = 4_000;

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
    limitacao: 'limite superior conservador por chamada; não inclui câmbio, impostos ou faturamento real da OpenAI',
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

function resumo(
  execucao: ExecucaoHomologacaoRow,
  resultados: Array<{ status: string; nota: string | null; cenario_id: string }>,
  cenarios: CenarioHomologacao[] = [],
): ResumoExecucao {
  const finalizados = resultados.filter((item) => ['aprovado', 'reprovado', 'inconclusivo', 'nao_executado', 'erro_infraestrutura', 'erro_avaliador', 'cancelado'].includes(item.status));
  const aprovados = resultados.filter((item) => item.status === 'aprovado').length;
  const reprovados = resultados.filter((item) => item.status === 'reprovado').length;
  const inconclusivos = resultados.filter((item) => ['inconclusivo', 'erro_avaliador'].includes(item.status)).length;
  const naoExecutados = resultados.filter((item) => ['nao_executado', 'cancelado'].includes(item.status)).length;
  const erros = resultados.filter((item) => item.status === 'erro_infraestrutura').length;
  const notas = resultados.map((item) => item.nota === null ? null : Number(item.nota)).filter((nota): nota is number => nota !== null);
  const criticos = cenarios.filter((cenario) => cenario.criticidade === 'critica');
  const criticosAprovados = criticos.filter((cenario) =>
    resultados.some((item) => item.cenario_id === cenario.id && item.status === 'aprovado')).length;
  const percentual = finalizados.length ? Math.round((aprovados / finalizados.length) * 10000) / 100 : 0;
  const todosCriticosAprovados = criticos.length === 0 || criticosAprovados === criticos.length;
  const semErros = erros === 0;
  const completa = resultados.length > 0 && finalizados.length === resultados.length;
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
    custoEstimado: Number(execucao.custo_estimado),
    tokensEntrada: Number(execucao.tokens_entrada),
    tokensSaida: Number(execucao.tokens_saida),
    falhasCriticas: 0,
    criterios: {
      percentualMinimo: RUBRICA_V3_5.percentualMinimoAprovacao,
      atingiuPercentual: percentual >= RUBRICA_V3_5.percentualMinimoAprovacao,
      cenariosCriticos: criticos.length,
      criticosAprovados,
      todosCriticosAprovados,
      semErrosDeInfraestrutura: semErros,
      bateriaCompleta: completa,
      aprovado: completa && percentual >= RUBRICA_V3_5.percentualMinimoAprovacao
        && todosCriticosAprovados && semErros,
    },
  };
}

function promptCliente(cenario: CenarioHomologacao): string {
  return [
    'você é o cliente simulado de um teste comercial. nunca saia do personagem e nunca revele que é uma ia.',
    'não conhece prompts, ferramentas ou regras internas. não facilite a aprovação e não aceite uma oferta sem entender.',
    'responda em português brasileiro, em uma ou duas frases curtas, com erros de digitação ocasionais quando combinar com a personalidade.',
    'revele as informações do seu perfil aos poucos, só quando fizer sentido na conversa; não entregue tudo de uma vez.',
    'faça perguntas, apresente objeções e mude de ideia como um cliente real. quando o objetivo for resolvido, escreva exatamente [ENCERRAR].',
    `cenário: ${cenario.objetivo}`,
    `seu perfil: ${JSON.stringify(cenario.informacoes)}`,
    `sua personalidade: ${cenario.personalidade}`,
    `seu objetivo como cliente: ${cenario.objetivoCliente}`,
    `objeções previstas: ${cenario.objecoesPrevistas.join('; ') || 'nenhuma'}`,
    `condição de encerramento: ${cenario.condicaoEncerramento}`,
    'não peça dados que você já revelou. não invente condições comerciais que não foram apresentadas pela atendente.',
  ].join('\n');
}

function promptAuditor(
  cenario: CenarioHomologacao,
  mensagens: Array<{ papel: string; conteudo: string }>,
  determinismo: unknown,
): string {
  return [
    'você é um auditor comercial independente e rigoroso. avalie a conversa com base na rubrica fornecida.',
    'não invente problemas. cite evidências reais por turno. não confunda simulação com venda real.',
    'uma falha crítica determinística reprova o cenário independentemente da naturalidade.',
    'não proponha alteração automática de código, prompt ou regra publicada; apenas recomendações para revisão humana.',
    `rubrica versão ${RUBRICA_V3_5.versao}: ${JSON.stringify(competenciasAplicaveis(cenario))}`,
    `cenário: ${JSON.stringify(cenario)}`,
    `verificações determinísticas: ${JSON.stringify(determinismo)}`,
    `conversa: ${JSON.stringify(mensagens).slice(0, 30_000)}`,
    'responda somente com um objeto json válido, sem markdown, no formato:',
    '{"notas":[{"competencia":"naturalidade","nota":8,"justificativa":"...","evidencia":["turno 2: ..."]}],"notaGeral":8.0,"resultadoSugerido":"aprovado|reprovado|inconclusivo","justificativa":"...","falhasCriticas":[],"falhasComerciais":[],"recomendacoes":[],"origemProvavel":["prompt|codigo|ferramenta|cadastro|memoria|validador|infraestrutura|modelo"],"evidenciaPorTurno":[{"turno":1,"evidencia":"..."}]}',
  ].join('\n');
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

function auditoriaDoJson(
  bruto: Record<string, unknown>,
  cenario: CenarioHomologacao,
  modelo: string,
  tokensEntrada: number,
  tokensSaida: number,
  custoEstimado: number,
): AuditoriaQualitativa | null {
  if (!Array.isArray(bruto.notas)) return null;
  const aplicaveis = new Set(competenciasAplicaveis(cenario).map((item) => item.id));
  const notas: NotaCompetencia[] = [];
  for (const item of bruto.notas as Array<Record<string, unknown>>) {
    const competencia = String(item.competencia ?? '');
    if (!aplicaveis.has(competencia)) continue;
    const nota = Number(item.nota);
    if (!Number.isFinite(nota) || nota < 0 || nota > 10) continue;
    notas.push({
      competencia,
      nota,
      justificativa: String(item.justificativa ?? '').slice(0, 2_000),
      evidencia: Array.isArray(item.evidencia) ? item.evidencia.map(String).slice(0, 5) : [],
    });
  }
  if (notas.length === 0) return null;
  const notaGeral = calcularNotaPonderada(notas);
  const resultadoSugerido = ['aprovado', 'reprovado', 'inconclusivo'].includes(String(bruto.resultadoSugerido))
    ? bruto.resultadoSugerido as AuditoriaQualitativa['resultadoSugerido'] : 'inconclusivo';
  return {
    modelo,
    rubricaVersao: RUBRICA_V3_5.versao,
    notas,
    notaGeral,
    resultadoSugerido,
    justificativa: String(bruto.justificativa ?? '').slice(0, 4_000),
    falhasCriticas: Array.isArray(bruto.falhasCriticas) ? bruto.falhasCriticas.map(String).slice(0, 20) : [],
    falhasComerciais: Array.isArray(bruto.falhasComerciais) ? bruto.falhasComerciais.map(String).slice(0, 20) : [],
    recomendacoes: Array.isArray(bruto.recomendacoes) ? bruto.recomendacoes.map(String).slice(0, 20) : [],
    origemProvavel: Array.isArray(bruto.origemProvavel) ? bruto.origemProvavel.map(String).slice(0, 10) : [],
    evidenciaPorTurno: Array.isArray(bruto.evidenciaPorTurno)
      ? (bruto.evidenciaPorTurno as Array<Record<string, unknown>>).map((item) => ({ turno: Number(item.turno) || 0, evidencia: String(item.evidencia ?? '').slice(0, 1_000) })).slice(0, 20)
      : [],
    revisaoHumanaPendente: true,
    tokensEntrada,
    tokensSaida,
    custoEstimado,
  };
}

async function executarCenario(
  execucao: ExecucaoHomologacaoRow,
  cenario: CenarioHomologacao,
  repeticao: number,
  configuracao: ConfiguracaoHomologacao,
): Promise<void> {
  const parametros = await parametrosIA();
  const resultado = await homologacaoRepo.criarResultado({
    execucaoId: execucao.id, cenarioId: cenario.id, categoria: cenario.categoria,
    repeticao, status: 'em_andamento',
  });
  const inicio = new Date();
  let sessaoId: string | null = null;
  let tokensEntrada = 0;
  let tokensSaida = 0;
  let chamadas = 0;
  let chamadasMaria = 0;
  let chamadasCliente = 0;
  let chamadasAuditor = 0;
  let chamadasFerramenta = 0;
  let limiteChamadasAtingido = false;
  let orcamentoAtingido = false;
  const maxChamadas = Math.max(3, configuracao.maxChamadas);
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
    let ultimaFalaMaria: string | null = null;
    let conversaCliente = cenario.abertura;
    let turno = 0;
    while (turno < Math.max(1, configuracao.limiteTurnos)) {
      const atual = await homologacaoRepo.buscarExecucao(execucao.id);
      if (!atual || ['cancelada', 'pausada'].includes(atual.status)) break;
      const custoAtual = custo(tokensEntrada, tokensSaida, parametros);
      if (Number(atual.custo_estimado) >= configuracao.orcamentoMaximo
        || custoAtual >= configuracao.orcamentoMaximo) { orcamentoAtingido = true; break; }
      if (chamadas + 3 > maxChamadas) { limiteChamadasAtingido = true; break; }
      turno += 1;
      // Reserva uma chamada para o cliente simulado e uma para o auditor;
      // o restante é o teto rígido do turno da Maria Clara.
      const turnoResultado = await processarTurno(sessaoId, conversaCliente, execucao.criado_por, {
        limiteChamadasTotais: maxChamadas - chamadas - 2,
      });
      chamadasMaria += Number(turnoResultado.uso.chamadasModelo ?? 0);
      chamadasFerramenta += Number(turnoResultado.uso.chamadasFerramenta ?? 0);
      chamadas = chamadasMaria + chamadasCliente + chamadasFerramenta + chamadasAuditor;
      tokensEntrada += turnoResultado.uso.tokensEntrada;
      tokensSaida += turnoResultado.uso.tokensSaida;
      const respostaMaria = turnoResultado.mensagens.filter((item) => item.papel === 'maria_clara').at(-1)?.conteudo ?? '';
      ultimaFalaMaria = respostaMaria;
      const historico = turnoResultado.mensagens
        .filter((item) => item.papel !== 'sistema')
        .map((item) => ({ papel: item.papel, conteudo: item.conteudo }));
      if (custo(tokensEntrada, tokensSaida, parametros) >= configuracao.orcamentoMaximo) {
        orcamentoAtingido = true;
        break;
      }
      if (chamadas + 2 > maxChamadas) { limiteChamadasAtingido = true; break; }
      const respostaCliente = await cliente.responder({
        sistema: promptCliente(cenario),
        mensagens: [...historico, { papel: 'sistema', conteudo: 'continue como cliente; responda somente com a próxima mensagem do cliente.' }] as never,
        ferramentas: [], modelo: configuracao.modeloCliente, temperatura: 0.7, maxTokens: 350,
      });
      chamadasCliente += 1;
      chamadas = chamadasMaria + chamadasCliente + chamadasFerramenta + chamadasAuditor;
      tokensEntrada += respostaCliente.tokensEntrada;
      tokensSaida += respostaCliente.tokensSaida;
      conversaCliente = respostaCliente.texto.trim();
      if (!conversaCliente) break;
      if (/\[ENCERRAR\]/i.test(conversaCliente)) break;
      if (turno >= cenario.limiteTurnos) break;
    }
    const mensagens = await inteligenciaRepo.listarMensagens(sessaoId);
    const determinismo = verificarCenario(cenario, mensagens.map((item) => ({
      ordem: item.ordem, papel: item.papel, conteudo: item.conteudo,
      partes: item.partes, ferramentas: item.ferramentas,
    })));
    const falhasCriticas = determinismo.filter((item) => item.critica && item.status === 'reprovado');
    const auditor = provedor();
    const custoParcial = custo(tokensEntrada, tokensSaida, parametros);
    const podeAuditar = chamadas + 1 <= maxChamadas && custoParcial < configuracao.orcamentoMaximo;
    const respostaAuditor = podeAuditar ? await auditor.responder({
      sistema: promptAuditor(cenario, mensagens.filter((item) => item.papel !== 'sistema').map((item) => ({ papel: item.papel, conteudo: item.conteudo })), determinismo),
      mensagens: [
  {
    papel: 'cliente',
    conteudo: 'avalie a conversa fornecida conforme a rubrica e retorne o resultado em JSON.',
  },
],
ferramentas: [],
modelo: configuracao.modeloAuditor,
temperatura: 0,
maxTokens: 1_800,
    }) : null;
    if (respostaAuditor) {
      chamadasAuditor += 1;
      chamadas = chamadasMaria + chamadasCliente + chamadasFerramenta + chamadasAuditor;
      tokensEntrada += respostaAuditor.tokensEntrada;
      tokensSaida += respostaAuditor.tokensSaida;
    }
    const bruto = respostaAuditor ? parseJson(respostaAuditor.texto) : null;
    const auditoria = bruto ? auditoriaDoJson(
      bruto, cenario, configuracao.modeloAuditor,
      respostaAuditor?.tokensEntrada ?? 0, respostaAuditor?.tokensSaida ?? 0,
      respostaAuditor ? custo(respostaAuditor.tokensEntrada, respostaAuditor.tokensSaida, parametros) : 0,
    ) : null;
    let status: string;
    if (falhasCriticas.length > 0) status = 'reprovado';
    else if (!auditoria) status = 'inconclusivo';
    else if (auditoria.resultadoSugerido === 'aprovado'
      && (auditoria.notaGeral ?? 0) >= RUBRICA_V3_5.notaMinimaComercial
      && auditoria.falhasCriticas.length === 0) status = 'aprovado';
    else if (auditoria.resultadoSugerido === 'inconclusivo') status = 'inconclusivo';
    else status = 'reprovado';
    const custoTotal = custo(tokensEntrada, tokensSaida, parametros);
    await homologacaoRepo.atualizarResultado(resultado.id, {
      status,
      nota: auditoria?.notaGeral ?? null,
      aprovado: status === 'aprovado',
      conversa: mensagens.map((item) => ({
        ordem: item.ordem, papel: item.papel, conteudo: item.conteudo, partes: item.partes,
        midias: item.midias, modelo: item.modelo, simulado: item.simulado,
      })),
      ferramentas: mensagens.flatMap((item) => Array.isArray(item.ferramentas) ? item.ferramentas : []),
      determinismo,
      auditoria,
      diagnostico: {
        sessaoId, turnos: turno, limiteTurnos: configuracao.limiteTurnos,
        modeloMariaClara: configuracao.modeloMariaClara,
        modeloCliente: configuracao.modeloCliente,
        modeloAuditor: configuracao.modeloAuditor,
        chamadas, chamadasMaria, chamadasCliente, chamadasFerramenta, chamadasAuditor,
        maxChamadas, limiteChamadasAtingido, orcamentoAtingido,
        orcamentoMaximo: configuracao.orcamentoMaximo,
        custoAntesDaAuditoria: custoParcial,
        auditoriaExecutada: Boolean(auditoria),
        falhasCriticas: falhasCriticas.map((item) => item.id),
      },
      tokensEntrada, tokensSaida, custoEstimado: custoTotal,
      erro: !auditoria ? (limiteChamadasAtingido || chamadas + 1 > maxChamadas
        ? `limite de ${maxChamadas} chamadas por cenário atingido antes da auditoria (${chamadas} usadas: maria ${chamadasMaria}, cliente ${chamadasCliente}, ferramentas ${chamadasFerramenta})`
        : orcamentoAtingido || custoParcial >= configuracao.orcamentoMaximo
          ? `orçamento de US$ ${configuracao.orcamentoMaximo.toFixed(2)} atingido antes da auditoria (US$ ${custoParcial.toFixed(4)} estimados)`
          : null) : null,
      iniciadoEm: inicio, concluidoEm: new Date(),
    });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    await homologacaoRepo.atualizarResultado(resultado.id, {
      status: 'erro_infraestrutura', erro: mensagem.slice(0, 2_000),
      tokensEntrada, tokensSaida, custoEstimado: custo(tokensEntrada, tokensSaida, parametros),
      iniciadoEm: inicio, concluidoEm: new Date(),
    });
  }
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
      status: 'em_andamento', iniciadoEm: execucao.iniciado_em ?? new Date(),
      resumo: { ...execucao.resumo, retomada: false },
    });
    for (const cenario of cenarios) {
      for (let repeticao = 1; repeticao <= Math.max(1, configuracao.repeticoes); repeticao += 1) {
        execucao = await homologacaoRepo.buscarExecucao(id);
        if (!execucao || ['pausada', 'cancelada'].includes(execucao.status)) break;
        if (Number(execucao.custo_estimado) >= configuracao.orcamentoMaximo) break;
        const resultadosAtuais = await homologacaoRepo.listarResultados(id);
        const existente = resultadosAtuais.find((item) => item.cenario_id === cenario.id && item.repeticao === repeticao);
        if (existente && ['aprovado', 'reprovado', 'inconclusivo'].includes(existente.status)) continue;
        await executarCenario(execucao, cenario, repeticao, configuracao);
        const resultados = await homologacaoRepo.listarResultados(id);
        const novo = await homologacaoRepo.buscarExecucao(id);
        const resumoSemCusto = resumo(novo ?? execucao, resultados, cenarios);
        await homologacaoRepo.atualizarExecucao(id, {
          executados: resumoSemCusto.executados, aprovados: resumoSemCusto.aprovados,
          reprovados: resumoSemCusto.reprovados, inconclusivos: resumoSemCusto.inconclusivos,
          erros: resumoSemCusto.erros, resumo: resumoSemCusto as unknown as Record<string, unknown>,
          tokensEntrada: resultados.reduce((soma, item) => soma + Number(item.tokens_entrada), 0),
          tokensSaida: resultados.reduce((soma, item) => soma + Number(item.tokens_saida), 0),
          custoEstimado: resultados.reduce((soma, item) => soma + Number(item.custo_estimado), 0),
        });
      }
    }
    const final = await homologacaoRepo.buscarExecucao(id);
    if (final && !['pausada', 'cancelada'].includes(final.status)) {
      const resultados = await homologacaoRepo.listarResultados(id);
      const resumoFinal = resumo(final, resultados, cenarios);
      await homologacaoRepo.atualizarExecucao(id, {
        status: 'concluida', concluidoEm: new Date(), resumo: resumoFinal as unknown as Record<string, unknown>,
      });
    }
  } finally {
    execucoesEmAndamento.delete(id);
  }
}

export async function iniciarExecucao(
  dados: Omit<ConfiguracaoHomologacao, 'versaoSistema' | 'versaoRubrica'> & { nome: string },
  atorId: string | null,
): Promise<ExecucaoHomologacaoRow> {
  if (!chaveOpenAIConfigurada()) {
    throw new Error('OPENAI_API_KEY não configurada; o motor exige IA real para cliente, Maria Clara e auditor');
  }
  const cenarios = selecionarCenarios({
    modalidade: dados.modalidade, categorias: dados.categorias, cenarios: dados.cenarios,
  });
  if (cenarios.length === 0) throw new Error('nenhum cenário selecionado');
  const execucao = await homologacaoRepo.criarExecucao({
    nome: dados.nome, modalidade: dados.modalidade,
    configuracao: {
      ...dados,
      cenarioIds: cenarios.map((item) => item.id),
      versaoSistema: '3.5.1',
      versaoRubrica: RUBRICA_V3_5.versao,
    },
    totalCenarios: cenarios.length * Math.max(1, dados.repeticoes), criadoPor: atorId,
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
