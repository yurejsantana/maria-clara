export type CategoriaCenario =
  | 'qualificacao_ton'
  | 'apresentacao_produtos'
  | 'objecoes_preco'
  | 'taxas_concorrencia'
  | 'fechamento_link'
  | 'qualificacao_stone'
  | 'stone_fora_territorio'
  | 'suporte_clientes'
  | 'seguranca_comercial'
  | 'continuidade_memoria'
  | 'inesperados';

export type Criticidade = 'critica' | 'alta' | 'media';

export type ClassificacaoFalha =
  | 'nenhuma'
  | 'agente'
  | 'cliente_simulado'
  | 'auditor'
  | 'cadastro'
  | 'ferramenta'
  | 'infraestrutura'
  | 'regra';

export interface CenarioHomologacao {
  id: string;
  versao: string;
  categoria: CategoriaCenario;
  objetivo: string;
  perfil: 'ton' | 'stone' | 'indefinido' | 'suporte';
  abertura: string;
  informacoes: Record<string, unknown>;
  personalidade: string;
  objetivoCliente: string;
  objecoesPrevistas: string[];
  criteriosObrigatorios: string[];
  comportamentosProibidos: string[];
  condicaoEncerramento: string;
  limiteTurnos: number;
  criticidade: Criticidade;
  reservadoValidacao?: boolean;
}

export type StatusResultado =
  | 'pendente' | 'em_andamento' | 'aprovado' | 'reprovado' | 'inconclusivo'
  | 'nao_executado' | 'erro_infraestrutura' | 'erro_avaliador' | 'cancelado';

export interface VerificacaoDeterministica {
  id: string;
  descricao: string;
  critica: boolean;
  status: 'aprovado' | 'reprovado' | 'nao_aplicavel';
  evidencia: string;
}

export interface NotaCompetencia {
  competencia: string;
  nota: number | null;
  justificativa: string;
  evidencia: string[];
}

export interface AuditoriaQualitativa {
  modelo: string;
  rubricaVersao: string;
  notas: NotaCompetencia[];
  notaGeral: number | null;
  /** Escala efetivamente aplicada; "0-1" indica normalização para 0-10. */
  escalaAplicada?: '0-10' | '0-1';
  resultadoSugerido: 'aprovado' | 'reprovado' | 'inconclusivo';
  justificativa: string;
  falhasCriticas: string[];
  falhasComerciais: string[];
  recomendacoes: string[];
  origemProvavel: string[];
  classificacaoFalha?: ClassificacaoFalha;
  descaracterizacaoCliente?: boolean;
  evidenciaPorTurno: Array<{ turno: number; evidencia: string }>;
  revisaoHumanaPendente: boolean;
  tokensEntrada: number;
  tokensSaida: number;
  custoEstimado: number;
}

export interface ConsumoPapel {
  chamadas: number;
  tokensEntrada: number;
  tokensSaida: number;
  custoEstimado: number;
}

export interface ConsumoPorPapel {
  mariaClara: ConsumoPapel;
  clienteSimulado: ConsumoPapel;
  auditor: ConsumoPapel;
  ferramentas: { chamadas: number };
  falhas: {
    quantidade: number;
    tokensEntrada: number;
    tokensSaida: number;
    custoEstimado: number;
  };
}

export interface ConfiguracaoHomologacao {
  modalidade: 'rapido' | 'intermediario' | 'completo' | 'personalizado';
  categorias: CategoriaCenario[];
  cenarios: string[];
  modeloMariaClara: string;
  modeloCliente: string;
  modeloAuditor: string;
  conjuntoVersaoId: string | null;
  promptVersaoId: string | null;
  conjuntoCodigo?: string | null;
  conjuntoVersao?: number | null;
  conjuntoPublicado?: boolean | null;
  promptNome?: string | null;
  promptVersaoNumero?: number | null;
  promptAtivo?: boolean | null;
  limiteTurnos: number;
  repeticoes: number;
  orcamentoMaximo: number;
  maxChamadas: number;
  versaoSistema: string;
  versaoPrompt: string;
  versaoRubrica: string;
  versaoComercial?: string | null;
  modoDiagnostico?: boolean;
  condicoesComerciais: Record<string, unknown>;
}

export interface ResumoExecucao {
  total: number;
  executados: number;
  aprovados: number;
  reprovados: number;
  inconclusivos: number;
  naoExecutados: number;
  erros: number;
  percentualAprovacao: number;
  notaMedia: number | null;
  custoEstimado: number;
  tokensEntrada: number;
  tokensSaida: number;
  falhasCriticas: number;
  falhasCriticasDeterministicas: number;
  falhasCriticasAuditor: number;
  consumoPorPapel?: ConsumoPorPapel;
  classificacaoFalhas?: Record<string, number>;
  avisoEstimativa?: string;
  interrompidaPorErroSistemico?: boolean;
  motivoInterrupcao?: string | null;
  criterios?: {
    percentualMinimo: number;
    atingiuPercentual: boolean;
    cenariosCriticos: number;
    criticosAprovados: number;
    todosCriticosAprovados: boolean;
    semErrosDeInfraestrutura: boolean;
    semFalhasCriticasDeterministicas: boolean;
    bateriaCompleta: boolean;
    aprovado: boolean;
  };
}
