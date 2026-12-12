import type { ContextoDecisaoIA, FatosExtraidosIA } from '../comercial/ia';
import type { ContextoComercialV3, PermissoesComerciaisV3 } from '../comercial/v3';

export type ModoIA = 'simulado' | 'openai';
export type PapelMensagemIA = 'cliente' | 'maria_clara' | 'sistema';

export interface MensagemIA {
  papel: PapelMensagemIA;
  conteudo: string;
  criadoEm?: string;
}

export interface BlocoPrompt {
  nome: string;
  escopo: string;
  conteudo: string;
}

export interface ExemploTreinamentoPrompt {
  id?: string;
  categoria: string;
  mensagemCliente: string;
  respostaDesejada: string;
  explicacao?: string | null;
}

export interface DadosClientePrompt {
  fatos: FatosExtraidosIA;
  contexto?: Partial<ContextoDecisaoIA> | null;
  memoria?: MemoriaComercial | null;
  resumo?: string | null;
  ferramentas?: unknown;
  objecao?: boolean;
  objecaoV3?: string | null;
  niveisPermissao?: NiveisPermissaoComercial;
  conjunto?: 'v2' | 'v3';
  contextoV3?: ContextoComercialV3 | null;
  permissoesV3?: PermissoesComerciaisV3 | null;
  exemplosTreinamento?: ExemploTreinamentoPrompt[] | null;
}

export interface NiveisPermissaoComercial {
  informacaoGeral: boolean;
  recomendacao: boolean;
  oferta: boolean;
  execucao: boolean;
}

export interface MemoriaComercial extends FatosExtraidosIA {
  correcoes?: Array<{ campo: string; anterior: unknown; novo: unknown; em: string }>;
  atualizadaEm?: string;
}

export interface FerramentaChamada {
  nome: string;
  chamadaId?: string;
  argumentos: Record<string, unknown>;
  resultado?: unknown;
  erro?: string | null;
  duracaoMs?: number;
}

export interface ContextoAutorizacaoComercial {
  marca?: 'ton' | 'stone' | null;
  produto?: string | null;
  plano?: string | null;
  bandeira?: string | null;
  modalidade?: string | null;
  parcelas?: number | null;
  prazo?: string | null;
  faixa?: string | null;
}

export interface AutorizacaoComercial {
  id: string;
  tipo: 'taxa' | 'oferta' | 'cupom' | 'calculo';
  token: string;
  hipotetica?: boolean;
  contexto?: ContextoAutorizacaoComercial;
}

export interface LinkAutorizado {
  url: string;
  tipo: 'contratacao' | 'canal';
  marca?: 'ton' | 'stone' | null;
}

export interface ContatoAutorizado {
  valor: string;
  marca?: 'ton' | 'stone' | null;
  tipo?: string | null;
}

export interface ChamadaProvedor {
  sistema: string;
  mensagens: MensagemIA[];
  ferramentas: unknown[];
  modelo: string;
  temperatura: number;
  maxTokens: number;
  correcao?: string | null;
  inverterPapeis?: boolean;
  jsonSchema?: {
    nome: string;
    schema: Record<string, unknown>;
  } | null;
  continuacao?: {
    saidaAnterior: unknown;
    resultados: Array<{ chamadaId: string; nome: string; resultado: unknown }>;
  } | null;
}

export interface ChamadaExtracao {
  mensagem: string;
  memoria: MemoriaComercial | null;
  modelo: string;
  maxTokens: number;
  temperatura?: number;
}

export interface ResultadoExtracao {
  fatos: Record<string, unknown>;
  tokensEntrada: number;
  tokensEntradaCache?: number;
  tokensSaida: number;
  modelo: string;
  simulado: boolean;
  bruto?: unknown;
}

export interface RespostaProvedor {
  texto: string;
  ferramentas: FerramentaChamada[];
  tokensEntrada: number;
  tokensEntradaCache?: number;
  tokensSaida: number;
  modelo: string;
  simulado: boolean;
  bruto?: unknown;
}

export interface ProvedorIA {
  readonly nome: ModoIA;
  readonly disponivel: boolean;
  responder(chamada: ChamadaProvedor): Promise<RespostaProvedor>;
  extrairFatos?(chamada: ChamadaExtracao): Promise<ResultadoExtracao>;
}

export interface ResultadoValidacao {
  valido: boolean;
  partes: string[];
  problemas: string[];
  texto: string;
}

export interface OpcoesValidacao {
  maxMensagens?: number;
  maxCaracteres?: number;
  valoresAutorizados?: string[];
  linksAutorizados?: string[];
  contatosAutorizados?: string[];
  autorizacoes?: AutorizacaoComercial[];
  linksContratacao?: LinkAutorizado[];
  linksCanais?: LinkAutorizado[];
  contatos?: ContatoAutorizado[];
  podeEnviarLinkContratacao?: boolean;
  marcaAtendimento?: 'ton' | 'stone' | null;
  podeApresentarOferta?: boolean;
  podeRecomendar?: boolean;
  produtosPermitidos?: Array<{ nome: string; marca?: 'ton' | 'stone' | null }>;
  perguntaIdentidade?: boolean;
  garantiaAutorizada?: boolean;
  garantiasAutorizadas?: string[];
  acoesExecutadas?: string[];
}

export interface UsoIA {
  modelo: string;
  tokensEntrada: number;
  tokensEntradaCache?: number;
  tokensSaida: number;
  custoEstimado: number;
  chamadasFerramenta: number;
  /** Chamadas de modelo do turno (extração, Maria Clara, retentativas e continuações). */
  chamadasModelo?: number;
  simulado: boolean;
}

export class ErroProvedorIA extends Error {
  constructor(
    public readonly codigo: string,
    mensagem: string,
    public readonly statusHttp?: number,
    public readonly tokensEntrada = 0,
    public readonly tokensSaida = 0,
    public readonly modelo?: string,
  ) {
    super(mensagem);
    this.name = 'ErroProvedorIA';
  }
}
