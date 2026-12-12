import { normalizarTexto } from '../texto';

export type IntencaoComercial =
  | 'indefinida'
  | 'nova_contratacao'
  | 'contratacao_adicional'
  | 'suporte'
  | 'cancelamento'
  | 'relacionamento'
  | 'duvida'
  | 'recrutamento'
  | 'outro';

export type TipoClienteComercial =
  | 'indefinido'
  | 'novo'
  | 'cliente_stone'
  | 'cliente_ton'
  | 'cliente_ambos';

export type RotaComercial =
  | 'funil_comercial'
  | 'canal_oficial'
  | 'intervencao_humana'
  | 'esclarecer'
  | 'banco_curriculos';

export interface CanalOficial {
  id: string;
  marca: 'ton' | 'stone';
  tipo: string;
  rotulo: string;
  telefone: string | null;
  url: string | null;
  validadoEm: string | Date | null;
  ativo: boolean;
}

export interface DecisaoIntencao {
  tipoCliente: TipoClienteComercial;
  intencao: IntencaoComercial;
  comercial: boolean;
  rota: RotaComercial;
  marcaFluxo: 'ton' | 'stone' | null;
  canal: CanalOficial | null;
  podeCriarOportunidade: boolean;
  podeCriarFollowupVendas: boolean;
  exigeFaturamento: boolean;
  exigeTerritorio: boolean;
  exigeHumano: boolean;
  motivo: string;
  camposFaltantes: string[];
}

export interface EntradaIntencao {
  tipoCliente?: TipoClienteComercial | null;
  intencao?: IntencaoComercial | string | null;
  marcaInteresse?: 'ton' | 'stone' | null;
  canais?: CanalOficial[];
  linkBancoCurriculos?: string | null;
  faturamentoConhecido?: boolean;
}

const INTENCOES_VALIDAS: ReadonlySet<string> = new Set([
  'indefinida', 'nova_contratacao', 'contratacao_adicional', 'suporte', 'cancelamento',
  'relacionamento', 'duvida', 'recrutamento', 'outro',
]);

const NAO_COMERCIAIS: ReadonlySet<IntencaoComercial> = new Set([
  'suporte', 'cancelamento', 'relacionamento', 'duvida', 'recrutamento', 'outro', 'indefinida',
]);

export function normalizarIntencao(valor: string | null | undefined): IntencaoComercial {
  if (!valor) return 'indefinida';
  const normalizado = normalizarTexto(valor).replace(/\s+/g, '_');
  if (normalizado === 'contratar') return 'nova_contratacao';
  if (normalizado === 'contratacao_adicional' || normalizado === 'contratar_adicional') {
    return 'contratacao_adicional';
  }
  return INTENCOES_VALIDAS.has(normalizado) ? normalizado as IntencaoComercial : 'outro';
}

export function normalizarTipoCliente(valor: string | null | undefined): TipoClienteComercial {
  const normalizado = (valor ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (['novo', 'cliente_stone', 'cliente_ton', 'cliente_ambos'].includes(normalizado)) {
    return normalizado as TipoClienteComercial;
  }
  return 'indefinido';
}

export function canalValido(canal: CanalOficial): boolean {
  return Boolean(
    canal.ativo
    && canal.validadoEm
    && (canal.telefone?.trim() || canal.url?.trim()),
  );
}

function canalDaMarca(canais: CanalOficial[], marca: 'ton' | 'stone'): CanalOficial | null {
  return canais.find((canal) => canal.marca === marca && canalValido(canal)) ?? null;
}

/**
 * Decide o caminho antes de qualquer oferta. Cliente existente não é descartado
 * nem convertido automaticamente em lead novo: a intenção é que define a rota.
 */
export function decidirIntencao(entrada: EntradaIntencao): DecisaoIntencao {
  const tipoCliente = normalizarTipoCliente(entrada.tipoCliente);
  const intencao = normalizarIntencao(entrada.intencao);
  const canais = entrada.canais ?? [];
  const comercial = intencao === 'nova_contratacao' || intencao === 'contratacao_adicional';
  const base = {
    tipoCliente,
    intencao,
    comercial,
    marcaFluxo: null as 'ton' | 'stone' | null,
    canal: null as CanalOficial | null,
    podeCriarOportunidade: false,
    podeCriarFollowupVendas: false,
    exigeFaturamento: false,
    exigeTerritorio: false,
    exigeHumano: false,
    camposFaltantes: [] as string[],
  };

  if (intencao === 'recrutamento') {
    return {
      ...base,
      rota: 'banco_curriculos',
      exigeHumano: !entrada.linkBancoCurriculos,
      motivo: entrada.linkBancoCurriculos ? 'banco_curriculos_configurado' : 'banco_curriculos_pendente',
      camposFaltantes: entrada.linkBancoCurriculos ? [] : ['link_banco_curriculos'],
    };
  }

  if (intencao === 'indefinida') {
    return {
      ...base,
      rota: 'esclarecer',
      motivo: 'intencao_indefinida',
      camposFaltantes: ['intencao'],
    };
  }

  if (!comercial) {
    const marca = entrada.marcaInteresse ?? (
      tipoCliente === 'cliente_stone' ? 'stone'
        : tipoCliente === 'cliente_ton' ? 'ton'
          : tipoCliente === 'cliente_ambos' ? 'stone' : null
    );
    const canal = marca ? canalDaMarca(canais, marca) : null;
    return {
      ...base,
      rota: canal ? 'canal_oficial' : 'intervencao_humana',
      marcaFluxo: marca,
      canal,
      exigeHumano: !canal,
      motivo: canal ? 'encaminhar_canal_validado' : 'canal_nao_validado',
      camposFaltantes: canal ? [] : ['canal_oficial_validado'],
    };
  }

  // Nova contratação ou contratação adicional: ambos seguem o fluxo comercial.
  // A marca pode ser preferência; sem marca, a classificação por faturamento decide.
  const marcaFluxo = entrada.marcaInteresse ?? null;
  if (tipoCliente === 'indefinido') {
    return {
      ...base,
      rota: 'esclarecer',
      marcaFluxo,
      motivo: 'tipo_cliente_indefinido',
      camposFaltantes: ['tipo_cliente', ...(entrada.faturamentoConhecido ? [] : ['faturamento'])],
      exigeFaturamento: true,
    };
  }

  return {
    ...base,
    rota: 'funil_comercial',
    marcaFluxo,
    podeCriarOportunidade: marcaFluxo === 'stone',
    podeCriarFollowupVendas: true,
    exigeFaturamento: true,
    exigeTerritorio: marcaFluxo === 'stone',
    motivo: intencao === 'contratacao_adicional'
      ? 'contratacao_adicional_segue_funil'
      : 'nova_contratacao_segue_funil',
    camposFaltantes: [
      ...(marcaFluxo === 'stone' ? ['cidade'] : []),
      ...(entrada.faturamentoConhecido ? [] : ['faturamento']),
    ],
  };
}

export function naoGeraOportunidadeNemFollowup(decisao: DecisaoIntencao): boolean {
  return !decisao.comercial || decisao.rota !== 'funil_comercial';
}

export interface InferenciaComercial {
  intencao?: IntencaoComercial;
  tipoCliente?: TipoClienteComercial;
  marcaInteresse?: 'ton' | 'stone';
  negocioEmOperacao?: boolean;
}

const PADRAO_MAQUININHA = /\b(maquininha|maquinha|maquina de cartao|maquina|aparelho|maquininha de cartao|maquininha nova)\b/;
const PADRAO_COMPRA = /\b(quero|queria|preciso|penso em|pensando em|pretendo|vou querer)\b.{0,50}\b(comprar|contratar|adquirir|ter|pegar|uma|a)\b/;
const PADRAO_PRECO = /\b(preco|valor|taxa|condicoes|quanto fica|simular|simulacao|indique|indicar|recomende|recomendar|explica|explicar|melhor opcao)\b/;
const PADRAO_INTERESSE_DUVIDA = /\b(interesse|duvida|duvidas|pergunta|curiosidade|vontade|conhecer|saber|informacao|informacoes|plano|planos|taxa|taxas|preco|valor|condicao|condicoes)\b/;
const PADRAO_NEGACAO_POSSE = /\b(nao|nunca|ainda nao|nem|sem|jamais)\s+(?:sou|tenho|uso|estou|tive|utilizo)\b/;
const PADRAO_DUVIDA_PRE_VENDA = /\b(como funciona|tem garantia|qual (?:e )?a garantia|prazo de garantia|e se der problema|se der problema|caso de problema|se quebrar|caso quebre|como e o suporte|tem suporte|qual o suporte|como funciona o suporte|como e o atendimento|sem problema|sem problemas|nao tem problema|nao tenho problema|antes de comprar)\b/;
const PADRAO_PROBLEMA = /\b(nao funciona|nao esta funcionando|parou de funcionar|quebrou|deu defeito|esta com defeito|com defeito|nao recebeu|nao caiu|dinheiro nao caiu|venda nao caiu|reclamacao|abrir chamado|troca de aparelho|preciso de suporte|suporte tecnico|atendimento tecnico|estou com problema)\b/;
const PADRAO_CONCORRENTE = /\b(mercado pago|mercadopago|pagseguro|cielo|getnet|rede|sumup|outra maquininha|outra maquina|concorrente)\b/;
const PADRAO_TROCA = /\b(trocar|troca)\b/;
const PADRAO_OUTRA_MAQUINA = /\b(quero outra|outra maquina|mais uma|quero mais uma|outra maquininha)\b/;

function possuiMarca(texto: string, marca: 'ton' | 'stone'): boolean {
  const regex = new RegExp(
    `\\b(ja\\s+(?:sou|tenho|uso|utilizo)|sou\\s+cliente|minha\\s+maquininha\\s+e|meu\\s+aparelho\\s+e|minha\\s+maquina\\s+e|uso\\s+(?:a\\s+|o\\s+)?|utilizo\\s+(?:a\\s+|o\\s+)?|estou\\s+com\\s+(?:a\\s+|o\\s+)?|tenho\\s+(?:uma?\\s+)?(?:maquininha|maquina|conta|aparelho)?\\s*(?:da\\s+|do\\s+)?)([^.?!,;]{0,24})\\b(cliente\\s+)?${marca}\\b`,
    'gi',
  );
  for (const match of texto.matchAll(regex)) {
    const inicio = match.index ?? 0;
    const antes = texto.slice(Math.max(0, inicio - 18), inicio + 24);
    const meio = match[2] ?? '';
    if (PADRAO_NEGACAO_POSSE.test(antes) || /\b(nao|nunca|nem|sem)\s+$/.test(texto.slice(Math.max(0, inicio - 12), inicio))) {
      continue;
    }
    if (PADRAO_INTERESSE_DUVIDA.test(meio) || PADRAO_INTERESSE_DUVIDA.test(match[0])) {
      continue;
    }
    if (/\b(voce|voces|posso|da para|consigo|como)\b/.test(antes)) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * A extração estruturada é deliberadamente conservadora. Esta inferência cobre
 * expressões comerciais comuns que não declaram "contratar" literalmente, sem
 * substituir a decisão final: o backend ainda valida perfil, território e funil.
 */
export function inferirComercialDaMensagem(
  mensagem: string,
  historico: string[] = [],
  atual: {
    intencao?: IntencaoComercial | string | null;
    tipoCliente?: TipoClienteComercial | string | null;
    marcaInteresse?: 'ton' | 'stone' | null;
    negocioEmOperacao?: boolean | null;
  } = {},
): InferenciaComercial {
  const texto = normalizarTexto(mensagem);
  const anteriores = historico.map(normalizarTexto).slice(-6).join(' ');
  const contexto = `${anteriores} ${texto}`.trim();
  const resultado: InferenciaComercial = {};

  const clienteStone = possuiMarca(texto, 'stone') || atual.tipoCliente === 'cliente_stone' || atual.tipoCliente === 'cliente_ambos';
  const clienteTon = possuiMarca(texto, 'ton') || atual.tipoCliente === 'cliente_ton' || atual.tipoCliente === 'cliente_ambos';
  if (clienteStone || clienteTon) {
    resultado.tipoCliente = clienteStone && clienteTon ? 'cliente_ambos' : clienteStone ? 'cliente_stone' : 'cliente_ton';
  }

  if (/\b(nao comecei|ainda nao abri|ainda nao comecei|vou abrir|vou comecar|negocio novo|ainda nao opera)\b/.test(texto)) {
    resultado.negocioEmOperacao = false;
  } else if (/\b(ja funciona|funciona|ja tenho|estou aberto|aberto|opero|em operacao|no mercado)\b/.test(texto)) {
    resultado.negocioEmOperacao = true;
  }

  if (/\bton\b/.test(texto)) resultado.marcaInteresse = 'ton';
  else if (/\bstone\b/.test(texto)) resultado.marcaInteresse = 'stone';

  const maquininha = PADRAO_MAQUININHA.test(texto);
  const compra = PADRAO_COMPRA.test(texto);
  const trocaComercial = PADRAO_TROCA.test(texto)
    && (PADRAO_CONCORRENTE.test(contexto) || PADRAO_MAQUININHA.test(contexto));
  const outraMaquina = PADRAO_OUTRA_MAQUINA.test(texto) && (clienteStone || clienteTon || PADRAO_MAQUININHA.test(contexto));

  if (/\b(curriculo|vaga|trabalhar)\b/.test(texto)) {
    resultado.intencao = 'recrutamento';
    return resultado;
  }
  if (/\b(cancelar|cancelamento|encerrar conta)\b/.test(texto)) {
    resultado.intencao = 'cancelamento';
    return resultado;
  }
  const duvidaPreVenda = PADRAO_DUVIDA_PRE_VENDA.test(texto);
  const problemaReal = PADRAO_PROBLEMA.test(texto)
    || ((clienteStone || clienteTon) && /\b(suporte|problema|defeito|garantia)\b/.test(texto) && !duvidaPreVenda);
  if (problemaReal && !duvidaPreVenda && !compra && !trocaComercial && !outraMaquina) {
    resultado.intencao = /\b(reclamacao|relacionamento)\b/.test(texto) ? 'relacionamento' : 'suporte';
    return resultado;
  }
  const acompanhamentoComercial = (PADRAO_PRECO.test(texto) || duvidaPreVenda)
    && (PADRAO_MAQUININHA.test(contexto) || /\b(maquininha|maquina|ton|stone|contratar|comprar|garantia|taxa|t3|t2|t1)\b/.test(contexto));
  const primeira = /\b(a primeira|primeira opcao|a que voce indicou|essa mesma)\b/.test(texto)
    && /\b(maquininha|maquina|ton|stone|opcao)\b/.test(anteriores);

  if (maquininha || compra || trocaComercial || outraMaquina || acompanhamentoComercial || primeira
    || atual.intencao === 'nova_contratacao' || atual.intencao === 'contratacao_adicional') {
    resultado.intencao = clienteStone || clienteTon ? 'contratacao_adicional' : 'nova_contratacao';
    if (!resultado.tipoCliente && !clienteStone && !clienteTon) resultado.tipoCliente = 'novo';
  }

  return resultado;
}
