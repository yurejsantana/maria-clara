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
  resultadoSugerido: 'aprovado' | 'reprovado' | 'inconclusivo';
  justificativa: string;
  falhasCriticas: string[];
  falhasComerciais: string[];
  recomendacoes: string[];
  origemProvavel: string[];
  evidenciaPorTurno: Array<{ turno: number; evidencia: string }>;
  revisaoHumanaPendente: boolean;
  tokensEntrada: number;
  tokensSaida: number;
  custoEstimado: number;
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
  criterios?: {
    percentualMinimo: number;
    atingiuPercentual: boolean;
    cenariosCriticos: number;
    criticosAprovados: number;
    todosCriticosAprovados: boolean;
    semErrosDeInfraestrutura: boolean;
    bateriaCompleta: boolean;
    aprovado: boolean;
  };
}
