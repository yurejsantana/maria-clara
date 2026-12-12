import { normalizarTexto } from '../texto';
import type { ResultadoClassificacao } from './classificacao';
import type { DecisaoIntencao, TipoClienteComercial } from './intencao';
import type { ValidacaoTerritorio } from './territorio';

/**
 * Intenção comercial V3. A intenção detalhada não substitui o perfil calculado
 * pelo backend: ela escolhe o fluxo e o que pode ser dito no turno.
 */
export type IntencaoV3 =
  | 'indefinida'
  | 'aquisicao_inicial'
  | 'troca_concorrente'
  | 'compra_adicional_ton'
  | 'suporte'
  | 'onboarding'
  | 'desistencia';

export type FluxoComercialV3 =
  | 'indefinido'
  | 'ton_convencional'
  | 'ton_adicional_pendente'
  | 'ton_pronta_entrega'
  | 'stone_pre_venda'
  | 'stone_fora_territorio'
  | 'suporte';

export type OrigemFato = 'desconhecido' | 'declarado' | 'corrigido';

export interface FatosContextoV3 {
  nome?: string | null;
  segmento?: string | null;
  cidade?: string | null;
  uf?: string | null;
  negocioEmOperacao?: boolean | null;
  volumeCartaoMensal?: number | null;
  volumeCartaoProjetado?: number | null;
  faturamentoTotal?: number | null;
  marcaAtual?: 'ton' | 'stone' | 'concorrente' | null;
  marcaDesejada?: 'ton' | 'stone' | null;
  marcaMencionada?: 'ton' | 'stone' | null;
  marcaInteresse?: 'ton' | 'stone' | null;
  mesmoCpfTon?: boolean | null;
  preferenciaAtendimento?: 'whatsapp' | 'visita' | 'indefinida' | null;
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
  acoesRealizadas?: string[];
  origem?: string | null;
}

export interface ContextoComercialV3 {
  versao: 'v3';
  intencao: IntencaoV3;
  fluxo: FluxoComercialV3;
  marcaAtual: FatosContextoV3['marcaAtual'];
  marcaDesejada: FatosContextoV3['marcaDesejada'];
  mesmoCpfTon: boolean | null;
  fatos: FatosContextoV3;
  origemFatos: Record<string, OrigemFato>;
  objetivoPendente: string;
  perfil: ResultadoClassificacao['perfil'];
  territorio: ValidacaoTerritorio['resultado'] | 'desconhecido';
}

export interface PermissoesComerciaisV3 {
  informacaoGeral: boolean;
  recomendacao: boolean;
  podeRecomendar: boolean;
  precoPublico: boolean;
  oferta: boolean;
  link: boolean;
  execucao: boolean;
  encaminhamento: boolean;
  fluxo: FluxoComercialV3;
  motivos: Record<string, string>;
  excecaoQualificacao: {
    permitida: boolean;
    motivo: string | null;
  };
}

export interface EntradaContextoV3 {
  fatos: FatosContextoV3;
  classificacao: ResultadoClassificacao;
  intencao: DecisaoIntencao;
  territorio: ValidacaoTerritorio | null;
  tipoCliente?: TipoClienteComercial | null;
  estagio?: string | null;
  objecao?: string | null;
}

const CONCORRENTES = /\b(mercado pago|mercadopago|pagseguro|cielo|getnet|rede|sumup|outra maquininha|outra maquina|concorrente)\b/;
const COMPRA = /\b(quero|queria|preciso|pretendo|vou querer|penso em|pensando em|me interessa|gostaria)\b/;
const APARELHO = /\b(maquininha|maquinha|maquina|aparelho|maquina de cartao|maquininha nova|maquina nova)\b/;
const SUPORTE_INCIDENTE = /\b(nao funciona|nao esta funcionando|parou de funcionar|quebrou|deu defeito|esta com defeito|com defeito|nao recebeu|nao caiu|dinheiro nao caiu|venda nao caiu|reclamacao|abrir chamado|troca de aparelho|preciso de suporte|suporte tecnico|atendimento tecnico|estou com problema)\b/;
const DUVIDA_PRE_VENDA = /\b(como funciona|tem garantia|qual (?:e )?a garantia|prazo de garantia|e se der problema|se der problema|caso de problema|se quebrar|caso quebre|como e o suporte|tem suporte|qual o suporte|como funciona o suporte|como e o atendimento|sem problema|sem problemas|nao tem problema|nao tenho problema|antes de comprar|quais (?:sao )?as taxas|quanto custa)\b/;
const ONBOARDING = /\b(onboarding|como cadastro|como cadastrar|baixar o app|aplicativo|instalar|primeiro acesso|ativar a conta)\b/;
const DESISTENCIA = /\b(nao quero mais|pare de me mandar|me remova|descadastrar|opt.?out|nao me chame mais)\b/;
const INTERESSE_OU_DUVIDA_MARCA = /\b(interesse|duvida|duvidas|pergunta|curiosidade|vontade|conhecer|saber|informacao|informacoes|plano|planos|taxa|taxas|preco|valor|condicao|condicoes)\b/;
const NEGACAO_POSSE = /\b(nao|nunca|ainda nao|nem|sem|jamais)\s+(?:sou|tenho|uso|estou|tive|utilizo)\b/;

/**
 * Detecta posse atual real de uma marca. Nunca confunde negação ("não tenho stone"),
 * pergunta ("você tem ton?") ou interesse/dúvida ("tenho interesse na stone") com posse.
 */
export function detectarPosseAtualMarca(textoNormalizado: string, marca: 'ton' | 'stone'): boolean {
  const padrao = new RegExp(
    `\\b(ja\\s+(?:sou|tenho|uso|utilizo)|sou\\s+cliente|minha\\s+maquininha\\s+e|meu\\s+aparelho\\s+e|minha\\s+maquina\\s+e|uso\\s+(?:a\\s+|o\\s+)?|utilizo\\s+(?:a\\s+|o\\s+)?|estou\\s+com\\s+(?:a\\s+|o\\s+)?|tenho\\s+(?:uma?\\s+)?(?:maquininha|maquina|conta|aparelho)?\\s*(?:da\\s+|do\\s+)?)([^.?!,;]{0,24})\\b(cliente\\s+)?${marca}\\b`,
    'gi',
  );
  for (const match of textoNormalizado.matchAll(padrao)) {
    const inicio = match.index ?? 0;
    const antes = textoNormalizado.slice(Math.max(0, inicio - 18), inicio + 24);
    const meio = match[2] ?? '';
    const frase = match[0];
    if (NEGACAO_POSSE.test(antes) || /\b(nao|nunca|nem|sem)\s+$/.test(textoNormalizado.slice(Math.max(0, inicio - 12), inicio))) {
      continue;
    }
    if (INTERESSE_OU_DUVIDA_MARCA.test(meio) || INTERESSE_OU_DUVIDA_MARCA.test(frase)) {
      continue;
    }
    if (/\b(voce|voces|posso|da para|consigo|como)\b/.test(antes)) {
      continue;
    }
    return true;
  }
  return false;
}

/** Detecta a intenção comercial sem transformar "trocar" em suporte. */
export function inferirIntencaoV3(
  mensagem: string,
  historico: string[] = [],
  atual: Partial<FatosContextoV3> & { intencao?: string | null; tipoCliente?: string | null } = {},
): Partial<FatosContextoV3> & { intencao: IntencaoV3; tipoCliente?: TipoClienteComercial } {
  const texto = normalizarTexto(mensagem);
  const contexto = [...historico.slice(-6).map(normalizarTexto), texto].join(' ');
  const resultado: Partial<FatosContextoV3> & { intencao: IntencaoV3; tipoCliente?: TipoClienteComercial } = {
    intencao: 'indefinida',
  };

  const clienteStone = detectarPosseAtualMarca(texto, 'stone');
  const clienteTon = detectarPosseAtualMarca(texto, 'ton');
  if (clienteStone || clienteTon) {
    resultado.tipoCliente = clienteStone && clienteTon ? 'cliente_ambos' : clienteStone ? 'cliente_stone' : 'cliente_ton';
  } else if (atual.tipoCliente) {
    resultado.tipoCliente = atual.tipoCliente as TipoClienteComercial;
  }

  const mencionaStone = /\bstone\b/.test(texto);
  const mencionaTon = /\bton\b/.test(texto);
  if (mencionaStone || mencionaTon) {
    resultado.marcaMencionada = mencionaStone ? 'stone' : 'ton';
  }
  // Só uma declaração inequívoca de posse atual autoriza marcaAtual.
  const stoneAtual = clienteStone;
  const tonAtual = clienteTon;
  if (stoneAtual) resultado.marcaAtual = 'stone';
  else if (tonAtual) resultado.marcaAtual = 'ton';
  else if (CONCORRENTES.test(texto)) resultado.marcaAtual = 'concorrente';
  else if (atual.marcaAtual) resultado.marcaAtual = atual.marcaAtual;

  if (/\b(quero|queria|prefiro|gostaria|tenho interesse)\b.{0,48}\bton\b/.test(texto)) {
    resultado.marcaDesejada = 'ton';
    resultado.marcaInteresse = 'ton';
  } else if (/\b(quero|queria|prefiro|gostaria|tenho interesse)\b.{0,48}\bstone\b/.test(texto)) {
    resultado.marcaDesejada = 'stone';
    resultado.marcaInteresse = 'stone';
  }
  else if (atual.marcaDesejada) resultado.marcaDesejada = atual.marcaDesejada;

  if (/\bmesmo cpf\b/.test(texto)) resultado.mesmoCpfTon = true;
  else if (/\b(outro cpf|cpf de (um )?amigo|cpf da minha esposa|cpf do meu marido|cpf de terceiro)\b/.test(texto)) resultado.mesmoCpfTon = false;

  const segmento = texto.match(/\b(padaria|oficina|mercadinho|mercado|supermercado|loja|restaurante|lanchonete|barbearia|salao|acougue|farmacia|pizzaria|conveniencia|distribuidora|loja de roupas)\b/);
  if (segmento?.[1]) resultado.segmento = segmento[1];

  if (/\b(nao comecei|ainda nao abri|ainda nao comecei|vou abrir|vou comecar|negocio novo|ainda nao opera|estou comecando|abrindo uma)\b/.test(texto)) {
    resultado.negocioEmOperacao = false;
  } else if (/\b(ja funciona|funciona|ja tenho|estou aberto|aberto|opero|em operacao|no mercado)\b/.test(texto)) {
    resultado.negocioEmOperacao = true;
  }

  if (DESISTENCIA.test(texto)) {
    resultado.intencao = 'desistencia';
    return resultado;
  }
  if (ONBOARDING.test(texto) && !APARELHO.test(texto)) {
    resultado.intencao = 'onboarding';
    return resultado;
  }

  const aparelho = APARELHO.test(texto);
  const compra = COMPRA.test(texto) && (aparelho || /comprar|contratar|adquirir/.test(texto));
  const mencionaTroca = /\b(trocar|troca)\b/.test(texto);
  const clienteExistente = resultado.tipoCliente === 'cliente_ton' || resultado.tipoCliente === 'cliente_stone'
    || resultado.tipoCliente === 'cliente_ambos'
    || atual.tipoCliente === 'cliente_ton' || atual.tipoCliente === 'cliente_stone'
    || atual.tipoCliente === 'cliente_ambos';
  const duvidaPreVenda = DUVIDA_PRE_VENDA.test(texto);
  const incidenteSuporte = SUPORTE_INCIDENTE.test(texto)
    || (clienteExistente && /\b(suporte|problema|defeito|garantia)\b/.test(texto) && !duvidaPreVenda);

  // Dúvida pré-venda sobre garantia, suporte, taxa ou "se der problema" NÃO é suporte.
  // Suporte exige relato real de incidente/defeito ou cliente existente pedindo suporte.
  if (incidenteSuporte && !duvidaPreVenda && !compra && !(mencionaTroca && (CONCORRENTES.test(contexto) || APARELHO.test(contexto)))) {
    resultado.intencao = 'suporte';
    return resultado;
  }
  if (clienteExistente && (compra || aparelho || /quero outra|outra maquina|mais uma/.test(texto))) {
    resultado.intencao = 'compra_adicional_ton';
    if (resultado.tipoCliente === 'cliente_stone') resultado.intencao = 'aquisicao_inicial';
    return resultado;
  }
  if (mencionaTroca && (CONCORRENTES.test(contexto) || APARELHO.test(contexto))) {
    resultado.intencao = 'troca_concorrente';
    return resultado;
  }
  if (compra || aparelho) {
    resultado.intencao = 'aquisicao_inicial';
    if (!resultado.tipoCliente) resultado.tipoCliente = 'novo';
    return resultado;
  }
  if (duvidaPreVenda && (/\b(maquininha|maquina|ton|stone|comprar|contratar|taxa|garantia|plano|t3|t2|t1)\b/.test(contexto))) {
    resultado.intencao = clienteExistente ? 'compra_adicional_ton' : 'aquisicao_inicial';
    if (!resultado.tipoCliente && !clienteExistente) resultado.tipoCliente = 'novo';
    return resultado;
  }
  if (atual.intencao === 'nova_contratacao' || atual.intencao === 'contratacao_adicional') {
    resultado.intencao = atual.intencao === 'contratacao_adicional' ? 'compra_adicional_ton' : 'aquisicao_inicial';
  }
  return resultado;
}

export interface ResultadoIntencaoCompra {
  intencaoCompra: boolean;
  linkSolicitado: boolean;
  pedidoContatoOficial: boolean;
  motivo: string;
}

const COMPRA_EXPLICITA = /\b(quero|queria|vou querer|pretendo|decidi|pode|podemos)\b.{0,48}\b(comprar|fechar|contratar|finalizar|adquirir)\b/;
const COMPRA_OBJETO = /\b(quero|queria|vou querer|pode)\b.{0,24}\b(essa|este|esta|a t3|a t2|a t1|essa maquina|essa maquininha)\b/;
const PEDIDO_DIRETO_LINK = /\b(quero|queria|pode|poderia|manda|mande|envia|envie|me manda|me envia|mandar|enviar|receber)\b.{0,36}\b(link|links)\b/;
const PEDIDO_CONTATO_OFICIAL = /\b(telefone|numero|0800|0300|3004|4004|contato|whatsapp|canal\s+oficial|falar\s+com\s+(?:o\s+)?(?:suporte|atendimento|comercial|stone|ton)|me\s+passa\s+o\s+(?:numero|telefone|contato|whatsapp))\b/;
const CONFIRMACAO_CURTA = /^(sim|quero|quero sim|pode|pode sim|claro|claro que sim|fechado|vamos|vamos la|isso|beleza|ok|ta|ta bom|com certeza)$/;
const PERGUNTA_DE_INTENCAO = /(quer que eu (envie|mande|passe)|posso (enviar|mandar|passar)|quer (fechar|contratar|comprar)|deseja (fechar|contratar|comprar)|vamos fechar|confirma (a compra|o pedido|o fechamento))/;

/**
 * Separa interesse comercial de intenção de compra. "Quero saber mais",
 * "quanto custa", "gostei" e "quero conhecer as condições" são interesse, não
 * autorização para receber link. A confirmação curta só vale quando a pergunta
 * anterior foi especificamente sobre enviar link ou fechar a compra.
 */
export function inferirIntencaoCompra(
  mensagem: string,
  perguntaAnterior: string | null | undefined = null,
  jaConfirmada = false,
): ResultadoIntencaoCompra {
  const texto = normalizarTexto(mensagem).replace(/[.!?,;:]+$/g, '').trim();
  const pedidoContatoOficial = PEDIDO_CONTATO_OFICIAL.test(texto) && !PEDIDO_DIRETO_LINK.test(texto);
  if (jaConfirmada) {
    return { intencaoCompra: true, linkSolicitado: true, pedidoContatoOficial, motivo: 'confirmacao_persistida' };
  }
  const anterior = normalizarTexto(perguntaAnterior ?? '');
  // Pedido de telefone/contato oficial não deve ser confundido com pedido de link de compra.
  if (pedidoContatoOficial && !COMPRA_EXPLICITA.test(texto)) {
    return { intencaoCompra: false, linkSolicitado: false, pedidoContatoOficial: true, motivo: 'pedido_contato_oficial' };
  }
  const pedidoLink = PEDIDO_DIRETO_LINK.test(texto);
  if (pedidoLink) {
    return { intencaoCompra: true, linkSolicitado: true, pedidoContatoOficial: false, motivo: 'pedido_direto_de_link' };
  }
  if (COMPRA_EXPLICITA.test(texto) || COMPRA_OBJETO.test(texto)) {
    return { intencaoCompra: true, linkSolicitado: false, pedidoContatoOficial, motivo: 'compra_declarada' };
  }
  if (CONFIRMACAO_CURTA.test(texto) && PERGUNTA_DE_INTENCAO.test(anterior)) {
    return { intencaoCompra: true, linkSolicitado: true, pedidoContatoOficial: false, motivo: 'confirmacao_contextualizada' };
  }
  return { intencaoCompra: false, linkSolicitado: false, pedidoContatoOficial, motivo: 'interesse_sem_confirmacao' };
}

/** Extrai volume de cartão quando o cliente diferencia cartão de faturamento total. */
export function extrairVolumeCartao(texto: string): { volumeCartaoMensal?: number; faturamentoTotal?: number } {
  const normal = normalizarTexto(texto).replace(/\./g, '').replace(',', '.');
  const resultado: { volumeCartaoMensal?: number; faturamentoTotal?: number } = {};
  const cartao = normal.match(
    /(?:vendo|passo|volume|vendas?|faturamento)\D{0,24}(?:r\$\s*)?([\d.]+(?:\.\d+)?)\s*(mil|milhao|milhoes)?\D{0,24}\b(?:no|de|em)?\s*cartao\b/,
  );
  if (cartao?.[1]) {
    const base = Number(cartao[1]);
    if (Number.isFinite(base)) resultado.volumeCartaoMensal = base * (cartao[2]?.startsWith('milh') ? 1_000_000 : cartao[2] ? 1_000 : 1);
  }
  const total = normal.match(/(?:faturamento|fatura|vendo|passo)\D{0,18}(?:r\$\s*)?([\d.]+(?:\.\d+)?)\s*(mil|milhao|milhoes)?(?!\s*(?:no|de|em)?\s*cartao)/);
  if (total?.[1]) {
    const base = Number(total[1]);
    if (Number.isFinite(base)) resultado.faturamentoTotal = base * (total[2]?.startsWith('milh') ? 1_000_000 : total[2] ? 1_000 : 1);
  }
  return resultado;
}

export function montarContextoV3(entrada: EntradaContextoV3): ContextoComercialV3 {
  const { fatos, classificacao, intencao, territorio } = entrada;
  const intencaoV3 = derivarIntencaoV3(fatos, intencao, entrada.tipoCliente ?? null);
  const mesmoCpfTon = fatos.mesmoCpfTon ?? null;
  const fluxo = resolverFluxoV3({
    intencao: intencaoV3,
    perfil: classificacao.perfil,
    territorio: territorio?.resultado ?? 'desconhecido',
    mesmoCpfTon,
    tipoCliente: entrada.tipoCliente ?? null,
  });
  const objetivoPendente = objetivoDoFluxo(fluxo, classificacao, territorio, mesmoCpfTon);
  return {
    versao: 'v3',
    intencao: intencaoV3,
    fluxo,
    marcaAtual: fatos.marcaAtual ?? null,
    marcaDesejada: fatos.marcaDesejada ?? null,
    mesmoCpfTon,
    fatos,
    origemFatos: origemDosFatos(fatos),
    objetivoPendente,
    perfil: classificacao.perfil,
    territorio: territorio?.resultado ?? 'desconhecido',
  };
}

function derivarIntencaoV3(
  fatos: FatosContextoV3,
  intencao: DecisaoIntencao,
  tipoCliente: TipoClienteComercial | null,
): IntencaoV3 {
  if (intencao.intencao === 'suporte') return 'suporte';
  if (intencao.intencao === 'cancelamento') return 'desistencia';
  if (intencao.intencao === 'contratacao_adicional') return 'compra_adicional_ton';
  if (fatos.marcaAtual === 'concorrente') return 'troca_concorrente';
  if (tipoCliente === 'cliente_ton' || tipoCliente === 'cliente_stone') return 'compra_adicional_ton';
  if (intencao.comercial) return 'aquisicao_inicial';
  return 'indefinida';
}

export function resolverFluxoV3(entrada: {
  intencao: IntencaoV3;
  perfil: ResultadoClassificacao['perfil'];
  territorio: ValidacaoTerritorio['resultado'] | 'desconhecido';
  mesmoCpfTon: boolean | null;
  tipoCliente: TipoClienteComercial | null;
}): FluxoComercialV3 {
  if (entrada.intencao === 'suporte' || entrada.intencao === 'onboarding') return 'suporte';
  if (entrada.intencao === 'desistencia') return 'indefinido';
  if (entrada.perfil === 'stone') {
    return entrada.territorio === 'fora' ? 'stone_fora_territorio' : 'stone_pre_venda';
  }
  if (entrada.tipoCliente === 'cliente_ton' || entrada.intencao === 'compra_adicional_ton') {
    if (entrada.mesmoCpfTon === true) {
      return entrada.territorio === 'dentro' ? 'ton_pronta_entrega' : 'ton_adicional_pendente';
    }
    return 'ton_adicional_pendente';
  }
  return 'ton_convencional';
}

function objetivoDoFluxo(
  fluxo: FluxoComercialV3,
  classificacao: ResultadoClassificacao,
  territorio: ValidacaoTerritorio | null,
  mesmoCpfTon: boolean | null,
): string {
  if (fluxo === 'suporte') return 'orientar_canal_oficial';
  if (fluxo === 'stone_fora_territorio') return 'orientar_canal_oficial';
  if (fluxo === 'stone_pre_venda') {
    return territorio?.resultado === 'dentro' ? 'confirmar_preferencia_atendimento' : 'confirmar_cidade';
  }
  if (fluxo === 'ton_adicional_pendente') return mesmoCpfTon === null ? 'confirmar_mesmo_cpf' : 'confirmar_cidade';
  if (fluxo === 'ton_pronta_entrega') return 'confirmar_estoque_e_dados';
  if (classificacao.perfil === 'indefinido') return 'entender_negocio_e_volume_cartao';
  return 'apresentar_condicao_ton';
}

function origemDosFatos(fatos: FatosContextoV3): Record<string, OrigemFato> {
  const origem: Record<string, OrigemFato> = {};
  for (const [campo, valor] of Object.entries(fatos)) {
    if (valor !== null && valor !== undefined && valor !== '') origem[campo] = 'declarado';
    else origem[campo] = 'desconhecido';
  }
  return origem;
}

export interface EntradaPermissoesV3 {
  contexto: ContextoComercialV3;
  classificacao: ResultadoClassificacao;
  territorio: ValidacaoTerritorio | null;
  tipoCliente: TipoClienteComercial | null;
  estagio: string | null;
  produtoSolicitado?: string | null;
  precoConfigurado?: boolean;
  estoqueConfirmado?: boolean;
  linkConvencionalConfigurado?: boolean;
  linkDiretoConfigurado?: boolean;
  canalOficialValidado?: boolean;
  fechamentoConfirmado?: boolean;
  intencaoCompraConfirmada?: boolean;
}

/**
 * Permissões independentes. Nenhuma delas é derivada de um único booleano de
 * oferta: preço público, recomendação, oferta, link e execução têm pré-condições
 * próprias e devolvem o motivo quando bloqueadas.
 */
export function permissoesV3(entrada: EntradaPermissoesV3): PermissoesComerciaisV3 {
  const { contexto, classificacao, territorio, tipoCliente } = entrada;
  const fluxo = contexto.fluxo;
  const motivos: Record<string, string> = {};
  const perfilStoneConhecido = classificacao.perfil === 'stone' || tipoCliente === 'cliente_stone';
  const perfilTon = classificacao.perfil === 'ton';
  const territorioDentro = territorio?.resultado === 'dentro';

  const informacaoGeral = true;

  let recomendacao = classificacao.status === 'definido' && fluxo !== 'suporte';
  if (!recomendacao) motivos.recomendacao = classificacao.motivo;
  // Orientar um cliente fora do território para o canal oficial não é uma
  // oferta comercial; é uma recomendação de atendimento permitida.
  const podeRecomendar = recomendacao || fluxo === 'stone_fora_territorio';

  const excecaoPermitida = fluxo === 'ton_convencional'
    && !perfilStoneConhecido
    && !classificacao.contraditorio
    && Boolean(entrada.produtoSolicitado)
    && entrada.precoConfigurado !== false;
  const excecaoMotivo = excecaoPermitida
    ? 'cliente_recusou_qualificacao_sem_perfil_stone_conhecido'
    : perfilStoneConhecido ? 'perfil_stone_conhecido' : 'elegibilidade_insuficiente';

  const oferta = (perfilTon && fluxo === 'ton_convencional' && Boolean(entrada.precoConfigurado)
      && Boolean(entrada.linkConvencionalConfigurado))
    || (excecaoPermitida && Boolean(entrada.linkConvencionalConfigurado))
    || (fluxo === 'ton_pronta_entrega' && territorioDentro && Boolean(entrada.estoqueConfirmado));
  if (!oferta) motivos.oferta = fluxo === 'stone_pre_venda' ? 'stone_sem_proposta' : 'condicao_nao_autorizada';

  // Preço e oferta são a mesma condição comercial. Se a oferta foi autorizada,
  // o preço correspondente também precisa estar disponível; caso contrário a
  // agente fica proibida de responder justamente quando pode negociar.
  const precoPublico = fluxo === 'ton_convencional' && !perfilStoneConhecido
    && Boolean(entrada.produtoSolicitado)
    && (perfilTon || Boolean(entrada.precoConfigurado));
  if (!precoPublico) {
    motivos.precoPublico = perfilStoneConhecido ? 'perfil_stone_nao_recebe_preco_ton'
      : !entrada.produtoSolicitado ? 'modelo_nao_definido' : 'condicao_nao_autorizada';
  }

  // A condição V3 já foi validada e o link só é devolvido pela ferramenta.
  // Não exigir um estágio de funil que o laboratório não avança sozinho.
  const link = (fluxo === 'ton_convencional' && oferta && Boolean(entrada.linkConvencionalConfigurado))
    || (fluxo === 'ton_convencional' && excecaoPermitida && Boolean(entrada.linkConvencionalConfigurado))
    || (fluxo === 'ton_pronta_entrega' && oferta && Boolean(entrada.linkDiretoConfigurado));
  const intencaoCompraConfirmada = Boolean(
    entrada.intencaoCompraConfirmada || entrada.fechamentoConfirmado || contexto.fatos.intencaoCompra,
  );
  const linkAutorizado = Boolean(link && intencaoCompraConfirmada);
  if (!linkAutorizado) {
    motivos.link = !link ? 'link_sem_pre_condicao' : 'intencao_de_compra_nao_confirmada';
  }

  const execucao = fluxo === 'ton_pronta_entrega'
    ? Boolean(oferta && entrada.estoqueConfirmado && intencaoCompraConfirmada)
    : fluxo === 'ton_convencional' ? Boolean(linkAutorizado) : false;
  if (!execucao) motivos.execucao = 'acao_sem_confirmacao';

  const encaminhamento = (fluxo === 'stone_pre_venda' && territorioDentro)
    || fluxo === 'stone_fora_territorio'
    || fluxo === 'suporte';
  if (!encaminhamento) motivos.encaminhamento = 'encaminhamento_nao_aplicavel';

  return {
    informacaoGeral,
    recomendacao,
    podeRecomendar,
    precoPublico,
    oferta,
    link: linkAutorizado,
    execucao,
    encaminhamento,
    fluxo,
    motivos,
    excecaoQualificacao: { permitida: excecaoPermitida, motivo: excecaoPermitida ? excecaoMotivo : null },
  };
}
