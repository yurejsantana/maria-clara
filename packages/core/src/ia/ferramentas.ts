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
        segmento: { type: ['string', 'null'] },
        cidade: { type: ['string', 'null'] }, uf: { type: ['string', 'null'] },
        negocioEmOperacao: { type: ['boolean', 'null'] },
        volumeCartaoMensal: { type: ['number', 'string', 'null'] },
        volumeCartaoProjetado: { type: ['number', 'string', 'null'] },
        faturamentoTotal: { type: ['number', 'string', 'null'] },
        faturamentoInformado: { type: ['number', 'string', 'null'] },
        faturamentoProjetado: { type: ['number', 'string', 'null'] },
        faturamentoMin: { type: ['number', 'string', 'null'] },
        faturamentoMax: { type: ['number', 'string', 'null'] },
        tipoCliente: { type: ['string', 'null'] }, intencao: { type: ['string', 'null'] },
        marcaInteresse: { type: ['string', 'null'], enum: ['ton', 'stone', null] },
        marcaAtual: { type: ['string', 'null'], enum: ['ton', 'stone', 'concorrente', null] },
        marcaDesejada: { type: ['string', 'null'], enum: ['ton', 'stone', null] },
        mesmoCpfTon: { type: ['boolean', 'null'] },
        modelo: { type: ['string', 'null'] }, objecao: { type: ['string', 'null'] },
        estadoPedido: { type: ['string', 'null'] },
        acoesRealizadas: { type: ['array', 'null'], items: { type: 'string' } },
        origem: { type: ['string', 'null'] },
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
    description: 'Lista produtos ativos com características, benefícios, diferenciais, fotos/mídias cadastradas e garantia (somente quando autorizada). Não retorna preços, taxas, cupons nem links.',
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
    description: 'Retorna somente canais oficiais ativos e validados, com finalidade e contexto de uso. Aceita marca (ton/stone), tipo (suporte, comercial, atendimento, relacionamento, whatsapp) e contexto. Se retornar vazio, nunca invente telefone ou 0800.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        marca: { type: 'string', enum: ['ton', 'stone'] },
        tipo: { type: 'string' },
        contexto: { type: 'string', enum: ['contratacao', 'atendimento', 'suporte', 'fora_territorio'] },
      },
    },
  },
  {
    type: 'function',
    name: 'consultar_preco_publico',
    description: 'Consulta a condição pública canônica do modelo Ton recomendado ou informado. Passe o código ou nome do modelo (ex.: t3_smart, T3 Smart, T3, T2, T1) em codigo/modelo/produto; nunca passe apenas o nome da marca ("ton"). Sem modelo, usa a recomendação padrão do backend.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        codigo: { type: 'string', description: 'Código do modelo (ex.: t3_smart, t3, t2, t1)' },
        modelo: { type: 'string', description: 'Nome do modelo (ex.: T3 Smart, T3, T2, T1)' },
        produto: { type: 'string', description: 'ID, código ou nome do produto (não use apenas a marca)' },
      },
    },
  },
  {
    type: 'function',
    name: 'verificar_estoque',
    description: 'Verifica estoque local de T3 Smart na pronta entrega. Retorna indisponível quando não há estoque confirmado.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { produto: { type: 'string' }, quantidade: { type: 'integer', minimum: 1, maximum: 10 } },
      required: ['produto'],
    },
  },
  {
    type: 'function',
    name: 'obter_link_ton',
    description: 'Retorna o link oficial autorizado para o fluxo Ton, somente após validação das pré-condições. Nunca aceita URL do cliente.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        produto: { type: 'string' },
        meio: { type: 'string', enum: ['pix', 'cartao'] },
        fluxo: { type: 'string', enum: ['ton_convencional', 'ton_pronta_entrega'] },
      },
      required: ['produto', 'meio', 'fluxo'],
    },
  },
  {
    type: 'function',
    name: 'criar_pedido_direto',
    description: 'Cria um pedido direto simulado para pronta entrega. Exige confirmação de mesmo CPF, cidade, estoque e dados; não processa pagamento real.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        produto: { type: 'string' }, nomeCompleto: { type: 'string' }, cpfReferencia: { type: 'string' },
        cep: { type: 'string' }, endereco: { type: 'string' }, referencia: { type: 'string' },
        parcelas: { type: 'integer', minimum: 1, maximum: 12 }, meio: { type: 'string', enum: ['pix', 'cartao'] },
        confirmado: { type: 'boolean', description: 'O cliente confirmou explicitamente os dados para criar o pedido?' },
      },
      required: ['produto', 'nomeCompleto', 'cpfReferencia', 'cep', 'endereco', 'parcelas', 'meio', 'confirmado'],
    },
  },
  {
    type: 'function',
    name: 'confirmar_dados_pedido',
    description: 'Confirma o resumo do pedido com CPF mascarado. Só libera instrução de pagamento depois da confirmação.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { pedidoId: { type: 'string' }, confirmado: { type: 'boolean' } },
      required: ['pedidoId', 'confirmado'],
    },
  },
  {
    type: 'function',
    name: 'obter_instrucao_pagamento',
    description: 'Retorna a instrução de pagamento simulada e o beneficiário empresarial, somente para pedido confirmado.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { pedidoId: { type: 'string' }, meio: { type: 'string', enum: ['pix', 'cartao'] } },
      required: ['pedidoId', 'meio'],
    },
  },
  {
    type: 'function',
    name: 'registrar_comprovante',
    description: 'Registra comprovante como pendente de validação. Nunca confirma pagamento nem libera logística.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { pedidoId: { type: 'string' }, referencia: { type: 'string' } },
      required: ['pedidoId', 'referencia'],
    },
  },
  {
    type: 'function',
    name: 'encaminhar_logistica',
    description: 'Cria solicitação logística idempotente somente para pedido com pagamento confirmado e reserva válida.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { pedidoId: { type: 'string' } },
      required: ['pedidoId'],
    },
  },
  {
    type: 'function',
    name: 'criar_oportunidade_stone',
    description: 'Cria oportunidade Stone com o contexto já coletado, somente dentro do território e com pré-venda autorizada.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        preferencia: { type: 'string', enum: ['whatsapp', 'visita', 'indefinida'] },
        disponibilidade: { type: 'string' }, observacoes: { type: 'string' },
      },
      required: ['preferencia'],
    },
  },
  {
    type: 'function',
    name: 'consultar_visita',
    description: 'Consulta disponibilidade de visita. Sem integração de agenda, retorna pendente e não confirma horário.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { preferencia: { type: 'string' }, disponibilidade: { type: 'string' } },
    },
  },
  {
    type: 'function',
    name: 'obter_link_aplicativo',
    description: 'Retorna o link oficial da loja de aplicativos para Android ou iPhone, somente se cadastrado e validado.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { plataforma: { type: 'string', enum: ['android', 'iphone'] } },
      required: ['plataforma'],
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
  fluxo?: string | null;
  precoPublico?: boolean;
  link?: boolean;
  execucao?: boolean;
  encaminhamento?: boolean;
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
    'consultar_canais_oficiais',
  ]);
  if (contexto.precoPublico) nomes.add('consultar_preco_publico');
  if (contexto.podeApresentarOferta && (contexto.perfil === 'ton' || contexto.perfil === 'stone')) {
    nomes.add('consultar_ofertas_e_taxas');
    nomes.add('calcular_comercial');
  }
  if (contexto.precoPublico) {
    nomes.add('consultar_preco_publico');
  }
  if (contexto.link) {
    nomes.add('obter_link_ton');
  }
  if (contexto.fluxo === 'ton_convencional' || contexto.fluxo === 'ton_pronta_entrega') {
    nomes.add('obter_link_aplicativo');
  }
  if (contexto.fluxo === 'ton_pronta_entrega') {
    nomes.add('verificar_estoque');
  }
  if (contexto.execucao && contexto.fluxo === 'ton_pronta_entrega') {
    nomes.add('criar_pedido_direto');
    nomes.add('confirmar_dados_pedido');
    nomes.add('obter_instrucao_pagamento');
    nomes.add('registrar_comprovante');
    nomes.add('encaminhar_logistica');
  }
  if (contexto.encaminhamento && (contexto.fluxo === 'stone_pre_venda' || contexto.fluxo === 'stone_fora_territorio')) {
    nomes.add('criar_oportunidade_stone');
    nomes.add('consultar_visita');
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
    segmento: { type: ['string', 'null'] },
    cidade: { type: ['string', 'null'] },
    uf: { type: ['string', 'null'] },
    negocioEmOperacao: { type: ['boolean', 'null'] },
    volumeCartaoMensal: { type: ['number', 'string', 'null'] },
    volumeCartaoProjetado: { type: ['number', 'string', 'null'] },
    faturamentoTotal: { type: ['number', 'string', 'null'] },
    faturamentoInformado: { type: ['number', 'string', 'null'] },
    faturamentoProjetado: { type: ['number', 'string', 'null'] },
    faturamentoMin: { type: ['number', 'string', 'null'] },
    faturamentoMax: { type: ['number', 'string', 'null'] },
    tipoCliente: { type: ['string', 'null'] },
    intencao: { type: ['string', 'null'] },
    marcaInteresse: { type: ['string', 'null'], enum: ['ton', 'stone', null] },
    marcaAtual: { type: ['string', 'null'], enum: ['ton', 'stone', 'concorrente', null] },
    marcaDesejada: { type: ['string', 'null'], enum: ['ton', 'stone', null] },
    mesmoCpfTon: { type: ['boolean', 'null'] },
    modelo: { type: ['string', 'null'] },
    objecao: { type: ['string', 'null'] },
    estadoPedido: { type: ['string', 'null'] },
    acoesRealizadas: { type: ['array', 'null'], items: { type: 'string' } },
    origem: { type: ['string', 'null'] },
    preferenciaAtendimento: { type: ['string', 'null'], enum: ['whatsapp', 'visita', 'indefinida', null] },
    disponibilidade: { type: ['string', 'null'] },
    observacoes: { type: ['string', 'null'] },
  },
  required: [
    'nome', 'estabelecimento', 'segmento', 'cidade', 'uf', 'negocioEmOperacao',
    'volumeCartaoMensal', 'volumeCartaoProjetado', 'faturamentoTotal', 'faturamentoInformado',
    'faturamentoProjetado', 'faturamentoMin', 'faturamentoMax', 'tipoCliente', 'intencao',
    'marcaInteresse', 'marcaAtual', 'marcaDesejada', 'mesmoCpfTon', 'modelo', 'objecao',
    'estadoPedido', 'acoesRealizadas', 'origem', 'preferenciaAtendimento', 'disponibilidade', 'observacoes',
  ],
} as const;
