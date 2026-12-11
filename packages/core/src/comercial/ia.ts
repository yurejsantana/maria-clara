import type { ResultadoClassificacao } from './classificacao';
import type { DecisaoIntencao } from './intencao';
import type { ValidacaoTerritorio } from './territorio';
import type { EstagioFunil, Funil } from './funil';

/**
 * Fatos que a IA pode extrair da conversa. A IA nunca devolve perfil,
 * oportunidade, canal ou transição como decisão: esses campos são calculados
 * pelo domínio determinístico.
 */
export interface FatosExtraidosIA {
  nome?: string | null;
  estabelecimento?: string | null;
  segmento?: string | null;
  cidade?: string | null;
  uf?: string | null;
  negocioEmOperacao?: boolean | null;
  volumeCartaoMensal?: number | string | null;
  volumeCartaoProjetado?: number | string | null;
  faturamentoTotal?: number | string | null;
  faturamentoInformado?: number | string | null;
  faturamentoProjetado?: number | string | null;
  faturamentoMin?: number | string | null;
  faturamentoMax?: number | string | null;
  tipoCliente?: string | null;
  intencao?: string | null;
  marcaInteresse?: 'ton' | 'stone' | null;
  marcaAtual?: 'ton' | 'stone' | 'concorrente' | null;
  marcaDesejada?: 'ton' | 'stone' | null;
  marcaMencionada?: 'ton' | 'stone' | null;
  mesmoCpfTon?: boolean | null;
  modelo?: string | null;
  objecao?: string | null;
  objecoes?: string[] | null;
  tentativasObjecao?: number | null;
  produtosApresentados?: string[] | null;
  orcamento?: number | null;
  ultimaProposta?: string | null;
  intencaoCompra?: boolean | null;
  linkSolicitado?: boolean | null;
  estadoPedido?: string | null;
  acoesRealizadas?: string[] | null;
  origem?: string | null;
  preferenciaAtendimento?: 'whatsapp' | 'visita' | 'indefinida' | null;
  disponibilidade?: string | null;
  retornoCombinadoEm?: string | null;
  observacoes?: string | null;
}

export interface ContextoDecisaoIA {
  leadId?: string;
  fatos: FatosExtraidosIA;
  classificacao: ResultadoClassificacao;
  territorio: ValidacaoTerritorio | null;
  intencao: DecisaoIntencao;
  funil: Funil | null;
  estagioAtual: EstagioFunil | null;
  proximaAcaoPermitida: string | null;
  canalEncaminhamento?: import('./intencao').CanalOficial | null;
  camposFaltantes: string[];
  restricoes: string[];
}

const CAMPOS_PERMITIDOS = new Set([
  'nome', 'estabelecimento', 'segmento', 'cidade', 'uf', 'negocioEmOperacao', 'volumeCartaoMensal',
  'volumeCartaoProjetado', 'faturamentoTotal', 'faturamentoInformado',
  'faturamentoProjetado', 'faturamentoMin', 'faturamentoMax', 'tipoCliente', 'intencao',
  'marcaInteresse', 'marcaAtual', 'marcaDesejada', 'marcaMencionada', 'mesmoCpfTon', 'modelo', 'objecao',
  'objecoes', 'tentativasObjecao', 'produtosApresentados', 'orcamento', 'ultimaProposta',
  'intencaoCompra', 'linkSolicitado',
  'estadoPedido', 'acoesRealizadas', 'origem', 'preferenciaAtendimento', 'disponibilidade',
  'retornoCombinadoEm', 'observacoes',
]);

/**
 * Remove tentativas da IA de alterar decisões. A resposta continua utilizável
 * para os fatos válidos, mas perfil, estágio, oportunidade e canal são ignorados.
 */
export function sanitizarFatosIA(entrada: Record<string, unknown>): {
  fatos: FatosExtraidosIA;
  camposIgnorados: string[];
} {
  const fatos: Record<string, unknown> = {};
  const camposIgnorados: string[] = [];

  const textos = new Set(['nome', 'estabelecimento', 'segmento', 'cidade', 'uf', 'modelo', 'objecao', 'ultimaProposta', 'estadoPedido', 'origem', 'disponibilidade', 'retornoCombinadoEm', 'observacoes']);
  const numeros = new Set(['volumeCartaoMensal', 'volumeCartaoProjetado', 'faturamentoTotal', 'faturamentoInformado', 'faturamentoProjetado', 'faturamentoMin', 'faturamentoMax', 'tentativasObjecao', 'orcamento']);
  const enums: Record<string, readonly string[]> = {
    tipoCliente: ['indefinido', 'novo', 'cliente_stone', 'cliente_ton', 'cliente_ambos'],
    intencao: ['indefinida', 'nova_contratacao', 'contratacao_adicional', 'suporte', 'cancelamento', 'relacionamento', 'duvida', 'recrutamento', 'outro'],
    marcaInteresse: ['ton', 'stone'],
    marcaAtual: ['ton', 'stone', 'concorrente'],
    marcaDesejada: ['ton', 'stone'],
    marcaMencionada: ['ton', 'stone'],
    preferenciaAtendimento: ['whatsapp', 'visita', 'indefinida'],
  };

  for (const [chave, valor] of Object.entries(entrada)) {
    if (!CAMPOS_PERMITIDOS.has(chave)) {
      camposIgnorados.push(chave);
      continue;
    }
    if (valor === null || valor === undefined) {
      fatos[chave] = null;
      continue;
    }
    if (textos.has(chave)) {
      if (typeof valor === 'string' && valor.trim().length <= 2_000) fatos[chave] = valor.trim();
      else camposIgnorados.push(chave);
      continue;
    }
    if (chave === 'negocioEmOperacao' || chave === 'mesmoCpfTon' || chave === 'intencaoCompra' || chave === 'linkSolicitado') {
      if (typeof valor === 'boolean') fatos[chave] = valor;
      else camposIgnorados.push(chave);
      continue;
    }
    if (chave === 'acoesRealizadas' || chave === 'objecoes' || chave === 'produtosApresentados') {
      if (Array.isArray(valor) && valor.every((item) => typeof item === 'string')) {
        fatos[chave] = valor.slice(0, 20).map((item) => item.slice(0, 120));
      } else camposIgnorados.push(chave);
      continue;
    }
    if (numeros.has(chave)) {
      const texto = String(valor).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
      const convertido = typeof valor === 'number' ? valor : Number(texto);
      if (Number.isFinite(convertido) && convertido >= 0) fatos[chave] = convertido;
      else camposIgnorados.push(chave);
      continue;
    }
    if (enums[chave]) {
      if (typeof valor === 'string' && enums[chave].includes(valor)) fatos[chave] = valor;
      else camposIgnorados.push(chave);
      continue;
    }
    camposIgnorados.push(chave);
  }

  return { fatos: fatos as FatosExtraidosIA, camposIgnorados };
}

export function montarContextoIA(
  entrada: Omit<ContextoDecisaoIA, 'camposFaltantes' | 'restricoes'> & {
    camposFaltantes?: string[];
    restricoes?: string[];
  },
): ContextoDecisaoIA {
  const restricoes = [
    'não_classificar_por_conta_propria',
    'não_inventar_contatos_ou_taxas',
    'não_apresentar_oferta_sem_classificação_definida',
    'não_criar_oportunidade_stone_fora_do_território',
    'não_gerar_followup_de_vendas_para_intenção_não_comercial',
    ...(entrada.restricoes ?? []),
  ];

  return {
    ...entrada,
    camposFaltantes: entrada.camposFaltantes ?? [
      ...entrada.classificacao.camposFaltantes,
      ...(entrada.territorio?.camposFaltantes ?? []),
      ...entrada.intencao.camposFaltantes,
    ].filter((item, indice, lista) => lista.indexOf(item) === indice),
    restricoes: restricoes.filter((item, indice, lista) => lista.indexOf(item) === indice),
  };
}
