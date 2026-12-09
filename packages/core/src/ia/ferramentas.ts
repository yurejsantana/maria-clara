/** Ferramentas expostas ao modelo. Nenhuma aceita SQL, URL arbitrária ou comando. */
export const FERRAMENTAS_IA = [
  {
    type: 'function',
    name: 'extrair_informacoes',
    description: 'Registra fatos comerciais confirmados pelo cliente. Não classifica nem decide o funil.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        nome: { type: ['string', 'null'] }, estabelecimento: { type: ['string', 'null'] },
        cidade: { type: ['string', 'null'] }, uf: { type: ['string', 'null'] },
        negocioEmOperacao: { type: ['boolean', 'null'] },
        faturamentoInformado: { type: ['number', 'string', 'null'] },
        faturamentoProjetado: { type: ['number', 'string', 'null'] },
        faturamentoMin: { type: ['number', 'string', 'null'] },
        faturamentoMax: { type: ['number', 'string', 'null'] },
        tipoCliente: { type: ['string', 'null'] }, intencao: { type: ['string', 'null'] },
        marcaInteresse: { type: ['string', 'null'], enum: ['ton', 'stone', null] },
        preferenciaAtendimento: { type: ['string', 'null'], enum: ['whatsapp', 'visita', 'indefinida', null] },
        disponibilidade: { type: ['string', 'null'] }, observacoes: { type: ['string', 'null'] },
      },
    },
  },
  {
    type: 'function',
    name: 'consultar_regras_comerciais',
    description: 'Calcula classificação, intenção, território e estágio com as regras determinísticas do backend.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { fatos: { type: 'object', description: 'Somente fatos comerciais já confirmados' } },
    },
  },
  {
    type: 'function',
    name: 'consultar_produtos',
    description: 'Lista produtos ativos, características e benefícios para informação geral. Não retorna preços, taxas, cupons nem links.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { marca: { type: 'string', enum: ['ton', 'stone'] }, termo: { type: 'string' } },
    },
  },
  {
    type: 'function',
    name: 'consultar_ofertas_e_taxas',
    description: 'Consulta somente ofertas publicadas e vigentes e taxas publicadas, ativas e vigentes, filtradas pelo contexto comercial informado.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        produtoId: { type: 'string' }, plano: { type: 'string' }, bandeira: { type: 'string' },
        modalidade: { type: 'string', enum: ['debito', 'credito_a_vista', 'credito_parcelado'] },
        parcelas: { type: 'integer', minimum: 1, maximum: 24 }, prazo: { type: 'string' },
        faixaId: { type: 'string' },
      },
    },
  },
  {
    type: 'function',
    name: 'calcular_comercial',
    description: 'Calcula taxa e valor líquido usando uma taxa autorizada pelo backend. Percentual arbitrário só é aceito como cenário hipotético explícito.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        valor: { type: 'number' }, taxaId: { type: 'string' }, parcelas: { type: 'integer' },
        hipotetico: { type: 'boolean' }, percentualHipotetico: { type: 'number' },
      },
      required: ['valor'],
    },
  },
  {
    type: 'function',
    name: 'consultar_base_conhecimento',
    description: 'Busca orientações aprovadas na base de conhecimento interna.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { termo: { type: 'string' }, marca: { type: 'string', enum: ['ton', 'stone'] } },
      required: ['termo'],
    },
  },
  {
    type: 'function',
    name: 'consultar_canais_oficiais',
    description: 'Retorna somente canais oficiais ativos e validados.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { marca: { type: 'string', enum: ['ton', 'stone'] }, tipo: { type: 'string' } },
    },
  },
  {
    type: 'function',
    name: 'solicitar_intervencao_humana',
    description: 'Sinaliza necessidade de atendimento humano; não executa efeito externo.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { motivo: { type: 'string' }, resumo: { type: 'string' } },
      required: ['motivo'],
    },
  },
  {
    type: 'function',
    name: 'propor_acao',
    description: 'Propõe uma ação comercial para validação do backend. Nunca executa a ação.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        tipo: { type: 'string', enum: ['pedir_informacao', 'apresentar_oferta', 'enviar_link', 'encaminhar_humano', 'registrar_retorno'] },
        detalhe: { type: 'string' },
      },
      required: ['tipo', 'detalhe'],
    },
  },
] as const;

export const NOMES_FERRAMENTAS = FERRAMENTAS_IA.map((ferramenta) => ferramenta.name);

export interface ContextoFerramentas {
  perfil: 'indefinido' | 'ton' | 'stone' | null;
  intencaoComercial: boolean;
  podeApresentarOferta: boolean;
}

/**
 * O catálogo é informativo e pode ser consultado antes da classificação. Já as
 * ferramentas de oferta, taxa e cálculo só aparecem quando o backend liberou a
 * apresentação comercial. A extração já acontece antes da resposta; não há uma
 * segunda ferramenta de extração concorrendo com ela.
 */
export function selecionarFerramentas(
  contexto: ContextoFerramentas,
): Array<(typeof FERRAMENTAS_IA)[number]> {
  const nomes = new Set<string>([
    'consultar_regras_comerciais',
    'consultar_base_conhecimento',
    'consultar_produtos',
    'propor_acao',
    'solicitar_intervencao_humana',
  ]);
  if (contexto.perfil === 'ton' || contexto.perfil === 'stone') {
    nomes.add('consultar_canais_oficiais');
  }
  if (contexto.podeApresentarOferta && (contexto.perfil === 'ton' || contexto.perfil === 'stone')) {
    nomes.add('consultar_ofertas_e_taxas');
    nomes.add('calcular_comercial');
  }
  return FERRAMENTAS_IA.filter((ferramenta) => nomes.has(ferramenta.name));
}

/** Schema estrito para a extração de fatos pela Responses API. */
export const ESQUEMA_EXTRACAO_FATOS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    nome: { type: ['string', 'null'] },
    estabelecimento: { type: ['string', 'null'] },
    cidade: { type: ['string', 'null'] },
    uf: { type: ['string', 'null'] },
    negocioEmOperacao: { type: ['boolean', 'null'] },
    faturamentoInformado: { type: ['number', 'string', 'null'] },
    faturamentoProjetado: { type: ['number', 'string', 'null'] },
    faturamentoMin: { type: ['number', 'string', 'null'] },
    faturamentoMax: { type: ['number', 'string', 'null'] },
    tipoCliente: { type: ['string', 'null'] },
    intencao: { type: ['string', 'null'] },
    marcaInteresse: { type: ['string', 'null'], enum: ['ton', 'stone', null] },
    preferenciaAtendimento: { type: ['string', 'null'], enum: ['whatsapp', 'visita', 'indefinida', null] },
    disponibilidade: { type: ['string', 'null'] },
    observacoes: { type: ['string', 'null'] },
  },
  required: [
    'nome', 'estabelecimento', 'cidade', 'uf', 'negocioEmOperacao', 'faturamentoInformado',
    'faturamentoProjetado', 'faturamentoMin', 'faturamentoMax', 'tipoCliente', 'intencao',
    'marcaInteresse', 'preferenciaAtendimento', 'disponibilidade', 'observacoes',
  ],
} as const;
