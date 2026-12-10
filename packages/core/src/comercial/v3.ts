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
  mesmoCpfTon?: boolean | null;
  preferenciaAtendimento?: 'whatsapp' | 'visita' | 'indefinida' | null;
  modelo?: string | null;
  objecao?: string | null;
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

const CONCORRENTES = /\b(mercado pago|mercadopago|pagseguro|cielo|getnet|rede|sumup|stone|outra maquininha|outra maquina|concorrente)\b/;
const COMPRA = /\b(quero|queria|preciso|pretendo|vou querer|penso em|pensando em|me interessa|gostaria)\b/;
const APARELHO = /\b(maquininha|maquinha|maquina|aparelho|maquina de cartao|maquininha nova|maquina nova)\b/;
const SUPORTE = /\b(suporte|problema|defeito|nao funciona|nao esta funcionando|quebrou|parou|nao recebeu|nao caiu|reclamacao|troca de aparelho|garantia)\b/;
const ONBOARDING = /\b(onboarding|como cadastro|como cadastrar|baixar o app|aplicativo|instalar|primeiro acesso|ativar a conta)\b/;
const DESISTENCIA = /\b(nao quero mais|pare de me mandar|me remova|descadastrar|opt.?out|nao me chame mais)\b/;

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

  const clienteStone = /\b(ja (sou|tenho)|tenho|uso|minha maquininha e|meu aparelho e)\b.{0,20}\bstone\b/.test(texto);
  const clienteTon = /\b(ja (sou|tenho)|tenho|uso|minha maquininha e|meu aparelho e)\b.{0,20}\bton\b/.test(texto);
  if (clienteStone || clienteTon) {
    resultado.tipoCliente = clienteStone && clienteTon ? 'cliente_ambos' : clienteStone ? 'cliente_stone' : 'cliente_ton';
  } else if (atual.tipoCliente) {
    resultado.tipoCliente = atual.tipoCliente as TipoClienteComercial;
  }

  if (CONCORRENTES.test(texto)) {
    resultado.marcaAtual = /stone/.test(texto) && !/mercado pago|pagseguro|cielo|getnet|rede|sumup/.test(texto)
      ? 'stone' : 'concorrente';
  }
  if (/\b(quero|prefiro|queria)\b.{0,20}\bton\b/.test(texto)) resultado.marcaDesejada = 'ton';
  else if (/\b(quero|prefiro|queria)\b.{0,20}\bstone\b/.test(texto)) resultado.marcaDesejada = 'stone';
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
    || atual.tipoCliente === 'cliente_ton' || atual.tipoCliente === 'cliente_stone';

  // Suporte exige problema/serviço, não apenas a palavra "trocar". A troca de
  // concorrente por uma máquina nossa é aquisição comercial.
  if (SUPORTE.test(texto) && !compra && !(mencionaTroca && (CONCORRENTES.test(contexto) || APARELHO.test(contexto)))) {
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
  if (atual.intencao === 'nova_contratacao' || atual.intencao === 'contratacao_adicional') {
    resultado.intencao = atual.intencao === 'contratacao_adicional' ? 'compra_adicional_ton' : 'aquisicao_inicial';
  }
  return resultado;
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
    || (fluxo === 'ton_pronta_entrega' && oferta && Boolean(entrada.linkDiretoConfigurado) && Boolean(entrada.fechamentoConfirmado));
  if (!link) motivos.link = 'link_sem_pre_condicao';

  const execucao = fluxo === 'ton_pronta_entrega'
    ? Boolean(oferta && entrada.estoqueConfirmado)
    : fluxo === 'ton_convencional' ? Boolean(link) : false;
  if (!execucao) motivos.execucao = 'acao_sem_confirmacao';

  const encaminhamento = (fluxo === 'stone_pre_venda' && territorioDentro)
    || fluxo === 'stone_fora_territorio'
    || fluxo === 'suporte';
  if (!encaminhamento) motivos.encaminhamento = 'encaminhamento_nao_aplicavel';

  return {
    informacaoGeral,
    recomendacao,
    precoPublico,
    oferta,
    link,
    execucao,
    encaminhamento,
    fluxo,
    motivos,
    excecaoQualificacao: { permitida: excecaoPermitida, motivo: excecaoPermitida ? excecaoMotivo : null },
  };
}
