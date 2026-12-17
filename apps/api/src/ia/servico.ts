import {
  agendaFollowup,
  hojeComercial,
  intervaloVigente,
  taxaVigente,
  GRADE_COMERCIAL_PADRAO,
  calcularCustoEstimado,
  calcularOferta,
  calcularParcelamento,
  calcularTaxa,
  comporPrompt,
  detectarObjecao,
  detectarObjecaoV3,
  devePausarFollowup,
  dentroDoOrcamento,
  estimarCustoMaximoTurno,
  estimarTokens,
  fatosDaMemoria,
  inferirIntencaoV3,
  inferirIntencaoCompra,
  inferirComercialDaMensagem,
  mascararDadosSensiveis,
  mesclarMemoria,
  extrairVolumeCartao,
  orientacaoCorrecao,
  perguntaSobreIdentidade,
  respostaSegura,
  resumirConversa,
  selecionarFerramentas,
  somarUso,
  validarSaidaIA,
  ErroProvedorIA,
  type AutorizacaoComercial,
  type BlocoPrompt,
  type ContatoAutorizado,
  type ExemploTreinamentoPrompt,
  type FerramentaChamada,
  type GradeHorario,
  type LinkAutorizado,
  type MemoriaComercial,
  type MensagemIA,
  type ModoIA,
  type ProvedorIA,
  type RespostaProvedor,
  type UsoIA,
} from '@maria-clara/core';
import {
  catalogoRepo,
  comercialRepo,
  configuracoesRepo,
  cuponsRepo,
  faixasRepo,
  inteligenciaRepo,
  ofertasRepo,
  pedidosRepo,
  produtosRepo,
  taxasRepo,
  treinamentoRepo,
  v3Repo,
  type MensagemTesteRow,
  type SessaoTesteRow,
} from '@maria-clara/db';
import { config } from '../config';
import { HttpError } from '../errors';
import { avaliarComercial, type AvaliacaoComercial, type FatosComerciais } from '../comercial/servico';
import { ProvedorOpenAI, erroTransitorioOpenAI } from './provedor-openai';
import { ProvedorSimulado } from './provedor-simulado';
import { produtoDoTermo, resolverProdutoComercial } from '../produto-util';

const provedorSimulado = new ProvedorSimulado();

async function agendarFollowupComercial(estado: EstadoTurno): Promise<void> {
  if (estado.avaliacao.conjunto !== 'v3') return;
  const intencao = estado.avaliacao.contextoV3.intencao;
  if (!['aquisicao_inicial', 'troca_concorrente', 'compra_adicional_ton'].includes(intencao)) return;
  const pausa = devePausarFollowup({
    optOut: Boolean(estado.fatos.optOut),
    comprovantePendente: estado.fatos.estadoPedido === 'comprovante_recebido'
      || estado.fatos.estadoPedido === 'validacao_pendente',
    pagamentoConfirmado: estado.fatos.estadoPedido === 'pagamento_confirmado',
    encaminhamentoRealizado: estado.fatos.estadoPedido === 'encaminhado',
    conversaEncerrada: intencao === 'desistencia',
  });
  if (pausa) {
    await pedidosRepo.cancelarFollowups(estado.sessao.lead_id, pausa);
    return;
  }
  const itens = await configuracoesRepo.listar('comunicacao');
  const mapa = new Map(itens.map((item) => [item.chave, item.valor]));
  const fuso = typeof mapa.get('comunicacao.fuso') === 'string'
    ? String(mapa.get('comunicacao.fuso')) : 'America/Fortaleza';
  const bruto = mapa.get('comunicacao.horario_comercial');
  const grade = (bruto && typeof bruto === 'object'
    ? bruto : GRADE_COMERCIAL_PADRAO) as GradeHorario;
  await pedidosRepo.cancelarFollowups(estado.sessao.lead_id, 'nova_avaliacao_do_turno');
  await pedidosRepo.criarTarefasFollowup({
    leadId: estado.sessao.lead_id,
    sessaoId: estado.sessao.id,
    agendamentos: agendaFollowup(new Date(), fuso, grade),
    estagio: estado.avaliacao.contextoV3.fluxo,
  });
}

const RESPOSTA_COMERCIAL_SEGURA = 'posso te explicar as soluções e características, mas não consigo confirmar valores ou condições neste momento. quer que eu te conte como funcionam?';
const MOTIVOS_ENCAMINHAMENTO = new Set([
  'dados_sensiveis', 'revelacao_interna', 'promessa_nao_validada',
]);

/** Reservas em andamento por sessão; evita turnos concorrentes no processo. */
const turnosEmAndamento = new Map<string, { modo: ModoIA; custo: number }>();

export function chaveOpenAIConfigurada(): boolean {
  const chave = config.OPENAI_API_KEY;
  return Boolean(chave && chave.length >= 40 && !/substitu|simulad|placeholder|sua[-_ ]?chave/i.test(chave));
}

const provedorOpenAI = new ProvedorOpenAI(
  chaveOpenAIConfigurada() ? config.OPENAI_API_KEY : undefined,
  config.OPENAI_BASE_URL ?? config.OPENAI_API_BASE ?? 'https://api.openai.com/v1',
);

export interface ParametrosIA {
  modelo: string; temperatura: number; maxTokens: number; maxTentativas: number;
  maxChamadas: number; maxMensagens: number; maxCaracteres: number;
  limiteMensal: number; limiteMensalSimulado: number; precoEntrada: number;
  precoEntradaCache: number; precoSaida: number;
}

function numeroConfig(valor: unknown, padrao: number): number {
  const convertido = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(convertido) ? convertido : padrao;
}

export async function parametrosIA(): Promise<ParametrosIA> {
  const itens = await configuracoesRepo.listar('ia');
  const mapa = new Map(itens.map((item) => [item.chave, item.valor]));
  const precoEntrada = numeroConfig(mapa.get('ia.preco_entrada_por_milhao'), 0.4);
  return {
    modelo: typeof mapa.get('ia.modelo') === 'string' ? String(mapa.get('ia.modelo')) : 'gpt-4.1-mini',
    temperatura: numeroConfig(mapa.get('ia.temperatura'), 0.4),
    maxTokens: numeroConfig(mapa.get('ia.max_tokens_resposta'), 800),
    maxTentativas: numeroConfig(mapa.get('ia.max_tentativas'), 2),
    maxChamadas: numeroConfig(mapa.get('ia.max_chamadas_por_turno'), 6),
    maxMensagens: numeroConfig(mapa.get('ia.max_mensagens_por_resposta'), 3),
    maxCaracteres: numeroConfig(mapa.get('ia.max_caracteres_resposta'), 900),
    limiteMensal: numeroConfig(mapa.get('ia.limite_mensal_estimado'), 50),
    limiteMensalSimulado: numeroConfig(mapa.get('ia.limite_mensal_simulado'), 50),
    precoEntrada,
    precoEntradaCache: numeroConfig(mapa.get('ia.preco_entrada_cache_por_milhao'), precoEntrada),
    precoSaida: numeroConfig(mapa.get('ia.preco_saida_por_milhao'), 1.6),
  };
}

export function provedorDoModo(modo: ModoIA): ProvedorIA {
  if (modo === 'openai') {
    if (!provedorOpenAI.disponivel) {
      throw new HttpError(422, 'OpenAI não configurada', 'Defina OPENAI_API_KEY no backend ou use o modo simulado', 'urn:maria-clara:ia-nao-configurada');
    }
    return provedorOpenAI;
  }
  return provedorSimulado;
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function marcaDoPlano(plano: string): 'ton' | 'stone' | null {
  const normal = normalizar(plano);
  if (normal.startsWith('ton')) return 'ton';
  if (normal.startsWith('stone')) return 'stone';
  return null;
}

function tokenNumero(valor: string | number): string {
  return String(Number(String(valor).replace(',', '.')));
}

function marcaDoProduto(marca: string | null | undefined): 'ton' | 'stone' | null {
  return marca === 'ton' || marca === 'stone' ? marca : null;
}

function linkEfetivoCondicao(
  condicao: catalogoRepo.CatalogoCondicaoRow | null | undefined,
  meio: 'pix' | 'cartao' = 'pix',
): string | null {
  if (!condicao) return null;
  const contratacao = condicao.link_contratacao_efetivo ?? condicao.link_contratacao ?? null;
  const cartao = condicao.link_cartao_efetivo ?? condicao.link_cartao ?? null;
  return meio === 'cartao' ? (cartao ?? contratacao) : (contratacao ?? cartao);
}

function registrarVersaoCondicao(
  estado: EstadoTurno,
  condicao: catalogoRepo.CatalogoCondicaoRow,
  codigoProduto?: string,
): void {
  const chave = `${condicao.produto_id}:${condicao.modalidade}`;
  estado.versoesUsadas.set(chave, {
    produtoId: condicao.produto_id,
    produtoCodigo: codigoProduto ?? condicao.produto_codigo ?? '',
    modalidade: condicao.modalidade,
    condicaoId: condicao.id,
    versao: condicao.versao_atual,
  });
}

function tiposCanalEquivalentes(tipoSolicitado: string): Set<string> {
  const limpo = normalizar(tipoSolicitado).replace(/[\s-]+/g, '_');
  if (['whatsapp', 'telefone', 'central', 'atendimento', 'sac', 'contato', 'suporte', 'relacionamento', 'ajuda', 'backoffice', 'comercial'].includes(limpo)) {
    return new Set(['suporte', 'relacionamento', 'atendimento', 'backoffice', 'whatsapp', 'telefone', 'central', 'sac', limpo]);
  }
  if (['vagas', 'curriculo', 'curriculos', 'trabalhe_conosco', 'rh', 'emprego'].includes(limpo)) {
    return new Set(['vagas', 'curriculos', 'curriculo', 'rh', limpo]);
  }
  return new Set([limpo]);
}

function niveisPermissaoDaAvaliacao(avaliacao: AvaliacaoComercial) {
  if (avaliacao.conjunto === 'v2') {
    const oferta = avaliacao.podeApresentarOferta === true;
    const execucao = oferta && avaliacao.funil === 'ton'
      && Boolean(avaliacao.estagioInicial && ['em_negociacao', 'aguardando_pagamento'].includes(avaliacao.estagioInicial));
    return { informacaoGeral: true, recomendacao: oferta, oferta, execucao };
  }
  return avaliacao.permissoesV3;
}

function resumoAvaliacao(avaliacao: AvaliacaoComercial): Record<string, unknown> {
  return {
    classificacao: avaliacao.classificacao,
    territorio: avaliacao.territorio,
    intencao: avaliacao.intencao,
    funil: avaliacao.funil,
    estagioInicial: avaliacao.estagioInicial,
    proximaAcao: avaliacao.proximaAcao,
    objetivoPendente: avaliacao.proximaAcao,
    niveisPermissao: niveisPermissaoDaAvaliacao(avaliacao),
    motivo: avaliacao.classificacao.motivo,
    camposFaltantes: avaliacao.contextoIA.camposFaltantes,
    restricoes: avaliacao.contextoIA.restricoes,
    podeApresentarOferta: avaliacao.podeApresentarOferta,
    podeCriarOportunidadeStone: avaliacao.podeCriarOportunidadeStone,
    canalEncaminhamento: avaliacao.canalEncaminhamento,
    produtoSugerido: avaliacao.produtoSugerido,
    contextoV3: avaliacao.contextoV3,
    permissoesV3: avaliacao.permissoesV3,
  };
}

interface EstadoTurno {
  sessao: SessaoTesteRow;
  fatos: Record<string, unknown>;
  memoria: MemoriaComercial;
  avaliacao: AvaliacaoComercial;
  ferramentas: FerramentaChamada[];
  autorizacoes: AutorizacaoComercial[];
  linksContratacao: LinkAutorizado[];
  linksCanais: LinkAutorizado[];
  contatos: ContatoAutorizado[];
  produtosPermitidos: Array<{ nome: string; marca: 'ton' | 'stone' | null }>;
  garantiaAutorizada: boolean;
  garantiasAutorizadas: string[];
  acoesExecutadas: string[];
  versoesUsadas: Map<string, {
    produtoId: string;
    produtoCodigo: string;
    modalidade: string;
    condicaoId: string;
    versao: number;
  }>;
  hoje: string;
}

async function reavaliar(estado: EstadoTurno): Promise<void> {
  estado.avaliacao = await avaliarComercial(
    { ...estado.fatos } as FatosComerciais,
    { conjunto: estado.sessao.conjunto_versao_id ? 'v3' : 'v2', hoje: estado.hoje },
  );
  await recalcularAutorizacoes(estado);
}

function podeEnviarLink(estado: EstadoTurno): boolean {
  if (estado.avaliacao.conjunto === 'v3') return estado.avaliacao.permissoesV3.link === true;
  const estagio = estado.avaliacao.estagioInicial;
  return estado.avaliacao.podeApresentarOferta
    && estado.avaliacao.funil === 'ton'
    && Boolean(estagio && ['em_negociacao', 'aguardando_pagamento'].includes(estagio));
}

function podeApresentarOferta(estado: EstadoTurno): boolean {
  return estado.avaliacao.conjunto === 'v3'
    ? estado.avaliacao.permissoesV3.oferta === true
    : estado.avaliacao.podeApresentarOferta === true;
}

function contextoFerramentas(estado: EstadoTurno) {
  return {
    perfil: estado.avaliacao.classificacao.perfil,
    intencaoComercial: estado.avaliacao.intencao.comercial,
    podeApresentarOferta: podeApresentarOferta(estado),
    fluxo: estado.avaliacao.conjunto === 'v3' ? estado.avaliacao.contextoV3.fluxo : null,
    precoPublico: estado.avaliacao.conjunto === 'v3' ? estado.avaliacao.permissoesV3.precoPublico : false,
    link: podeEnviarLink(estado),
    execucao: estado.avaliacao.conjunto === 'v3' ? estado.avaliacao.permissoesV3.execucao : false,
    encaminhamento: estado.avaliacao.conjunto === 'v3' ? estado.avaliacao.permissoesV3.encaminhamento : false,
  };
}

async function recalcularAutorizacoes(estado: EstadoTurno): Promise<void> {
  const [produtos, condicoesVigentes, taxas, canais, cupons, faixas, ofertasLegadas] = await Promise.all([
    produtosRepo.listar(false),
    catalogoRepo.listarCondicoesVigentes(estado.hoje),
    taxasRepo.listar(),
    comercialRepo.listarCanaisOficiais(),
    cuponsRepo.listar(),
    faixasRepo.listar(),
    ofertasRepo.listar(),
  ]);
  const perfil = estado.avaliacao.classificacao.perfil;
  const marcaAtendimento = perfil === 'ton' || perfil === 'stone' ? perfil : null;
  const autorizacoes: AutorizacaoComercial[] = [];
  const linksContratacao: LinkAutorizado[] = [];
  const linksCanais: LinkAutorizado[] = [];
  const contatos: ContatoAutorizado[] = [];
  const produtosPermitidos: Array<{ nome: string; marca: 'ton' | 'stone' | null }> = [];
  const garantiasAutorizadas: string[] = [];
  const mapaProdutos = new Map(produtos.map((produto) => [produto.id, produto]));
  const mapaCondicoes = new Map(condicoesVigentes.map((condicao) => [condicao.id, condicao]));
  const mapaFaixas = new Map(faixas.map((faixa) => [faixa.id, faixa]));
  const linkLiberado = podeEnviarLink(estado);
  const podeOfertar = podeApresentarOferta(estado);

  // Catálogo informativo: o cliente pode conhecer características e benefícios
  // antes da classificação. A marca do atendimento continua limitando o que a
  // IA pode recomendar, mas não impede uma menção neutra.
  for (const produto of produtos) {
    if (!produto.ativo) continue;
    if (estado.avaliacao.conjunto === 'v3'
      && estado.avaliacao.contextoV3.fluxo === 'ton_pronta_entrega'
      && produto.codigo !== 't3_smart') continue;
    const marca = marcaDoProduto(produto.marca);
    if (marcaAtendimento && marca && marca !== marcaAtendimento) continue;
    const nome = `${produto.nome} ${produto.codigo}`;
    if (!produtosPermitidos.some((item) => normalizar(item.nome) === normalizar(nome))) {
      produtosPermitidos.push({ nome, marca });
    }
    if (produto.garantia?.autorizada === true) {
      const partesGarantia = [
        produto.garantia.prazo,
        produto.garantia.descricao,
        produto.garantia.condicoes,
      ].filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      garantiasAutorizadas.push(...partesGarantia);
    }
  }

  // Fonte comercial canônica única (catalogo_condicoes): mesma base para V2 e V3,
  // respeitando vigência, publicação e ausência de conflito cadastral pendente.
  for (const condicao of condicoesVigentes) {
    const produto = mapaProdutos.get(condicao.produto_id);
    if (!produto || !produto.ativo) continue;
    const marca = marcaDoProduto(produto.marca);
    if (marcaAtendimento && marca && marca !== marcaAtendimento) continue;

    if (estado.avaliacao.conjunto === 'v3') {
      if (condicao.modalidade !== estado.avaliacao.contextoV3.fluxo) continue;
      if (!podeOfertar && !estado.avaliacao.permissoesV3.precoPublico) continue;
      if (marca !== 'ton') continue;
    } else if (!podeOfertar) {
      continue;
    }

    if (condicao.valor_tabela === null) continue;
    registrarVersaoCondicao(estado, condicao, produto.codigo);

    const valorTabela = Number(condicao.valor_tabela);
    const descontoPercentual = Number(condicao.desconto_percentual ?? 0);
    const descontoValor = Number(condicao.desconto_valor ?? 0);
    const valorFinal = condicao.valor_final !== null
      ? Number(condicao.valor_final)
      : Number(calcularOferta(valorTabela, descontoPercentual).valorFinal);
    const parcelasMax = condicao.parcelas_max ?? 12;
    const jurosPercentual = Number(condicao.juros_percentual ?? 0);
    const contexto = { marca, produto: produto.nome };

    autorizacoes.push(
      { id: `catalogo:${condicao.id}:tabela`, tipo: 'oferta', token: String(valorTabela), contexto },
      { id: `catalogo:${condicao.id}:desconto`, tipo: 'oferta', token: `${descontoPercentual}%`, contexto },
      { id: `catalogo:${condicao.id}:valorDesconto`, tipo: 'oferta', token: String(descontoValor), contexto },
      { id: `catalogo:${condicao.id}:final`, tipo: 'oferta', token: String(valorFinal), contexto },
      { id: `catalogo:${condicao.id}:parcelas`, tipo: 'oferta', token: `${parcelasMax}x`, contexto },
    );
    for (let numero = 1; numero <= parcelasMax; numero += 1) {
      const parcela = calcularParcelamento(valorFinal, numero, jurosPercentual);
      autorizacoes.push(
        { id: `catalogo:${condicao.id}:${numero}x:parcela`, tipo: 'oferta', token: String(Number(parcela.valorParcela)), contexto },
        { id: `catalogo:${condicao.id}:${numero}x:total`, tipo: 'oferta', token: String(Number(parcela.valorTotal)), contexto },
        { id: `catalogo:${condicao.id}:${numero}x`, tipo: 'oferta', token: `${numero}x`, contexto },
      );
    }
    if (condicao.cupom) {
      autorizacoes.push({ id: `catalogo:${condicao.id}:cupom`, tipo: 'cupom', token: condicao.cupom, contexto });
    }
    if (Number(condicao.frete_valor ?? 0) > 0) {
      autorizacoes.push({ id: `catalogo:${condicao.id}:frete`, tipo: 'oferta', token: String(Number(condicao.frete_valor)), contexto });
    }
    if (linkLiberado && marca) {
      const urlPix = linkEfetivoCondicao(condicao, 'pix');
      const urlCartao = linkEfetivoCondicao(condicao, 'cartao');
      if (urlPix && !linksContratacao.some((l) => l.url === urlPix)) {
        linksContratacao.push({ url: urlPix, tipo: 'contratacao', marca });
      }
      if (urlCartao && !linksContratacao.some((l) => l.url === urlCartao)) {
        linksContratacao.push({ url: urlCartao, tipo: 'contratacao', marca });
      }
    }
  }

  for (const taxa of taxas) {
    if (!podeOfertar) continue;
    if (!taxaVigente(taxa, estado.hoje)) continue;
    const marca = marcaDoPlano(taxa.plano);
    if (marcaAtendimento && marca && marca !== marcaAtendimento) continue;
    const faixa = taxa.faixa_id ? mapaFaixas.get(taxa.faixa_id) : null;
    const faturamento = estado.avaliacao.classificacao.faturamentoBase;
    if (faixa && (faturamento === null || faturamento < Number(faixa.minimo)
      || (faixa.maximo !== null && faturamento > Number(faixa.maximo)))) continue;
    autorizacoes.push({
      id: `taxa:${taxa.id}`,
      tipo: 'taxa',
      token: `${Number(taxa.percentual)}%`,
      contexto: {
        marca, plano: taxa.plano, bandeira: taxa.bandeira, modalidade: taxa.modalidade,
        parcelas: taxa.parcelas, prazo: taxa.prazo, faixa: faixa?.rotulo ?? null,
      },
    });
  }

  for (const cupom of cupons) {
    if (!podeOfertar) continue;
    if (cupom.estado !== 'publicado' || !intervaloVigente(cupom.vigencia_inicio, cupom.vigencia_fim, estado.hoje)) continue;
    const condicaoVinculada = cupom.condicao_id ? mapaCondicoes.get(cupom.condicao_id) : null;
    const ofertaLegada = cupom.oferta_id ? ofertasLegadas.find((item) => item.id === cupom.oferta_id) : null;
    const produtoIdCupom = cupom.produto_id ?? condicaoVinculada?.produto_id ?? ofertaLegada?.produto_id ?? null;
    const produto = produtoIdCupom ? mapaProdutos.get(produtoIdCupom) : null;
    const contexto = {
      marca: marcaDoProduto(produto?.marca),
      produto: produto ? produto.nome : null,
    };
    if (marcaAtendimento && contexto.marca !== marcaAtendimento) continue;
    autorizacoes.push(
      { id: `cupom:${cupom.id}:codigo`, tipo: 'cupom', token: cupom.codigo, contexto },
      { id: `cupom:${cupom.id}:valor`, tipo: 'cupom', token: String(Number(cupom.valor)), contexto },
    );
  }

  for (const canal of canais) {
    if (!canal.ativo || !canal.validado_em) continue;
    if (marcaAtendimento && canal.marca !== marcaAtendimento) continue;
    if (canal.url) linksCanais.push({ url: canal.url, tipo: 'canal', marca: canal.marca });
    if (canal.telefone) contatos.push({ valor: canal.telefone, marca: canal.marca, tipo: canal.tipo });
  }

  estado.autorizacoes = autorizacoes;
  estado.linksContratacao = linksContratacao;
  estado.linksCanais = linksCanais;
  estado.contatos = contatos;
  estado.produtosPermitidos = produtosPermitidos;
  estado.garantiasAutorizadas = garantiasAutorizadas;
  estado.garantiaAutorizada = garantiasAutorizadas.length > 0;
}

function restricoesDoTurno(estado: EstadoTurno): string[] {
  if (estado.avaliacao.conjunto === 'v3') return restricoesV3DoTurno(estado);
  const perfil = estado.avaliacao.classificacao.perfil;
  const territorio = estado.avaliacao.territorio?.resultado ?? 'desconhecido';
  const restricoes: string[] = [];
  if (!estado.avaliacao.podeApresentarOferta) {
    restricoes.push('informações gerais sobre produtos e características são permitidas; não apresente preço, taxa, desconto, cupom, link ou condição comercial');
    restricoes.push('a próxima ação é uma necessidade pendente, não uma pergunta obrigatória; responda o que o cliente perguntou e retome a qualificação com naturalidade');
    restricoes.push('se o cliente não souber o faturamento, não encerre nem encaminhe a uma pessoa; explique as soluções e continue a conversa');
  }
  if (perfil === 'indefinido') {
    restricoes.push('perfil comercial ainda indefinido: pode explicar ton e stone em nível geral, sem recomendar uma marca antes de entender a necessidade');
  }
  if (perfil === 'stone' && territorio === 'desconhecido') {
    restricoes.push('perfil stone sem território validado: quando fizer sentido, pergunte a cidade para validar o atendimento; ainda pode explicar características gerais');
  }
  if (perfil === 'stone' && territorio === 'fora') {
    restricoes.push('perfil stone fora do território: não ofereça produto nem link; explique o direcionamento autorizado ou intervenção humana');
  }
  if (perfil === 'ton') {
    restricoes.push('não recomende produtos ou condições stone enquanto o perfil for ton');
  }
  if (perfil === 'stone') {
    restricoes.push('não recomende produtos ou condições ton enquanto o perfil for stone');
  }
  return restricoes;
}

function restricoesV3DoTurno(estado: EstadoTurno): string[] {
  const { contextoV3, permissoesV3: permissoes } = estado.avaliacao;
  const restricoes: string[] = [];
  restricoes.push('responda primeiro ao que o cliente perguntou; trate objetivoPendente como necessidade, não como roteiro obrigatório de perguntas');
  if (permissoes.oferta && permissoes.precoPublico) {
    restricoes.push('oferta e preço autorizados: use consultar_preco_publico e apresente diretamente tabela, desconto, valor final e parcelas retornados; não peça autorização ao cliente para informar preço');
    restricoes.push('quando o cliente pedir preço, apresente a condição e faça uma única pergunta de meio de pagamento; não repita benefícios já explicados');
  } else if (permissoes.precoPublico) {
    restricoes.push('preço de tabela autorizado para o modelo recomendado ou informado; use consultar_preco_publico e não apresente desconto, oferta ou link sem autorização específica');
  } else if (!permissoes.oferta) {
    restricoes.push('informações gerais sobre produtos, características e benefícios autorizados continuam permitidas; responda diretamente ao que o cliente perguntou antes de retomar a qualificação');
    restricoes.push('se o cliente pedir preço, desconto ou taxa, diga com naturalidade que não consegue confirmar neste momento e ofereça uma explicação geral ou uma pergunta de qualificação; não repita a mesma recusa');
  }
  if (!permissoes.link) {
    restricoes.push('não envie link de contratação; somente uma ferramenta pode devolver link autorizado');
  }
  if (contextoV3.fluxo === 'stone_pre_venda' || contextoV3.fluxo === 'stone_fora_territorio') {
    restricoes.push('fluxo stone é pré-venda: não informe taxa, não faça proposta, não envie checkout e não confirme visita ou encaminhamento sem retorno de ferramenta');
  }
  if (contextoV3.fluxo === 'ton_pronta_entrega') {
    restricoes.push('pronta entrega somente para T3 Smart, mesmo CPF, cidade atendida, preço integral e pagamento antecipado à empresa; não aceite dinheiro, pagamento na entrega ou desconto de 25%');
  }
  if (contextoV3.fluxo === 'ton_convencional') {
    restricoes.push('ton convencional é nacional; o território Stone não limita a venda, nem a consulta de taxas Ton. não peça cidade para informar taxa; use faturamento e condições autorizadas.');
    restricoes.push('ton convencional: priorize T3 Smart e só apresente a condição de 25% quando a ferramenta confirmar o link oficial vigente; não peça taxa nem invente promoção');
    restricoes.push('não peça CPF, CNPJ, endereço ou dados cadastrais antes de apresentar o preço na venda convencional; esses dados só são necessários na pronta entrega, depois da decisão de compra');
  }
  if (contextoV3.fluxo === 'ton_adicional_pendente') {
    restricoes.push('cliente Ton adicional: confirme o mesmo CPF com uma pergunta curta antes de sugerir pronta entrega; não peça o número do CPF');
  }
  if (contextoV3.intencao === 'troca_concorrente') {
    restricoes.push('a troca de outra maquininha é nova contratação, não suporte; não peça aparelho atual para abrir chamado');
  }
  return restricoes;
}

export function modeloTonExplicito(mensagem: string): string | null {
  const modelos = [...new Set(normalizar(mensagem).match(/\bt3[ _-]+smart\b|\bt[123]\b/g) ?? [])];
  return modelos.length === 1 ? modelos[0]!.replace(/[_-]+/g, ' ') : null;
}

export function meioTonExplicito(mensagem: string, perguntaPagamento = false): 'pix' | 'cartao' | null {
  const t = normalizar(mensagem);
  if (/\b(nao|sem)\s+(?:vou\s+)?(?:pagar\s+)?(?:no\s+)?(?:pix|cartao|credito)\b/.test(t)) return null;
  // A menção a vendas no cartão não compete com um meio de pagamento explicitamente escolhido.
  const escolhido = /\b(?:pagar|pago|pagamento|prefiro|escolho|pagarei)\s+(?:mesmo\s+)?(?:no|na|em|por|com|via)?\s*(pix|cartao|credito|parcelad[oa])\b(?!\s*(?:ou|e)\s*(?:no |na |em )?(?:pix|cartao|credito))/.exec(t);
  if (escolhido) return escolhido[1] === 'pix' ? 'pix' : 'cartao';
  const pix = /\bpix\b/.test(t);
  const cartao = /\b(cartao|credito|parcelad[oa])\b/.test(t);
  if (pix === cartao || (!perguntaPagamento && !/\b(pagar|pagamento|pago|prefiro|escolho|pagarei|link)\b/.test(t))) return null;
  return pix ? 'pix' : 'cartao';
}

export function pedidoLinkAtual(mensagem: string, anterior: string | null): boolean {
  const t = normalizar(mensagem);
  if (/\b(nao quero|nao mande|nao envia|desisti|cancelar|vou pensar|nao vou comprar|so pesquisar|aplicativo|app|rastreio|suporte|comprovante)\b/.test(t)) return false;
  const i = inferirIntencaoCompra(mensagem, anterior, false);
  return i.linkSolicitado && !i.pedidoContatoOficial
    && (i.motivo !== 'confirmacao_contextualizada' || /\b(link|fechar|comprar|contratar|fechamento)\b/.test(normalizar(anterior ?? '')))
    || Boolean(anterior && /\b(pix|cartao|credito)\b/.test(normalizar(anterior))
      && /\b(pagar|pagamento|prefere|prefere pagar|meio)\b/.test(normalizar(anterior))
      && meioTonExplicito(mensagem, true));
}

export function formatarTaxaTon(taxa: Record<string, unknown>): string | null {
  const modalidades: Record<string,string> = { debito: 'débito', credito_a_vista: 'crédito à vista', credito_parcelado: 'crédito parcelado', pix: 'pix' };
  const modalidade = modalidades[String(taxa.modalidade)];
  const percentual = Number(taxa.percentual);
  const prazo = taxa.prazo === 'na_hora' ? 'na hora' : taxa.prazo === 'um_dia_util' ? 'em 1 dia útil' : null;
  const periodo = taxa.periodo === 'promocional' ? 'promocional' : taxa.periodo === 'pos_promocional' ? 'pós-promoção' : null;
  const bandeira = taxa.bandeira === 'visa_mastercard' ? 'visa/mastercard' : taxa.bandeira === 'elo_amex' ? 'elo/amex' : null;
  if (taxa.marca !== 'ton' || !modalidade || taxa.percentual == null || !Number.isFinite(percentual) || percentual < 0 || percentual >= 100 || !prazo || !periodo || !bandeira || typeof taxa.plano !== 'string') return null;
  const parcelas = taxa.modalidade === 'credito_parcelado' ? ` (${Number(taxa.parcelas)} parcelas)` : '';
  const fim = taxa.periodo === 'promocional' && typeof taxa.promocaoFim === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(taxa.promocaoFim) ? `, promoção cadastrada até ${taxa.promocaoFim.split('-').reverse().join('/')}` : '';
  return `${modalidade}${parcelas}: ${percentual.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}% (${taxa.plano}, ${bandeira}, ${periodo}, ${prazo}${fim})`;
}

export function modalidadesTaxaSolicitadas(mensagem: string): string[] {
  const t = normalizar(mensagem);
  if (!/\b(taxas?|tarifas?|percentual)\b/.test(t)) return [];
  // Taxa de parcelamento da adesão não é taxa transacional.
  if (/\b(adesao|preco da maquina|valor da maquina|parcelamento da maquina)\b/.test(t)) return [];
  const modalidades: string[] = [];
  if (/\bdebito\b/.test(t)) modalidades.push('debito');
  if (/\bcredito\b/.test(t)) modalidades.push(/\b(parcelad[oa]|\d+\s*x)\b/.test(t) ? 'credito_parcelado' : 'credito_a_vista');
  if (/\bpix\b/.test(t)) modalidades.push('pix');
  return modalidades.length ? modalidades : ['debito','credito_a_vista'];
}

export function alternativaEconomica(historico: Array<{ papel: string; conteudo: string }>, mensagem: string): string | null {
  if (detectarObjecaoV3(mensagem) !== 'preco') return null;
  const normal = normalizar(mensagem);
  // Pedido de modelo explícito prevalece sobre a sequência de negociação.
  if (/\bt[123]\b(?!\s*smart)/.test(normal)) return null;
  const falas = historico.filter(m => m.papel === 'maria_clara').map(m => normalizar(m.conteudo));
  const clientes = historico.filter(m => m.papel === 'cliente');
  if (!clientes.some(m => detectarObjecaoV3(m.conteudo) === 'preco')) return null;
  const ultima = [...falas].reverse().find(f => /\bt[123]\b/.test(f));
  if (!ultima) return null;
  if (/\bt1\b/.test(ultima)) return null;
  if (/\bt2\b/.test(ultima)) return 'T1';
  if (/\bt3\b(?!\s*smart)/.test(ultima)) return 'T2';
  return /\bt3\s*smart\b/.test(ultima) ? 'T3' : null;
}

export function textoContradizMidia(texto: string): boolean {
  return /\b(?:nao (?:tenho|consigo|posso|ha)|sem)\b[^.!?\n]{0,65}\b(?:foto|imagem|midia)\b/.test(normalizar(texto));
}

function historicoParaPrompt(historico: MensagemTesteRow[]): MensagemIA[] {
  return historico
    .filter((item) => item.papel !== 'sistema')
    .slice(-8)
    .map((item) => ({
      papel: item.papel as 'cliente' | 'maria_clara',
      conteudo: item.conteudo.replace(/https?:\/\/\S+/gi, item.papel === 'maria_clara' ? '[link entregue anteriormente]' : '[link informado pelo cliente]').replace(/\s+/g, ' ').trim().slice(0, 700),
    }));
}

function ferramentasParaPrompt(ferramentas: FerramentaChamada[]): Array<{ nome: string; erro: string | null; resultado: string }> {
  // O orçamento de contexto precisa comportar o preço, a condição e os canais
  // consultados no mesmo turno. Quatro resultados curtos não bastavam.
  return ferramentas.slice(-8).map((ferramenta) => ({
    nome: ferramenta.nome,
    erro: ferramenta.erro ?? null,
    resultado: JSON.stringify(ferramenta.resultado ?? null).slice(0,
      ferramenta.nome === 'consultar_preco_publico' ? 6_000 : ferramenta.nome === 'consultar_ofertas_e_taxas' ? 5_000 : 1_800),
  }));
}

function aplicarInferenciaComercial(
  extraidos: Record<string, unknown>,
  inferencia: ReturnType<typeof inferirComercialDaMensagem>,
  inferenciaV3: ReturnType<typeof inferirIntencaoV3> | null = null,
): Record<string, unknown> {
  const fatos = { ...extraidos };
  if (inferencia.intencao) fatos.intencao = inferencia.intencao;
  if (inferencia.tipoCliente) fatos.tipoCliente = inferencia.tipoCliente;
  if (inferencia.marcaInteresse) fatos.marcaInteresse = inferencia.marcaInteresse;
  if (inferencia.negocioEmOperacao !== undefined) fatos.negocioEmOperacao = inferencia.negocioEmOperacao;
  if (inferenciaV3) {
    for (const campo of ['marcaAtual', 'marcaDesejada', 'mesmoCpfTon', 'segmento'] as const) {
      if (inferenciaV3[campo] !== undefined && inferenciaV3[campo] !== null) fatos[campo] = inferenciaV3[campo];
    }
    if (inferenciaV3.intencao !== 'indefinida') {
      const mapa: Record<string, string> = {
        aquisicao_inicial: 'nova_contratacao',
        troca_concorrente: 'nova_contratacao',
        compra_adicional_ton: 'contratacao_adicional',
        suporte: 'suporte',
        onboarding: 'relacionamento',
        desistencia: 'cancelamento',
      };
      fatos.intencao = mapa[inferenciaV3.intencao] ?? fatos.intencao;
    }
    if (inferenciaV3.tipoCliente) fatos.tipoCliente = inferenciaV3.tipoCliente;
  }
  if (fatos.intencao === 'nova_contratacao' || fatos.intencao === 'contratacao_adicional') {
    if (fatos.tipoCliente === null || fatos.tipoCliente === undefined || fatos.tipoCliente === 'indefinido') {
      fatos.tipoCliente = 'novo';
    }
  }
  return fatos;
}

function adicionarCalculo(
  estado: EstadoTurno,
  resultado: { valor: string; percentual: string; valorLiquido: string },
  hipotetica: boolean,
): void {
  estado.autorizacoes.push(
    { id: `calculo:${Date.now()}:liquido`, tipo: 'calculo', token: tokenNumero(resultado.valorLiquido), hipotetica },
    { id: `calculo:${Date.now()}:percentual`, tipo: 'calculo', token: `${tokenNumero(resultado.percentual)}%`, hipotetica },
    { id: `calculo:${Date.now()}:valor`, tipo: 'calculo', token: tokenNumero(resultado.valor), hipotetica },
  );
}

function autorizarLink(estado: EstadoTurno, url: string, tipo: LinkAutorizado['tipo']): void {
  if (!estado.linksContratacao.some((link) => link.url === url)) {
    estado.linksContratacao.push({ url, tipo, marca: 'ton' });
  }
}

async function executarFerramenta(
  nome: string,
  argumentos: Record<string, unknown>,
  estado: EstadoTurno,
): Promise<unknown> {
  const inicio = Date.now();
  let resultado: unknown;
  let erroRegistrado: string | null = null;
  try {
    if (nome === 'extrair_informacoes') {
      const brutos = argumentos.fatos && typeof argumentos.fatos === 'object' && !Array.isArray(argumentos.fatos)
        ? argumentos.fatos as Record<string, unknown>
        : argumentos;
      const mescla = mesclarMemoria(estado.memoria, brutos);
      estado.memoria = mescla.memoria;
      estado.fatos = fatosDaMemoria(estado.memoria) as Record<string, unknown>;
      await reavaliar(estado);
      resultado = { aceitos: true, fatos: estado.fatos, alteracoes: mescla.alteracoes, avaliacao: resumoAvaliacao(estado.avaliacao) };
      return resultado;
    }
    if (nome === 'consultar_regras_comerciais') {
      await reavaliar(estado);
      resultado = resumoAvaliacao(estado.avaliacao);
      return resultado;
    }
    if (nome === 'consultar_produtos') {
      const marcaSolicitada = argumentos.marca === 'ton' || argumentos.marca === 'stone' ? argumentos.marca : null;
      const termo = typeof argumentos.termo === 'string' ? normalizar(argumentos.termo) : '';
      const perfil = estado.avaliacao.classificacao.perfil;
      const marcaAtendimento = perfil === 'ton' || perfil === 'stone' ? perfil : null;
      if (marcaAtendimento && marcaSolicitada && marcaSolicitada !== marcaAtendimento) {
        resultado = {
          produtos: [], motivo: 'marca_incompativel_com_perfil',
          aviso: 'o perfil atual só permite explicar a marca do atendimento; não recomende outra marca',
        };
        return resultado;
      }
      const marcaFiltro = marcaAtendimento ?? marcaSolicitada;
      const todosProdutos = await produtosRepo.listar(false);
      const midias = await produtosRepo.listarTodasMidias();
      const midiasPorProduto = new Map<string, Array<Record<string, unknown>>>();
      for (const midia of midias) {
        const urlMidia = midia.url ?? midia.caminho;
        if (!urlMidia || !String(urlMidia).trim()) continue;
        const lista = midiasPorProduto.get(midia.produto_id) ?? [];
        lista.push({
          id: midia.id, tipo: midia.tipo, url: urlMidia,
          textoAlt: midia.texto_alt, ordem: midia.ordem, oficial: Boolean(midia.oficial),
        });
        midiasPorProduto.set(midia.produto_id, lista);
      }
      resultado = todosProdutos
        .filter((produto) => produto.ativo)
        .filter((produto) => estado.avaliacao.conjunto !== 'v3'
          || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega'
          || produto.codigo === 't3_smart')
        .filter((produto) => !marcaFiltro || produto.marca === marcaFiltro)
        .filter((produto) => !termo || normalizar(`${produto.nome} ${produto.codigo}`).includes(termo))
        .slice(0, 8)
        .map((produto) => ({
          id: produto.id, codigo: produto.codigo, marca: produto.marca, nome: produto.nome,
          descricao: produto.descricao,
          caracteristicas: produto.caracteristicas ?? [],
          beneficios: produto.beneficios ?? [],
          diferenciais: produto.diferenciais ?? [],
          disponivelProntaEntrega: Boolean(produto.disponivel_pronta_entrega),
          garantia: produto.garantia?.autorizada === true
            ? {
                prazo: produto.garantia.prazo ?? null,
                descricao: produto.garantia.descricao ?? null,
                condicoes: produto.garantia.condicoes ?? null,
              }
            : null,
          midias: (midiasPorProduto.get(produto.id) ?? []).slice(0, 3),
        }));
      resultado = {
        produtos: resultado,
        nivel: 'informacao_geral',
        aviso: 'use apenas características, benefícios e diferenciais retornados; só mencione garantia se o campo garantia vier preenchido; preços, taxas e links exigem elegibilidade',
      };
      return resultado;
    }
    if (nome === 'consultar_preco_publico') {
      if (estado.avaliacao.conjunto !== 'v3' || !estado.avaliacao.permissoesV3.precoPublico) {
        throw new Error('preço público não autorizado para o fluxo atual');
      }
      const produtosAtivosTon = (await produtosRepo.listar(false))
        .filter((item) => item.ativo && item.marca === 'ton');
      const fallbackTon = (estado.avaliacao.produtoSugerido
        ? produtosAtivosTon.find((item) => item.id === estado.avaliacao.produtoSugerido?.id)
        : null)
        ?? produtosAtivosTon.find((item) => item.codigo === 't3_smart')
        ?? produtosAtivosTon[0]
        ?? null;
      const resolucao = resolverProdutoComercial(
        produtosAtivosTon,
        {
          produtoId: argumentos.produtoId,
          codigo: argumentos.codigo,
          modelo: argumentos.modelo,
          produto: argumentos.produto,
        },
        fallbackTon,
      );
      const produto = resolucao.produto;
      if (!produto) {
        resultado = {
          disponivel: false,
          motivo: 'modelo_ton_nao_encontrado',
          termoSolicitado: resolucao.termoSolicitado,
          modelosDisponiveis: produtosAtivosTon.map((item) => ({ codigo: item.codigo, nome: item.nome })),
          aviso: 'modelo Ton não encontrado no catálogo ativo; não invente valor nem reaproveite preço de outro modelo',
        };
        return resultado;
      }
      const modalidade = estado.avaliacao.contextoV3.fluxo === 'ton_pronta_entrega'
        ? 'ton_pronta_entrega'
        : 'ton_convencional';
      const { condicao, conflitoPendente } = await catalogoRepo.buscarCondicaoVigente(
        produto.id,
        modalidade,
        estado.hoje,
      );
      if (conflitoPendente) {
        resultado = {
          produto: produto.nome, codigo: produto.codigo, modalidade, disponivel: false,
          motivo: 'conflito_cadastral_pendente',
          aviso: 'há conflito cadastral pendente de resolução no Catálogo para este modelo; não informe preço nem invente condição',
        };
        return resultado;
      }
      if (!condicao || condicao.valor_tabela === null) {
        resultado = {
          produto: produto.nome, codigo: produto.codigo, modalidade, disponivel: false,
          motivo: 'condicao_catalogo_nao_publicada',
          aviso: 'não há condição comercial publicada vigente para este modelo; não invente valor nem reaproveite preço de outro modelo',
        };
        return resultado;
      }
      registrarVersaoCondicao(estado, condicao, produto.codigo);
      const valorTabela = Number(condicao.valor_tabela);
      const descontoPercentual = Number(condicao.desconto_percentual ?? 0);
      const descontoValor = Number(condicao.desconto_valor ?? 0);
      const valorFinal = condicao.valor_final !== null
        ? Number(condicao.valor_final)
        : Number(calcularOferta(valorTabela, descontoPercentual).valorFinal);
      const ofertaAutorizada = podeApresentarOferta(estado);
      const parcelasMax = condicao.parcelas_max ?? 12;
      const jurosPercentual = Number(condicao.juros_percentual ?? 0);
      const parcelasDisponiveis = Array.from({ length: parcelasMax }, (_, indice) =>
        calcularParcelamento(valorFinal, indice + 1, jurosPercentual));
      const linkDisponivel = Boolean(podeEnviarLink(estado) && linkEfetivoCondicao(condicao, 'pix'));
      resultado = {
        produto: produto.nome,
        codigo: produto.codigo,
        modalidade,
        valorTabela,
        ...(ofertaAutorizada ? {
          tipoDesconto: condicao.tipo_desconto,
          descontoPercentual,
          valorDesconto: descontoValor,
          valorFinal,
          freteGratis: Boolean(condicao.frete_gratis),
          freteValor: Number(condicao.frete_valor ?? 0),
          prazoMinDias: condicao.prazo_min_dias,
          prazoMaxDias: condicao.prazo_max_dias,
          condicoesParcelamento: condicao.condicoes_parcelamento,
          condicoesEntrega: condicao.condicoes_entrega,
          cupom: condicao.cupom,
        } : {}),
        parcelasMax,
        jurosPercentual,
        parcelasDisponiveis: ofertaAutorizada ? parcelasDisponiveis : [],
        linkDisponivel,
        condicaoId: condicao.id,
        versaoCondicao: condicao.versao_atual,
        fonte: `catalogo:${condicao.id}:v${condicao.versao_atual}`,
        simulacao: condicao.simulacao,
        origemResolucao: resolucao.origem,
        ...(resolucao.apenasMarca ? { observacao: 'marca informada sem modelo específico; usado modelo principal recomendado' } : {}),
        aviso: ofertaAutorizada
          ? 'condição canônica autorizada; apresente somente os valores retornados e confirme o meio de pagamento'
          : 'preço de tabela; a oferta ainda não foi autorizada neste contexto',
      };
      return resultado;
    }
    if (nome === 'verificar_estoque') {
      if (estado.avaliacao.conjunto !== 'v3' || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega') {
        throw new Error('estoque local só se aplica à pronta entrega autorizada');
      }
      const produtos = (await produtosRepo.listar(false)).filter((item) => item.ativo);
      const t3Smart = produtos.find((item) => item.codigo === 't3_smart') ?? null;
      const resolucao = resolverProdutoComercial(
        produtos,
        { produtoId: argumentos.produtoId, codigo: argumentos.codigo, modelo: argumentos.modelo, produto: argumentos.produto },
        t3Smart,
      );
      const produto = resolucao.produto;
      if (!produto || produto.codigo !== 't3_smart') throw new Error('pronta entrega disponível somente para T3 Smart');
      const { condicao, conflitoPendente } = await catalogoRepo.buscarCondicaoVigente(
        produto.id,
        'ton_pronta_entrega',
        estado.hoje,
      );
      if (condicao && !conflitoPendente) registrarVersaoCondicao(estado, condicao, produto.codigo);
      const estoque = await v3Repo.obterEstoque(produto.id);
      const solicitado = Number.isInteger(argumentos.quantidade) ? Number(argumentos.quantidade) : 1;
      resultado = {
        produto: produto.nome, codigo: produto.codigo,
        disponivel: Boolean(condicao && !conflitoPendente && estoque.disponivel >= solicitado),
        quantidadeDisponivel: estoque.disponivel, condicaoId: condicao?.id ?? null,
        versaoCondicao: condicao?.versao_atual ?? null,
        conflitoPendente,
        simulacao: condicao?.simulacao ?? true,
        aviso: conflitoPendente
          ? 'conflito cadastral pendente na pronta entrega; não prometa disponibilidade'
          : condicao
            ? 'estoque local confirmado para pronta entrega'
            : 'sem condição publicada de pronta entrega; não prometa disponibilidade',
      };
      return resultado;
    }
    if (nome === 'obter_link_ton') {
      if (estado.avaliacao.conjunto !== 'v3' || !podeEnviarLink(estado)) {
        throw new Error('link Ton bloqueado até a confirmação das pré-condições');
      }
      const fluxo = argumentos.fluxo === 'ton_pronta_entrega' ? 'ton_pronta_entrega' : 'ton_convencional';
      if (fluxo !== estado.avaliacao.contextoV3.fluxo) throw new Error('link incompatível com o fluxo atual');
      const meio = argumentos.meio === 'cartao' ? 'cartao' : 'pix';
      const produtosTon = (await produtosRepo.listar(false))
        .filter((item) => item.ativo && item.marca === 'ton');
      const fallbackTon = (estado.avaliacao.produtoSugerido
        ? produtosTon.find((item) => item.id === estado.avaliacao.produtoSugerido?.id)
        : null)
        ?? produtosTon.find((item) => item.codigo === 't3_smart')
        ?? produtosTon[0]
        ?? null;
      const resolucao = resolverProdutoComercial(
        produtosTon,
        { produtoId: argumentos.produtoId, codigo: argumentos.codigo, modelo: argumentos.modelo, produto: argumentos.produto },
        fallbackTon,
      );
      const produto = resolucao.produto;
      if (!produto || produto.marca !== 'ton') throw new Error('modelo Ton não encontrado');
      const { condicao, conflitoPendente } = await catalogoRepo.buscarCondicaoVigente(produto.id, fluxo, estado.hoje);
      if (conflitoPendente) {
        throw new Error('existe conflito cadastral pendente para este produto; resolva no Catálogo antes de enviar link');
      }
      const url = linkEfetivoCondicao(condicao, meio);
      if (!url) throw new Error('link oficial não publicado; não invente endereço');
      if (condicao) registrarVersaoCondicao(estado, condicao, produto.codigo);
      autorizarLink(estado, url, 'contratacao');
      const fonte = condicao ? `catalogo:${condicao.id}:v${condicao.versao_atual}` : '';
      resultado = {
        url,
        fonte,
        condicaoId: condicao?.id ?? null,
        versaoCondicao: condicao?.versao_atual ?? null,
        produto: produto.nome,
        codigo: produto.codigo,
        meio,
        fluxo,
        simulacao: condicao?.simulacao ?? false,
        efeitoExterno: false,
      };
      return resultado;
    }
    if (nome === 'obter_link_aplicativo') {
      const plataforma = argumentos.plataforma === 'iphone' ? 'iphone' : 'android';
      const condicoes = await catalogoRepo.listarCondicoesVigentes(estado.hoje, 'ton_convencional');
      const condicaoCanonica = condicoes.find((item) => Boolean(item.aplicativos?.[plataforma])) ?? null;
      const condicaoLegada = !condicaoCanonica
        ? await v3Repo.buscarCondicaoFluxo('ton_convencional', estado.hoje)
        : null;
      const url = condicaoCanonica?.aplicativos?.[plataforma]
        ?? condicaoLegada?.aplicativos?.[plataforma]
        ?? null;
      if (!url) throw new Error('link de aplicativo não publicado; não invente endereço');
      autorizarLink(estado, url, 'canal');
      resultado = {
        url,
        plataforma,
        simulacao: condicaoCanonica?.simulacao ?? condicaoLegada?.simulacao ?? false,
        efeitoExterno: false,
      };
      return resultado;
    }
    if (nome === 'criar_oportunidade_stone') {
      const permissoes = estado.avaliacao.permissoesV3;
      if (estado.avaliacao.conjunto !== 'v3' || !permissoes.encaminhamento
        || estado.avaliacao.contextoV3.fluxo !== 'stone_pre_venda') {
        throw new Error('oportunidade Stone exige pré-venda dentro do território');
      }
      const oportunidade = await comercialRepo.upsertOportunidadeStone({
        leadId: estado.sessao.lead_id,
        estabelecimento: String(estado.fatos.estabelecimento ?? '').slice(0, 200) || null,
        cidade: String(estado.fatos.cidade ?? '').slice(0, 120) || null,
        faturamento: estado.avaliacao.classificacao.faturamentoBase,
        preferencia: argumentos.preferencia === 'visita' ? 'visita'
          : argumentos.preferencia === 'whatsapp' ? 'whatsapp' : 'indefinida',
        disponibilidade: typeof argumentos.disponibilidade === 'string' ? argumentos.disponibilidade.slice(0, 200) : null,
        observacoes: typeof argumentos.observacoes === 'string' ? argumentos.observacoes.slice(0, 1_000) : null,
      });
      await v3Repo.registrarEventoComercial({
        leadId: estado.sessao.lead_id, sessaoId: estado.sessao.id, tipo: 'oportunidade_stone',
        dados: { oportunidadeId: oportunidade.id, simulacao: true },
      });
      resultado = {
        registrado: true, oportunidadeId: oportunidade.id, simulacao: true, efeitoExterno: false,
        aviso: 'oportunidade registrada no banco; nenhum contato externo foi feito',
      };
      return resultado;
    }
    if (nome === 'consultar_visita') {
      resultado = {
        disponivel: false, agendada: false, simulacao: true,
        motivo: 'agenda não integrada',
        aviso: 'não confirme horário nem visita; registre a preferência para o comercial',
      };
      return resultado;
    }
    if (nome === 'criar_pedido_direto') {
      if (estado.avaliacao.conjunto !== 'v3'
        || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega'
        || !estado.avaliacao.permissoesV3.execucao) {
        throw new Error('pedido direto exige pronta entrega, mesmo CPF, estoque e condição publicada');
      }
      if (argumentos.confirmado !== true) throw new Error('o cliente precisa confirmar explicitamente os dados do pedido');
      const produtos = (await produtosRepo.listar(false)).filter((item) => item.ativo);
      const t3Smart = produtos.find((item) => item.codigo === 't3_smart') ?? null;
      const resolucao = resolverProdutoComercial(
        produtos,
        { produtoId: argumentos.produtoId, codigo: argumentos.codigo, modelo: argumentos.modelo, produto: argumentos.produto },
        t3Smart,
      );
      const produto = resolucao.produto;
      if (!produto || produto.codigo !== 't3_smart') throw new Error('pedido direto disponível somente para T3 Smart');
      const { condicao, conflitoPendente } = await catalogoRepo.buscarCondicaoVigente(
        produto.id,
        'ton_pronta_entrega',
        estado.hoje,
      );
      if (conflitoPendente) {
        throw new Error('conflito cadastral pendente para pronta entrega');
      }
      if (!condicao || condicao.valor_tabela === null || Number(condicao.desconto_percentual) !== 0 || Number(condicao.desconto_valor) !== 0) {
        throw new Error('condição de pronta entrega não publicada ou com desconto indevido');
      }
      registrarVersaoCondicao(estado, condicao, produto.codigo);
      const ultimaVersao = await catalogoRepo.buscarUltimaVersao(condicao.id);
      const configReserva = await configuracoesRepo.buscar('v3.reserva_minutos');
      const reservaMinutos = Number(configReserva?.valor ?? 30) || 30;
      const pedido = await pedidosRepo.criarPedidoDireto({
        leadId: estado.sessao.lead_id,
        sessaoId: estado.sessao.id,
        produtoId: produto.id,
        condicaoId: condicao.condicao_v3_id ?? null,
        catalogoCondicaoVersaoId: ultimaVersao?.id ?? null,
        snapshotCondicao: {
          catalogoCondicaoId: condicao.id,
          versao: condicao.versao_atual,
          modalidade: condicao.modalidade,
          valorTabela: Number(condicao.valor_tabela),
          valorFinal: condicao.valor_final !== null ? Number(condicao.valor_final) : Number(condicao.valor_tabela),
          parcelasMax: condicao.parcelas_max,
          jurosPercentual: Number(condicao.juros_percentual),
          freteGratis: Boolean(condicao.frete_gratis),
          freteValor: Number(condicao.frete_valor ?? 0),
          prazoMinDias: condicao.prazo_min_dias,
          prazoMaxDias: condicao.prazo_max_dias,
        },
        nomeCompleto: String(argumentos.nomeCompleto ?? ''),
        cpf: String(argumentos.cpfReferencia ?? ''),
        cep: String(argumentos.cep ?? ''),
        endereco: String(argumentos.endereco ?? ''),
        referencia: typeof argumentos.referencia === 'string' ? argumentos.referencia : null,
        parcelas: Number(argumentos.parcelas),
        meio: argumentos.meio === 'cartao' ? 'cartao' : 'pix',
        valorTabela: Number(condicao.valor_tabela),
        prazoMinDias: condicao.prazo_min_dias,
        prazoMaxDias: condicao.prazo_max_dias,
        freteGratis: condicao.frete_gratis,
        reservaMinutos,
        simulado: condicao.simulacao,
      });
      estado.fatos.estadoPedido = pedido.pedido.status;
      await reavaliar(estado);
      resultado = {
        pedidoId: pedido.pedido.id, status: pedido.pedido.status, criado: pedido.criado,
        cpfMascarado: pedido.pedido.cpf_mascarado, valor: Number(pedido.pedido.valor_tabela),
        descontoPercentual: Number(pedido.pedido.desconto_percentual), parcelas: pedido.pedido.parcelas,
        meio: pedido.pedido.meio_pagamento, frete: Number(pedido.pedido.frete),
        reservaExpiraEm: pedido.pedido.reserva_expira_em,
        simulacao: pedido.pedido.simulado, efeitoExterno: false,
        aviso: 'pedido simulado; confirme os dados antes de qualquer instrução de pagamento',
      };
      return resultado;
    }
    if (nome === 'confirmar_dados_pedido') {
      if (estado.avaliacao.conjunto !== 'v3' || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega') {
        throw new Error('confirmação de pedido exige fluxo de pronta entrega');
      }
      const pedido = await pedidosRepo.buscarPedidoDaSessao(String(argumentos.pedidoId ?? ''), estado.sessao.id);
      if (!pedido) throw new Error('pedido não pertence a esta sessão');
      const confirmado = argumentos.confirmado === true;
      const atualizado = await pedidosRepo.confirmarDadosPedido(pedido.id, confirmado);
      estado.fatos.estadoPedido = atualizado.status;
      await reavaliar(estado);
      resultado = {
        pedidoId: atualizado.id, status: atualizado.status, confirmado,
        cpfMascarado: atualizado.cpf_mascarado, endereco: atualizado.endereco,
        simulacao: atualizado.simulado, efeitoExterno: false,
      };
      return resultado;
    }
    if (nome === 'obter_instrucao_pagamento') {
      if (estado.avaliacao.conjunto !== 'v3' || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega') {
        throw new Error('instrução de pagamento exige pronta entrega');
      }
      const pedido = await pedidosRepo.buscarPedidoDaSessao(String(argumentos.pedidoId ?? ''), estado.sessao.id);
      if (!pedido) throw new Error('pedido não pertence a esta sessão');
      const meio = argumentos.meio === 'cartao' ? 'cartao' : 'pix';
      const resposta = await pedidosRepo.obterInstrucaoPagamento(pedido.id, meio);
      resultado = {
        pedidoId: pedido.id, status: resposta.pedido.status, ...resposta.instrucao,
        aviso: 'pagamento simulado; nenhum valor real foi cobrado',
      };
      return resultado;
    }
    if (nome === 'registrar_comprovante') {
      if (estado.avaliacao.conjunto !== 'v3' || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega') {
        throw new Error('comprovante exige pronta entrega');
      }
      const pedido = await pedidosRepo.buscarPedidoDaSessao(String(argumentos.pedidoId ?? ''), estado.sessao.id);
      if (!pedido) throw new Error('pedido não pertence a esta sessão');
      const resposta = await pedidosRepo.registrarComprovante(pedido.id, String(argumentos.referencia ?? ''));
      resultado = {
        pedidoId: pedido.id, status: resposta.pedido.status, pagamentoId: resposta.pagamentoId,
        validacaoPendente: true, efeitoExterno: false,
        aviso: 'comprovante registrado como pendente; não confirme pagamento nem libere logística',
      };
      return resultado;
    }
    if (nome === 'encaminhar_logistica') {
      if (estado.avaliacao.conjunto !== 'v3' || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega') {
        throw new Error('encaminhamento logístico exige pronta entrega');
      }
      const pedido = await pedidosRepo.buscarPedidoDaSessao(String(argumentos.pedidoId ?? ''), estado.sessao.id);
      if (!pedido) throw new Error('pedido não pertence a esta sessão');
      const resposta = await pedidosRepo.encaminharLogistica(pedido.id);
      resultado = {
        pedidoId: pedido.id, status: resposta.pedido.status, encaminhamentoId: resposta.encaminhamentoId,
        criado: resposta.criado, simulacao: true, efeitoExterno: false,
        aviso: 'encaminhamento simulado; nenhuma transportadora ou WhatsApp real foi acionado',
      };
      return resultado;
    }
    if (nome === 'consultar_ofertas_e_taxas') {
      if (estado.avaliacao.conjunto === 'v3'
        && (estado.avaliacao.contextoV3.fluxo === 'stone_pre_venda'
          || estado.avaliacao.contextoV3.fluxo === 'stone_fora_territorio')) {
        resultado = {
          ofertas: [], taxas: [], motivo: 'stone_pre_venda_sem_proposta',
          aviso: 'Stone é pré-venda: não informe taxa, proposta, desconto ou checkout',
        };
        return resultado;
      }
      if (!podeApresentarOferta(estado)) {
        resultado = {
          ofertas: [], taxas: [], motivo: 'oferta_bloqueada',
          proximaAcao: estado.avaliacao.proximaAcao,
          aviso: 'não apresente preços, taxas, descontos ou links; características gerais podem ser explicadas',
        };
        return resultado;
      }
      const [condicoes, taxas, faixas, produtos] = await Promise.all([
        catalogoRepo.listarCondicoesVigentes(estado.hoje),
        taxasRepo.listar(),
        faixasRepo.listar(),
        produtosRepo.listar(false),
      ]);
      const mapaProdutos = new Map(produtos.map((produto) => [produto.id, produto]));
      const mapaFaixas = new Map(faixas.map((faixa) => [faixa.id, faixa]));
      const produtoId = typeof argumentos.produtoId === 'string' ? argumentos.produtoId : null;
      const plano = typeof argumentos.plano === 'string' ? argumentos.plano : null;
      const bandeira = typeof argumentos.bandeira === 'string' ? argumentos.bandeira : null;
      const modalidade = typeof argumentos.modalidade === 'string' ? argumentos.modalidade : null;
      const parcelas = Number.isInteger(argumentos.parcelas) ? Number(argumentos.parcelas) : null;
      const prazo = typeof argumentos.prazo === 'string' ? argumentos.prazo : null;
      const faixaId = typeof argumentos.faixaId === 'string' ? argumentos.faixaId : null;
      const perfil = estado.avaliacao.classificacao.perfil;
      const marcaAtendimento = perfil === 'ton' || perfil === 'stone' ? perfil : null;
      const faturamento = estado.avaliacao.classificacao.faturamentoBase;
      const linkLiberado = podeEnviarLink(estado);
      const condicoesFiltradas = (argumentos.somenteTaxas === true ? [] : condicoes).filter((condicao) => {
        const produto = mapaProdutos.get(condicao.produto_id);
        if (!produto || !produto.ativo) return false;
        if (marcaAtendimento && produto.marca !== marcaAtendimento) return false;
        if (produtoId && condicao.produto_id !== produtoId) return false;
        if (estado.avaliacao.conjunto === 'v3' && condicao.modalidade !== estado.avaliacao.contextoV3.fluxo) {
          return false;
        }
        return condicao.valor_tabela !== null;
      });
      for (const item of condicoesFiltradas) {
        registrarVersaoCondicao(estado, item, mapaProdutos.get(item.produto_id)?.codigo);
      }
      resultado = {
        fonte: 'catalogo_canonico',
        ofertas: condicoesFiltradas
          .slice(0, 8)
          .map((condicao) => {
            const produto = mapaProdutos.get(condicao.produto_id);
            const valorTabela = Number(condicao.valor_tabela);
            const descontoPercentual = Number(condicao.desconto_percentual ?? 0);
            const valorDesconto = Number(condicao.desconto_valor ?? 0);
            const valorFinal = condicao.valor_final !== null
              ? Number(condicao.valor_final)
              : Number(calcularOferta(valorTabela, descontoPercentual).valorFinal);
            const link = linkEfetivoCondicao(condicao, 'pix');
            return {
              id: condicao.id,
              condicaoId: condicao.id,
              versao: condicao.versao_atual,
              modalidade: condicao.modalidade,
              produto: produto?.nome ?? condicao.produto_nome,
              produtoId: condicao.produto_id,
              codigo: produto?.codigo ?? condicao.produto_codigo,
              marca: produto?.marca ?? condicao.produto_marca ?? null,
              valorTabela,
              tipoDesconto: condicao.tipo_desconto,
              descontoPercentual,
              valorDesconto,
              valorFinal,
              parcelasMax: condicao.parcelas_max,
              jurosPercentual: Number(condicao.juros_percentual ?? 0),
              freteGratis: Boolean(condicao.frete_gratis),
              freteValor: Number(condicao.frete_valor ?? 0),
              prazoMinDias: condicao.prazo_min_dias,
              prazoMaxDias: condicao.prazo_max_dias,
              cupom: condicao.cupom,
              link: linkLiberado ? link : null,
              linkDisponivel: Boolean(linkLiberado && link),
              simulacao: condicao.simulacao,
            };
          }),
        taxas: taxas
          .filter((taxa) => taxaVigente(taxa, estado.hoje))
          .filter((taxa) => !marcaAtendimento || marcaDoPlano(taxa.plano) === marcaAtendimento)
          .filter((taxa) => !plano || taxa.plano === plano)
          .filter((taxa) => !bandeira || taxa.bandeira === bandeira)
          .filter((taxa) => !modalidade || taxa.modalidade === modalidade)
          .filter((taxa) => parcelas === null || taxa.parcelas === parcelas)
          .filter((taxa) => !prazo || taxa.prazo === prazo)
          .filter((taxa) => {
            if (faixaId && taxa.faixa_id !== faixaId) return false;
            if (!taxa.faixa_id) return true;
            const faixa = mapaFaixas.get(taxa.faixa_id);
            return Boolean(faixa && faturamento !== null && faturamento >= Number(faixa.minimo)
              && (faixa.maximo === null || faturamento <= Number(faixa.maximo)));
          })
          .sort((a,b) => Number(b.bandeira === 'visa_mastercard') - Number(a.bandeira === 'visa_mastercard'))
          .slice(0, 12)
          .map((taxa) => ({
            id: taxa.id, plano: taxa.plano, marca: marcaDoPlano(taxa.plano), bandeira: taxa.bandeira,
            modalidade: taxa.modalidade, parcelas: taxa.parcelas, percentual: taxa.percentual, periodo: taxa.periodo,
            promocaoInicio: taxa.promocao_inicio, promocaoFim: taxa.promocao_fim,
            prazo: taxa.prazo, faixaId: taxa.faixa_id,
          })),
        aviso: 'fonte única canônica do Catálogo; utilize apenas os valores e taxas retornados',
      };
      return resultado;
    }
    if (nome === 'calcular_comercial') {
      if (!podeApresentarOferta(estado)) {
        throw new Error('oferta bloqueada pelo contexto comercial; não há taxa autorizada para cálculo');
      }
      const valor = Number(argumentos.valor);
      if (!Number.isFinite(valor) || valor <= 0) throw new Error('valor inválido');
      const taxaId = typeof argumentos.taxaId === 'string' ? argumentos.taxaId : null;
      const hipotetico = argumentos.hipotetico === true;
      let percentual: number | null = null;
      if (taxaId) {
        const autorizacao = estado.autorizacoes.find((item) => item.id === `taxa:${taxaId}`);
        if (!autorizacao) throw new Error('taxa fora do contexto comercial autorizado');
        const taxa = await taxasRepo.buscar(taxaId);
        if (!taxa || !taxaVigente(taxa, estado.hoje)) throw new Error('taxa não publicada ou fora da vigência');
        const marca = marcaDoPlano(taxa.plano);
        const perfil = estado.avaliacao.classificacao.perfil;
        if ((perfil === 'ton' || perfil === 'stone') && marca && marca !== perfil) {
          throw new Error('taxa incompatível com o perfil do cliente');
        }
        const contexto = autorizacao.contexto;
        for (const campo of ['plano', 'bandeira', 'modalidade', 'parcelas', 'prazo'] as const) {
          const informado = argumentos[campo];
          if (informado === undefined || informado === null) continue;
          const autorizado = contexto?.[campo];
          const confere = campo === 'parcelas'
            ? Number(informado) === Number(autorizado)
            : normalizar(String(informado)) === normalizar(String(autorizado ?? ''));
          if (!confere) throw new Error(`taxa incompatível com ${campo} informado`);
        }
        percentual = Number(taxa.percentual);
      } else if (hipotetico && Number.isFinite(Number(argumentos.percentualHipotetico))) {
        percentual = Number(argumentos.percentualHipotetico);
      } else {
        throw new Error('informe taxaId autorizado ou marque hipotetico com percentualHipotetico');
      }
      if (percentual === null || percentual < 0 || percentual >= 100) throw new Error('percentual inválido');
      const calculo = calcularTaxa(valor, percentual);
      adicionarCalculo(estado, calculo, hipotetico);
      resultado = {
        ...calculo, hipotetico,
        aviso: hipotetico ? 'simulação hipotética, não é uma condição comercial oficial' : 'cálculo com taxa autorizada',
      };
      return resultado;
    }
    if (nome === 'consultar_base_conhecimento') {
      resultado = await inteligenciaRepo.buscarConhecimento(String(argumentos.termo ?? ''), argumentos.marca as string | null | undefined);
      return resultado;
    }
    if (nome === 'consultar_canais_oficiais') {
      const marcaArg = typeof argumentos.marca === 'string' ? normalizar(argumentos.marca) : null;
      const marca = marcaArg === 'ton' || marcaArg === 'stone' ? marcaArg : null;
      const tipo = typeof argumentos.tipo === 'string' ? argumentos.tipo : null;
      const contexto = typeof argumentos.contexto === 'string'
        ? normalizar(argumentos.contexto).replace(/[\s-]+/g, '_')
        : null;
      const perfil = estado.avaliacao.classificacao.perfil;
      const marcaAtendimento = perfil === 'ton' || perfil === 'stone' ? perfil : null;
      const marcaEfetiva = marcaAtendimento ?? marca;
      const canaisValidados = (await comercialRepo.listarCanaisOficiais())
        .filter((canal) => canal.ativo && canal.validado_em)
        .filter((canal) => !marcaEfetiva || canal.marca === marcaEfetiva)
        .sort((a, b) => a.prioridade - b.prioridade);

      const tiposAceitos = tipo ? tiposCanalEquivalentes(tipo) : null;
      const filtradosEstritos = canaisValidados
        .filter((canal) => !tiposAceitos || tiposAceitos.has(normalizar(canal.tipo)))
        .filter((canal) => {
          if (!contexto) return true;
          const contextosCanal = (canal.contextos ?? []).map((c) => normalizar(c).replace(/[\s-]+/g, '_'));
          if (contextosCanal.includes(contexto)) return true;
          if ((contexto === 'fora_territorio' || contexto === 'fora_do_territorio' || contexto === 'encaminhamento')
            && canal.finalidade === 'encaminhamento') return true;
          if ((contexto === 'suporte' || contexto === 'cliente_atual' || contexto === 'problema')
            && (canal.finalidade === 'suporte' || canal.tipo === 'suporte' || canal.tipo === 'relacionamento')) return true;
          return false;
        });

      // Se o filtro específico de tipo/contexto não encontrar correspondência exata,
      // mas houver canais validados da marca consultada, devolve os canais oficiais
      // validados da marca em vez de retornar lista vazia silenciosa.
      const candidatosCompativeis = canaisValidados.filter(canal => {
        if (tiposAceitos && !tiposAceitos.has(normalizar(canal.tipo))) return false;
        if (!contexto || contexto === 'atendimento' || contexto === 'relacionamento') return true;
        if (['fora_territorio','fora_do_territorio','encaminhamento'].includes(contexto)) {
          return canal.finalidade === 'encaminhamento' || canal.tipo === 'relacionamento' || canal.tipo === 'comercial';
        }
        if (['suporte','cliente_atual','problema'].includes(contexto)) return canal.finalidade === 'suporte' || canal.tipo === 'suporte' || canal.tipo === 'relacionamento';
        return normalizar(canal.tipo) === contexto || canal.finalidade === contexto;
      });
      const filtroRelaxado = filtradosEstritos.length === 0 && candidatosCompativeis.length > 0;
      const selecionados = filtroRelaxado ? candidatosCompativeis : filtradosEstritos;

      for (const canal of selecionados) {
        if (canal.telefone && !estado.contatos.some((c) => c.valor === canal.telefone)) {
          estado.contatos.push({ valor: canal.telefone, marca: canal.marca, tipo: canal.tipo });
        }
        if (canal.url && !estado.linksCanais.some((l) => l.url === canal.url)) {
          estado.linksCanais.push({ url: canal.url, tipo: 'canal', marca: canal.marca });
        }
      }

      resultado = {
        canais: selecionados.map((canal) => ({
          marca: canal.marca, tipo: canal.tipo, rotulo: canal.rotulo, telefone: canal.telefone,
          url: canal.url, finalidade: canal.finalidade, contextos: canal.contextos,
          prioridade: canal.prioridade,
        })),
        total: selecionados.length,
        marcaConsultada: marcaEfetiva ?? 'todas',
        filtroRelaxado,
        aviso: selecionados.length > 0
          ? 'utilize exatamente os telefones ou links validados retornados acima; nunca invente outros números'
          : 'nenhum canal oficial validado encontrado para este contexto; NÃO invente telefone, 0800, WhatsApp ou site; informe que não possui o contato cadastrado e ofereça encaminhamento humano',
      };
      return resultado;
    }
    if (nome === 'solicitar_intervencao_humana') {
      resultado = { registrado: true, efeitoExterno: false, motivo: String(argumentos.motivo ?? '').slice(0, 500) };
      return resultado;
    }
    if (nome === 'propor_acao') {
      const tipo = String(argumentos.tipo ?? '');
      const validacoes: Record<string, boolean> = {
        apresentar_oferta: podeApresentarOferta(estado),
        enviar_link: podeEnviarLink(estado),
        pedir_informacao: true,
        encaminhar_humano: true,
        registrar_retorno: true,
      };
      resultado = {
        proposta: true, validada: validacoes[tipo] === true, tipo,
        motivo: validacoes[tipo] ? null : 'etapa_ou_contexto_incompativel',
        detalhe: String(argumentos.detalhe ?? '').slice(0, 1_000), efeitoExterno: false,
      };
      return resultado;
    }
    throw new Error(`ferramenta desconhecida: ${nome}`);
  } catch (erro) {
    erroRegistrado = erro instanceof Error ? erro.message : 'falha na ferramenta';
    resultado = { erro: erroRegistrado };
    return resultado;
  } finally {
    if (!erroRegistrado && nome !== 'consultar_visita' && !estado.acoesExecutadas.includes(nome)) {
      estado.acoesExecutadas.push(nome);
    }
    estado.ferramentas.push({
      nome, argumentos, resultado, erro: erroRegistrado, duracaoMs: Date.now() - inicio,
    });
  }
}

async function blocosDaSessao(sessao: SessaoTesteRow): Promise<{
  blocos: BlocoPrompt[];
  principal: { nome: string; versao: number } | null;
  conjunto: 'v2' | 'v3';
  conjuntoInfo: { codigo: string; versao: number } | null;
}> {
  const prompts = await inteligenciaRepo.listarPrompts();
  let blocos: BlocoPrompt[] = prompts.map((prompt) => ({
    nome: prompt.nome, escopo: prompt.escopo, conteudo: prompt.conteudo ?? '',
  }));
  let conjunto: 'v2' | 'v3' = 'v2';
  let conjuntoInfo: { codigo: string; versao: number } | null = null;
  if (sessao.conjunto_versao_id) {
    const versaoConjunto = await inteligenciaRepo.buscarConjuntoVersao(sessao.conjunto_versao_id);
    if (versaoConjunto?.blocos?.length) {
      blocos = versaoConjunto.blocos
        .filter((bloco) => bloco && typeof bloco.nome === 'string' && typeof bloco.conteudo === 'string')
        .map((bloco) => ({ nome: bloco.nome, escopo: 'conjunto_v3', conteudo: bloco.conteudo }));
      conjunto = 'v3';
      conjuntoInfo = { codigo: versaoConjunto.codigo, versao: Number(versaoConjunto.versao ?? 0) };
    }
  }
  let principal: { nome: string; versao: number } | null = null;
  if (sessao.prompt_versao_id) {
    const versao = await inteligenciaRepo.buscarVersao(sessao.prompt_versao_id);
    if (versao) {
      const indice = blocos.findIndex((bloco) => bloco.nome === versao.prompt_nome);
      const bloco = { nome: versao.prompt_nome, escopo: 'selecionado', conteudo: versao.conteudo };
      if (indice >= 0) blocos[indice] = bloco; else blocos.push(bloco);
      principal = { nome: versao.prompt_nome, versao: versao.versao };
    }
  }
  if (sessao.prompt_rascunho) {
    for (const [nome, conteudo] of Object.entries(sessao.prompt_rascunho)) {
      if (typeof conteudo !== 'string') continue;
      const indice = blocos.findIndex((bloco) => bloco.nome === nome);
      const bloco = { nome, escopo: 'rascunho', conteudo };
      if (indice >= 0) blocos[indice] = bloco; else blocos.push(bloco);
    }
  }
  return { blocos, principal, conjunto, conjuntoInfo };
}

export interface TurnoResultado {
  sessao: SessaoTesteRow;
  mensagens: MensagemTesteRow[];
  midias: Array<Record<string, unknown>>;
  avaliacao: AvaliacaoComercial;
  ferramentas: FerramentaChamada[];
  bloqueios: string[];
  correcoes: number;
  uso: UsoIA;
  respostaSegura: boolean;
  encaminhamentoHumano: boolean;
  respostasRejeitadas: Array<{ passo: number; texto: string; problemas: string[] }>;
  diagnostico: Record<string, unknown>;
}

export interface OpcoesTurno {
  /** Data civil fixa para uma conversa de homologação. */
  hoje?: string;
  provedor?: ProvedorIA;
  provedorExtracao?: ProvedorIA;
  /**
   * Teto de etapas do turno para orçamentos fechados: conta chamadas de modelo
   * (extração, resposta, retentativas e continuações) e execuções de ferramentas,
   * sem contar a pseudo-ferramenta de extração. Sem valor, não há teto local.
   */
  limiteChamadasTotais?: number;
}

export async function processarTurno(
  sessaoId: string,
  mensagem: string,
  atorId: string | null,
  opcoes: OpcoesTurno = {},
): Promise<TurnoResultado> {
  const sessao = await inteligenciaRepo.buscarSessao(sessaoId);
  if (!sessao) throw new HttpError(404, 'Sessão não encontrada', sessaoId, 'urn:maria-clara:nao-encontrado');
  if (sessao.encerrado_em) throw new HttpError(409, 'Sessão encerrada', 'Reinicie ou abra outra sessão', 'urn:maria-clara:conflito');
  if (turnosEmAndamento.has(sessaoId)) {
    throw new HttpError(409, 'Turno em andamento', 'Aguarde a resposta anterior antes de enviar outra mensagem', 'urn:maria-clara:conflito');
  }

  const parametros = await parametrosIA();
  const hoje = opcoes.hoje ?? hojeComercial();
  const historico = await inteligenciaRepo.listarMensagens(sessaoId);
  const { blocos, principal, conjunto, conjuntoInfo } = await blocosDaSessao(sessao);
  const memoriaInicial = (sessao.memoria ?? {}) as MemoriaComercial;
  const promptInicial = comporPrompt(blocos, {
    fatos: fatosDaMemoria(memoriaInicial), memoria: memoriaInicial, resumo: sessao.resumo,
    conjunto,
    contexto: {
      classificacao: { perfil: 'stone' } as never,
      intencao: { comercial: true } as never,
      estagioAtual: 'novo',
    },
  });
  const mensagensParaOrcamento = historicoParaPrompt(historico);
  const ferramentasOrcamento = selecionarFerramentas({
    perfil: 'stone', intencaoComercial: true, podeApresentarOferta: true,
  });
  const custoMaximoTurno = estimarCustoMaximoTurno({
    tokensSistema: estimarTokens(promptInicial.sistema),
    tokensMensagens: mensagensParaOrcamento.reduce((total, item) => total + estimarTokens(item.conteudo), estimarTokens(mensagem)),
    tokensFerramentas: estimarTokens(JSON.stringify(ferramentasOrcamento)),
    maxTentativas: parametros.maxTentativas,
    maxChamadasFerramenta: parametros.maxChamadas,
    chamadasExtracao: 1,
    maxTokensSaida: parametros.maxTokens,
    precos: { entradaPorMilhao: parametros.precoEntrada, entradaCachePorMilhao: parametros.precoEntradaCache, saidaPorMilhao: parametros.precoSaida },
  });
  const usoMes = await inteligenciaRepo.usoMensal(sessao.modo);
  const reservas = [...turnosEmAndamento.values()]
    .filter((reserva) => reserva.modo === sessao.modo)
    .reduce((total, reserva) => total + reserva.custo, 0);
  const limite = sessao.modo === 'simulado' ? parametros.limiteMensalSimulado : parametros.limiteMensal;
  if (!dentroDoOrcamento(usoMes.custo + reservas, custoMaximoTurno, limite)) {
    throw new HttpError(429, 'Limite mensal de IA', 'O teto estimado configurado foi atingido; ajuste o limite no painel', 'urn:maria-clara:orcamento');
  }
  turnosEmAndamento.set(sessaoId, { modo: sessao.modo, custo: custoMaximoTurno });

  try {
    const ordemCliente = await inteligenciaRepo.proximaOrdem(sessaoId);
    const mensagemSegura = mascararDadosSensiveis(mensagem.slice(0, 4_000));
    await inteligenciaRepo.inserirMensagem({ sessaoId, ordem: ordemCliente, papel: 'cliente', conteudo: mensagemSegura });

    const estado: EstadoTurno = {
      sessao,
      fatos: fatosDaMemoria(memoriaInicial) as Record<string, unknown>,
      memoria: memoriaInicial,
      avaliacao: await avaliarComercial(
        fatosDaMemoria(memoriaInicial) as FatosComerciais,
        { conjunto, hoje },
      ),
      ferramentas: [],
      autorizacoes: [],
      linksContratacao: [],
      linksCanais: [],
      contatos: [],
      produtosPermitidos: [],
      garantiaAutorizada: false,
      garantiasAutorizadas: [],
      acoesExecutadas: [],
      versoesUsadas: new Map(),
      hoje,
    };
    await recalcularAutorizacoes(estado);

    const provedor = opcoes.provedor ?? provedorDoModo(sessao.modo);
    const extrator = opcoes.provedorExtracao ?? provedor;
    const usos: UsoIA[] = [];
    const limiteTurno = opcoes.limiteChamadasTotais === undefined
      ? Number.POSITIVE_INFINITY : Math.max(1, opcoes.limiteChamadasTotais);
    const ferramentasExecutadas = () => estado.ferramentas
      .filter((ferramenta) => ferramenta.nome !== 'extrair_informacoes').length;
    const etapasDoTurno = () => usos.length + ferramentasExecutadas();
    const retentarModelo = async <T>(executar: () => Promise<T>): Promise<T> => {
      try { return await executar(); } catch (erro) {
        if (!erroTransitorioOpenAI(erro) || etapasDoTurno() + 1 >= limiteTurno) throw erro;
        usos.push({
          modelo: erro.modelo ?? sessao.modelo ?? parametros.modelo,
          tokensEntrada: erro.tokensEntrada, tokensSaida: erro.tokensSaida,
          custoEstimado: calcularCustoEstimado(erro.tokensEntrada, erro.tokensSaida,
            { entradaPorMilhao: parametros.precoEntrada, saidaPorMilhao: parametros.precoSaida }),
          chamadasFerramenta: 0, simulado: false,
        });
        await new Promise(resolve => setTimeout(resolve, 250));
        return executar();
      }
    };
    const respostas: RespostaProvedor[] = [];
    let extracaoSimulada = sessao.modo === 'simulado';
    let falha: string | null = null;
    let ultimaResposta: RespostaProvedor | null = null;
    let validacao = { valido: false, partes: [] as string[], problemas: ['nao_executado'], texto: '' };
    let correcoes = 0;
    const respostasRejeitadas: Array<{ passo: number; texto: string; problemas: string[] }> = [];
    let promptBlocos: string[] = [];
    let exemplosTreinamentoIds: string[] = [];
    let continuacao: { saidaAnterior: unknown; resultados: Array<{ chamadaId: string; nome: string; resultado: unknown }> } | null = null;

    try {
      if (!extrator.extrairFatos) {
        throw new ErroProvedorIA('EXTRACAO_INDISPONIVEL', 'O provedor selecionado não oferece extração estruturada');
      }
      const extracao = await retentarModelo(() => extrator.extrairFatos!({
        mensagem: mensagemSegura,
        memoria: estado.memoria,
        modelo: sessao.modelo ?? parametros.modelo,
        maxTokens: parametros.maxTokens,
        temperatura: 0,
      }));
      extracaoSimulada = extracao.simulado;
      usos.push({
        modelo: extracao.modelo, tokensEntrada: extracao.tokensEntrada,
        tokensEntradaCache: extracao.tokensEntradaCache ?? 0, tokensSaida: extracao.tokensSaida,
        custoEstimado: calcularCustoEstimado(extracao.tokensEntrada, extracao.tokensSaida,
          { entradaPorMilhao: parametros.precoEntrada, entradaCachePorMilhao: parametros.precoEntradaCache, saidaPorMilhao: parametros.precoSaida },
          extracao.tokensEntradaCache ?? 0),
        chamadasFerramenta: 0, simulado: extracao.simulado,
      });
      const historicoCliente = historico.filter((item) => item.papel === 'cliente').map((item) => item.conteudo);
      const inferencia = inferirComercialDaMensagem(
        mensagemSegura,
        historicoCliente,
        {
          intencao: estado.memoria.intencao ?? undefined,
          tipoCliente: estado.memoria.tipoCliente ?? undefined,
          marcaInteresse: estado.memoria.marcaInteresse ?? undefined,
          negocioEmOperacao: estado.memoria.negocioEmOperacao ?? undefined,
        },
      );
      const inferenciaV3 = inferirIntencaoV3(mensagemSegura, historicoCliente, {
        ...(estado.memoria as Record<string, unknown>),
        tipoCliente: estado.memoria.tipoCliente ?? undefined,
      });
      const ultimaFalaMaria = [...historico].reverse()
        .find((item) => item.papel === 'maria_clara')?.conteudo ?? null;
      const intencaoCompra = inferirIntencaoCompra(
        mensagemSegura,
        ultimaFalaMaria,
        estado.memoria.intencaoCompra === true,
      );
      const volumeCartao = extrairVolumeCartao(mensagemSegura);
      const fatosExtraidos = aplicarInferenciaComercial(extracao.fatos, inferencia, inferenciaV3);
      fatosExtraidos.intencaoCompra = intencaoCompra.intencaoCompra;
      fatosExtraidos.linkSolicitado = intencaoCompra.pedidoContatoOficial ? false : intencaoCompra.linkSolicitado;
      if (volumeCartao.volumeCartaoMensal !== undefined) fatosExtraidos.volumeCartaoMensal = volumeCartao.volumeCartaoMensal;
      if (volumeCartao.faturamentoTotal !== undefined) fatosExtraidos.faturamentoTotal = volumeCartao.faturamentoTotal;
      const modeloExplicito = modeloTonExplicito(mensagemSegura);
      if (modeloExplicito) fatosExtraidos.modelo = modeloExplicito === 't3 smart' ? 'T3 Smart' : modeloExplicito.toUpperCase();
      else if (estado.memoria.modelo && /\b(?:parcel|pag|credito|pix|link)\w*/.test(normalizar(mensagemSegura))) fatosExtraidos.modelo = estado.memoria.modelo;
      const mescla = mesclarMemoria(estado.memoria, fatosExtraidos);
      estado.memoria = mescla.memoria;
      estado.fatos = fatosDaMemoria(estado.memoria) as Record<string, unknown>;
      await reavaliar(estado);
      estado.ferramentas.push({
        nome: 'extrair_informacoes', argumentos: { fatos: fatosExtraidos },
        resultado: { aceitos: true, fatos: estado.fatos, alteracoes: mescla.alteracoes, avaliacao: resumoAvaliacao(estado.avaliacao) },
        erro: null, duracaoMs: 0,
      });
    } catch (erro) {
      falha = erro instanceof ErroProvedorIA ? `extracao:${erro.codigo}` : 'extracao:falha';
      if (erro instanceof ErroProvedorIA) {
        usos.push({
          modelo: erro.modelo ?? sessao.modelo ?? parametros.modelo,
          tokensEntrada: erro.tokensEntrada, tokensSaida: erro.tokensSaida,
          custoEstimado: calcularCustoEstimado(erro.tokensEntrada, erro.tokensSaida,
            { entradaPorMilhao: parametros.precoEntrada, entradaCachePorMilhao: parametros.precoEntradaCache, saidaPorMilhao: parametros.precoSaida }),
          chamadasFerramenta: 0, simulado: false,
        });
        extracaoSimulada = false;
      }
    }

    if (!falha) {
      const permitidasNoTurno = new Set<string>(
        selecionarFerramentas(contextoFerramentas(estado)).map((ferramenta) => ferramenta.name),
      );
      if (sessao.modo === 'simulado' && provedor.nome === 'simulado') {
        const planejadas: Array<{ nome: string; argumentos: Record<string, unknown> }> = [
          { nome: 'consultar_regras_comerciais', argumentos: {} },
          { nome: 'consultar_produtos', argumentos: { marca: estado.fatos.marcaInteresse ?? undefined } },
          { nome: 'consultar_ofertas_e_taxas', argumentos: {} },
        ];
        const produtoParaFerramenta = estado.fatos.modelo ?? estado.avaliacao.produtoSugerido?.nome;
        if (estado.avaliacao.conjunto === 'v3' && estado.avaliacao.permissoesV3.precoPublico
          && produtoParaFerramenta) {
          planejadas.push({ nome: 'consultar_preco_publico', argumentos: { produto: produtoParaFerramenta } });
        }
        if (estado.avaliacao.conjunto === 'v3' && estado.avaliacao.permissoesV3.link
          && estado.avaliacao.contextoV3.fluxo === 'ton_convencional' && produtoParaFerramenta) {
          planejadas.push({
            nome: 'obter_link_ton',
            argumentos: { produto: produtoParaFerramenta, meio: 'pix', fluxo: 'ton_convencional' },
          });
        }
        if (estado.fatos.cidade) planejadas.push({ nome: 'consultar_canais_oficiais', argumentos: { marca: estado.fatos.marcaInteresse ?? 'stone' } });
        if (/\b(telefone|numero|0800|whatsapp|contato|suporte|central)\b/i.test(normalizar(mensagemSegura))) {
          planejadas.push({
            nome: 'consultar_canais_oficiais',
            argumentos: {
              marca: estado.avaliacao.classificacao.perfil === 'ton' || estado.avaliacao.classificacao.perfil === 'stone'
                ? estado.avaliacao.classificacao.perfil
                : estado.fatos.marcaInteresse ?? undefined,
            },
          });
        }
        const restantes = Math.max(0, parametros.maxChamadas - estado.ferramentas.length);
        for (const planejada of planejadas.filter((item) => permitidasNoTurno.has(item.nome)).slice(0, restantes)) {
          await executarFerramenta(planejada.nome, planejada.argumentos, estado);
        }
      }

      const marcaParaTreinamento = estado.avaliacao.classificacao.perfil === 'ton'
        || estado.avaliacao.classificacao.perfil === 'stone'
        ? estado.avaliacao.classificacao.perfil
        : (estado.fatos.marcaInteresse === 'ton' || estado.fatos.marcaInteresse === 'stone'
          ? estado.fatos.marcaInteresse : 'geral');
      const exemplosAprovados = await treinamentoRepo.buscarRelevantes({
        mensagemCliente: mensagemSegura,
        marca: marcaParaTreinamento,
        fluxo: estado.avaliacao.conjunto === 'v3' ? estado.avaliacao.contextoV3.fluxo : 'geral',
        limite: 3,
      });
      const exemplosTreinamentoPrompt: ExemploTreinamentoPrompt[] = exemplosAprovados.map((ex) => ({
        id: ex.id,
        categoria: ex.categoria,
        mensagemCliente: ex.mensagem_cliente,
        respostaDesejada: ex.resposta_desejada,
        explicacao: ex.explicacao,
      }));
      exemplosTreinamentoIds = exemplosAprovados.map((ex) => ex.id);

      const proximaAlternativa = estado.avaliacao.contextoV3.fluxo === 'ton_convencional'
        && estado.avaliacao.permissoesV3.podeRecomendar ? alternativaEconomica(historico, mensagemSegura) : null;
      const restricoesExtras = [
        ...restricoesDoTurno(estado),
        'não repita literalmente uma resposta anterior; avance no assunto e responda diretamente à última pergunta',
        'quando consultar produto com mídia oficial disponível e o cliente pedir foto, diga que a imagem está disponível; não declare que falta foto',
        ...(estado.fatos.modelo ? [`modelo atualmente informado pelo cliente: ${String(estado.fatos.modelo)}. preserve o modelo em perguntas de parcelamento ou pagamento, a menos que ele peça explicitamente outra opção.`] : []),
        'não chame um canal Stone de Ton ou vice-versa; use a marca e finalidade do cadastro',
        ...(proximaAlternativa ? [`objeção de preço persistente: a próxima alternativa é ${proximaAlternativa}. consulte o catálogo e a condição vigente antes de indicar; se indisponível, consulte o próximo modelo autorizado. não reinicie a Smart nem invente preços.`] : []),
      ];
      if (proximaAlternativa && estado.avaliacao.permissoesV3.precoPublico && permitidasNoTurno.has('consultar_preco_publico')
        && etapasDoTurno() + 1 < limiteTurno && estado.ferramentas.length < parametros.maxChamadas) {
        await executarFerramenta('consultar_preco_publico', { produto: proximaAlternativa }, estado);
      }
      // Fechamento convencional: o backend consulta e entrega a URL, sem pedir
      // ao modelo para copiar uma sequência longa ou potencialmente truncada.
      let respostaDeterministica: string | null = null;
      const anterior = [...historico].reverse().find(m => m.papel === 'maria_clara')?.conteudo ?? null;
      const tonConvencional = estado.avaliacao.contextoV3.fluxo === 'ton_convencional'
        && estado.avaliacao.classificacao.perfil === 'ton';
      if (provedor.nome !== 'simulado' && tonConvencional && podeEnviarLink(estado)
        && pedidoLinkAtual(mensagemSegura, anterior)
        && !perguntaSobreIdentidade(mensagemSegura)) {
        const meio = meioTonExplicito(mensagemSegura, Boolean(anterior && /pix.*cart|cart.*pix/i.test(anterior)))
          ?? [...historico].reverse().filter(m => m.papel === 'cliente').map(m => meioTonExplicito(m.conteudo)).find(Boolean);
        const modelo = modeloTonExplicito(mensagemSegura) ?? (typeof estado.fatos.modelo === 'string' ? estado.fatos.modelo : null);
        if (!meio) respostaDeterministica = 'você prefere pagar no pix ou no cartão?';
        else if (modelo && etapasDoTurno() < limiteTurno && ferramentasExecutadas() < parametros.maxChamadas && permitidasNoTurno.has('obter_link_ton')) {
          const retorno = await executarFerramenta('obter_link_ton', { produto: modelo, meio, fluxo: 'ton_convencional' }, estado) as Record<string, unknown>;
          const esperado = normalizar(modelo).replace(/[_-]+/g, ' ');
          const recebido = normalizar(String(retorno.codigo ?? '')).replace(/[_-]+/g, ' ');
          respostaDeterministica = typeof retorno.url === 'string' && retorno.meio === meio && recebido === esperado
            && !retorno.erro
            ? `aqui está o link oficial para contratar a ${esperado} no ${meio === 'pix' ? 'pix' : 'cartão'}:\n\n${retorno.url}`
            : 'não consegui confirmar um link oficial para essa condição agora. posso verificar outra forma de pagamento?';
        }
      }
      if (!respostaDeterministica && provedor.nome !== 'simulado' && tonConvencional && podeApresentarOferta(estado)
        && permitidasNoTurno.has('consultar_ofertas_e_taxas')) {
        // Recupera pergunta imediatamente anterior se o turno atual apenas
        // respondeu à qualificação, mas não reabre taxas em toda conversa.
        let modalidades = modalidadesTaxaSolicitadas(mensagemSegura);
        if (!modalidades.length && (!anterior || !/%/.test(anterior))
          && /faturamento|vendas|cartao|cidade/.test(normalizar(anterior ?? ''))
          && !/link|comprar|fechar/.test(normalizar(mensagemSegura))) {
          modalidades = modalidadesTaxaSolicitadas([...historico].reverse().find(m => m.papel === 'cliente')?.conteudo ?? '');
        }
        const perguntaTaxasOriginal = modalidadesTaxaSolicitadas(mensagemSegura).length ? mensagemSegura : ([...historico].reverse().find(m => m.papel === 'cliente')?.conteudo ?? mensagemSegura);
        const t = normalizar(perguntaTaxasOriginal);
        const bandeira = /\b(elo|amex)\b/.test(t) ? 'elo_amex' : 'visa_mastercard';
        const linhasTaxas: string[] = [];
        const faltantes: string[] = [];
        const respondidas = new Set<string>();
        const nomesModalidades: Record<string, string> = { debito: 'débito', credito_a_vista: 'crédito à vista', credito_parcelado: 'crédito parcelado', pix: 'pix' };
        for (const modalidade of modalidades) {
          if (etapasDoTurno() + 1 >= limiteTurno || ferramentasExecutadas() >= parametros.maxChamadas) break;
          const numeroParcelas = /\b(\d{1,2})\s*(?:x|parcelas)\b/.exec(t);
          const parcelas = modalidade === 'credito_parcelado' && numeroParcelas ? Number(numeroParcelas[1]) : undefined;
          const prazo = /na hora/.test(t) ? 'na_hora' : /(?:um|1) dia util|d\+1/.test(t) ? 'um_dia_util' : undefined;
          const r = await executarFerramenta('consultar_ofertas_e_taxas', { modalidade, bandeira, somenteTaxas: true, parcelas, prazo }, estado) as { taxas?: Array<Record<string, unknown>> };
          const taxas = (r.taxas ?? []).filter(taxa => taxa.modalidade === modalidade && taxa.bandeira === bandeira);
          // Se o cliente não especificou parcelas, não invente o número: deixe
          // a IA perguntar em vez de apresentar um parcelamento arbitrário.
          if (modalidade === 'credito_parcelado' && parcelas === undefined) continue;
          if (!taxas.length) { faltantes.push(nomesModalidades[modalidade]!); respondidas.add(modalidade); }
          for (const taxa of taxas.slice(0, 4)) {
            const linha = formatarTaxaTon(taxa);
            if (linha && validarSaidaIA(linha, { autorizacoes: estado.autorizacoes, marcaAtendimento: 'ton', podeApresentarOferta: true }).valido) { linhasTaxas.push(linha); respondidas.add(modalidade); }
          }
        }
        if (linhasTaxas.length && !modalidades.includes('credito_parcelado') && modalidades.every(m => respondidas.has(m))) {
          respostaDeterministica = ['estas são as taxas ton cadastradas para o seu perfil:', ...linhasTaxas,
            ...(faltantes.length ? ['não consegui confirmar a condição de ' + faltantes.join(' e ') + ' agora.'] : []),
            'as condições dependem do período e do prazo de recebimento.'].join(';\n');
          // Cada linha foi validada contra sua autorização, mantendo separação
          // das modalidades; a validação final também verifica o texto inteiro.
        }
        if (modalidades.length) restricoesExtras.push('cliente pediu taxas Ton: use as consultas já realizadas, identifique modalidade, período, bandeira e prazo de recebimento retornados; apresente as taxas disponíveis e não pergunte cidade. se faltar informação, seja específico; não redirecione à Stone.');
      }
      const maxPassos = Math.max(1, parametros.maxTentativas) + Math.max(0, parametros.maxChamadas) + 2;
      for (let passo = 0; passo < maxPassos; passo += 1) {
        if (respostaDeterministica !== null) {
          validacao = validarSaidaIA(respostaDeterministica, { maxMensagens: parametros.maxMensagens,
            maxCaracteres: parametros.maxCaracteres, autorizacoes: estado.autorizacoes, linksContratacao: estado.linksContratacao,
            podeEnviarLinkContratacao: podeEnviarLink(estado), marcaAtendimento: 'ton',
            podeApresentarOferta: podeApresentarOferta(estado), produtosPermitidos: estado.produtosPermitidos });
          if (validacao.valido) break;
          respostaDeterministica = null;
        }
        if (etapasDoTurno() >= limiteTurno) {
          falha = 'limite_chamadas_turno';
          break;
        }
        const prompt = comporPrompt(blocos, {
          fatos: estado.fatos as never,
          contexto: resumoAvaliacao(estado.avaliacao) as never,
          memoria: estado.memoria,
          resumo: sessao.resumo,
          ferramentas: ferramentasParaPrompt(estado.ferramentas),
          objecao: detectarObjecao(mensagemSegura),
          objecaoV3: detectarObjecaoV3(mensagemSegura),
          niveisPermissao: niveisPermissaoDaAvaliacao(estado.avaliacao),
          conjunto,
          contextoV3: estado.avaliacao.contextoV3,
          permissoesV3: estado.avaliacao.permissoesV3,
          exemplosTreinamento: exemplosTreinamentoPrompt,
        }, restricoesExtras);
        promptBlocos = prompt.blocos;
        const ferramentasDoTurno = selecionarFerramentas(contextoFerramentas(estado));
        let resposta: RespostaProvedor;
        try {
          resposta = await retentarModelo(() => provedor.responder({
            sistema: prompt.sistema,
            mensagens: [...mensagensParaOrcamento, { papel: 'cliente', conteudo: mensagemSegura }],
            ferramentas: ferramentasDoTurno,
            modelo: sessao.modelo ?? parametros.modelo,
            temperatura: parametros.temperatura,
            maxTokens: parametros.maxTokens,
            correcao: correcoes > 0
              ? `${validacao.problemas.join(', ')}; ${orientacaoCorrecao(validacao.problemas)}`
              : null,
            continuacao,
          }));
        } catch (erro) {
          falha = erro instanceof ErroProvedorIA ? `provedor:${erro.codigo}` : 'provedor:falha';
          if (erro instanceof ErroProvedorIA) {
            usos.push({
              modelo: erro.modelo ?? sessao.modelo ?? parametros.modelo,
              tokensEntrada: erro.tokensEntrada, tokensSaida: erro.tokensSaida,
              custoEstimado: calcularCustoEstimado(erro.tokensEntrada, erro.tokensSaida,
                { entradaPorMilhao: parametros.precoEntrada, entradaCachePorMilhao: parametros.precoEntradaCache, saidaPorMilhao: parametros.precoSaida }),
              chamadasFerramenta: 0, simulado: false,
            });
            extracaoSimulada = false;
          }
          break;
        }
        respostas.push(resposta);
        ultimaResposta = resposta;
        extracaoSimulada = extracaoSimulada && resposta.simulado;
        usos.push({
          modelo: resposta.modelo, tokensEntrada: resposta.tokensEntrada,
          tokensEntradaCache: resposta.tokensEntradaCache ?? 0, tokensSaida: resposta.tokensSaida,
          custoEstimado: calcularCustoEstimado(resposta.tokensEntrada, resposta.tokensSaida,
            { entradaPorMilhao: parametros.precoEntrada, entradaCachePorMilhao: parametros.precoEntradaCache, saidaPorMilhao: parametros.precoSaida },
            resposta.tokensEntradaCache ?? 0),
          chamadasFerramenta: 0, simulado: resposta.simulado,
        });

        if (resposta.ferramentas.length > 0) {
          let limiteFerramenta = false;
          for (const ferramenta of resposta.ferramentas) {
            if (etapasDoTurno() >= limiteTurno) {
              limiteFerramenta = true;
              break;
            }
            if (estado.ferramentas.length >= parametros.maxChamadas) {
              ferramenta.erro = 'limite_de_chamadas_por_turno';
              estado.ferramentas.push(ferramenta);
              continue;
            }
            ferramenta.resultado = await executarFerramenta(ferramenta.nome, ferramenta.argumentos, estado);
            const registro = estado.ferramentas[estado.ferramentas.length - 1];
            if (registro) registro.resultado = ferramenta.resultado;
          }
          if (limiteFerramenta) {
            falha = 'limite_chamadas_turno';
            break;
          }
          continuacao = {
            saidaAnterior: resposta.bruto,
            resultados: resposta.ferramentas
              .filter((ferramenta) => ferramenta.chamadaId)
              .map((ferramenta) => ({ chamadaId: ferramenta.chamadaId!, nome: ferramenta.nome, resultado: ferramenta.resultado })),
          };
          continue;
        }

        validacao = validarSaidaIA(resposta.texto, {
          maxMensagens: parametros.maxMensagens,
          maxCaracteres: parametros.maxCaracteres,
          autorizacoes: estado.autorizacoes,
          linksContratacao: estado.linksContratacao,
          linksCanais: estado.linksCanais,
          contatos: estado.contatos,
          podeEnviarLinkContratacao: podeEnviarLink(estado),
          marcaAtendimento: estado.avaliacao.classificacao.perfil === 'ton' || estado.avaliacao.classificacao.perfil === 'stone'
            ? estado.avaliacao.classificacao.perfil : null,
          podeApresentarOferta: podeApresentarOferta(estado),
          podeRecomendar: estado.avaliacao.conjunto === 'v3'
            ? estado.avaliacao.permissoesV3.podeRecomendar
            : podeApresentarOferta(estado),
          produtosPermitidos: estado.produtosPermitidos,
          garantiaAutorizada: estado.garantiaAutorizada,
          garantiasAutorizadas: estado.garantiasAutorizadas,
          acoesExecutadas: estado.acoesExecutadas,
          perguntaIdentidade: perguntaSobreIdentidade(mensagemSegura),
        });
        if (sessao.modo === 'openai' && validacao.valido && historico.some(m => m.papel === 'maria_clara' && normalizar(m.conteudo).trim() === normalizar(validacao.texto).trim())
          && !historico.some(m => m.papel === 'cliente' && normalizar(m.conteudo).trim() === normalizar(mensagemSegura).trim())) {
          validacao = { ...validacao, valido: false, problemas: ['resposta_repetida'] };
        }
        if (validacao.valido) break;
        respostasRejeitadas.push({
          passo: correcoes + 1,
          texto: mascararDadosSensiveis(resposta.texto).replace(/\s+/g, ' ').trim().slice(0, 600),
          problemas: [...validacao.problemas],
        });
        correcoes += 1;
        if (correcoes >= Math.max(1, parametros.maxTentativas)) break;
      }
    }

    const uso = somarUso(usos);
    uso.chamadasFerramenta = ferramentasExecutadas();
    uso.chamadasModelo = usos.length;
    uso.simulado = extracaoSimulada;
    const exigeHumano = Boolean(falha) || validacao.problemas.some((motivo) => MOTIVOS_ENCAMINHAMENTO.has(motivo));
    const textoFallback = exigeHumano ? respostaSegura() : RESPOSTA_COMERCIAL_SEGURA;
    let textoFinal = !falha && validacao.valido ? validacao.texto : textoFallback;
    let partes = !falha && validacao.valido ? validacao.partes : [textoFallback];
    const produtosConsultados = estado.ferramentas
      .filter((ferramenta) => ferramenta.nome === 'consultar_produtos')
      .flatMap((ferramenta) => {
        const bruto = ferramenta.resultado as { produtos?: Array<Record<string, unknown>> } | null;
        return Array.isArray(bruto?.produtos) ? bruto!.produtos : [];
      });
    const pediuMidia = /\b(foto|imagem|como e|me mostra|mostrar)\b/.test(normalizar(mensagemSegura));
    const produtoCitado = produtosConsultados.find((produto) =>
      typeof produto.nome === 'string' && normalizar(textoFinal).includes(normalizar(produto.nome)))
      ?? (pediuMidia ? produtosConsultados.find((produto) => Array.isArray(produto.midias)
        && (produto.midias as unknown[]).some(m => (m as Record<string,unknown>).oficial === true)) : undefined);
    const urlsAnteriores = new Set(historico.flatMap(m => Array.isArray(m.midias) ? m.midias as Array<{url?:string}> : []).map(m => m.url));
    const midias = [...new Map(
      ((produtoCitado?.midias as Array<Record<string, unknown>> | undefined) ?? [])
        .filter((midia) => typeof midia.url === 'string' && midia.url && midia.oficial === true && (pediuMidia || !urlsAnteriores.has(String(midia.url))))
        .map((midia) => [String(midia.url), midia]),
    ).values()].slice(0, 3);
    if (pediuMidia && midias.length && produtoCitado && !falha && (!validacao.valido || textoContradizMidia(textoFinal))) {
      const nomeProduto = normalizar(String(produtoCitado.nome ?? 'modelo'));
      textoFinal = `essa é a foto oficial da ${nomeProduto}. posso te explicar as características dela.`;
      partes = [textoFinal];
    } else if (historico.some(m => m.papel === 'maria_clara' && m.conteudo === textoFinal) && !validacao.valido && !exigeHumano) {
      textoFinal = 'ainda não consegui confirmar essa informação com segurança. me conta qual detalhe você quer esclarecer primeiro?';
      partes = [textoFinal];
    }
    const bloqueios = falha ? [falha] : (validacao.valido ? [] : validacao.problemas);
    const versoesComerciais = [...estado.versoesUsadas.values()];
    const diagnostico = {
      fatos: estado.fatos,
      avaliacao: resumoAvaliacao(estado.avaliacao),
      contexto: estado.avaliacao.contextoIA,
      prompt: {
        blocos: promptBlocos,
        principal: principal ? `${principal.nome} v${principal.versao}` : 'ativo',
        conjunto,
        conjuntoVersao: conjuntoInfo ? `${conjuntoInfo.codigo} v${conjuntoInfo.versao}` : null,
      },
      versoesComerciais,
      exemplosTreinamentoIds,
      contextoV3: estado.avaliacao.conjunto === 'v3' ? estado.avaliacao.contextoV3 : null,
      restricoes: estado.avaliacao.conjunto === 'v3'
        ? restricoesV3DoTurno(estado) : estado.avaliacao.contextoIA.restricoes,
      permissoes: {
        niveis: niveisPermissaoDaAvaliacao(estado.avaliacao),
        podeApresentarOferta: podeApresentarOferta(estado),
        podeEnviarLink: podeEnviarLink(estado),
        produtosPermitidos: estado.produtosPermitidos,
        v3: estado.avaliacao.permissoesV3,
      },
      ferramentas: estado.ferramentas,
      bloqueios,
      respostasRejeitadas,
      correcoes,
      uso: { ...uso },
      respostaSegura: Boolean(falha) || !validacao.valido,
      encaminhamentoHumano: exigeHumano,
    };

    const ordemResposta = await inteligenciaRepo.proximaOrdem(sessaoId);
    await inteligenciaRepo.inserirMensagem({
      sessaoId, ordem: ordemResposta, papel: 'maria_clara', conteudo: textoFinal, partes, midias,
      ferramentas: estado.ferramentas, bloqueios, correcoes, tokensEntrada: uso.tokensEntrada,
      tokensSaida: uso.tokensSaida, custoEstimado: uso.custoEstimado,
      modelo: ultimaResposta?.modelo ?? (usos[0]?.modelo ?? null), simulado: uso.simulado,
      diagnostico,
    });

    const resumo = resumirConversa([
      ...mensagensParaOrcamento,
      { papel: 'cliente', conteudo: mensagemSegura },
      { papel: 'maria_clara', conteudo: textoFinal },
    ], sessao.resumo);
    await inteligenciaRepo.atualizarSessao(sessaoId, {
      memoria: estado.memoria as Record<string, unknown>, resumo,
      tokensEntrada: Number(sessao.tokens_entrada) + uso.tokensEntrada,
      tokensSaida: Number(sessao.tokens_saida) + uso.tokensSaida,
      custoEstimado: Number(sessao.custo_estimado) + uso.custoEstimado,
      modelo: ultimaResposta?.modelo ?? sessao.modelo,
    });
    await inteligenciaRepo.inserirMensagem({
      sessaoId, ordem: await inteligenciaRepo.proximaOrdem(sessaoId), papel: 'sistema',
      conteudo: `avaliação: ${estado.avaliacao.classificacao.perfil}; território: ${estado.avaliacao.territorio?.resultado ?? 'desconhecido'}; conjunto: ${conjuntoInfo ? `${conjuntoInfo.codigo} v${conjuntoInfo.versao}` : 'v2'}; fluxo: ${estado.avaliacao.contextoV3.fluxo}; prompt: ${principal ? `${principal.nome} v${principal.versao}` : 'ativo'}; custo: ${uso.custoEstimado.toFixed(6)}`,
      partes: [], ferramentas: [], bloqueios: [], simulado: uso.simulado,
    });
    try {
      await agendarFollowupComercial(estado);
    } catch {
      // O follow-up é acessório: uma falha de agenda não invalida a resposta.
    }

    const atualizada = await inteligenciaRepo.buscarSessao(sessaoId);
    const mensagens = await inteligenciaRepo.listarMensagens(sessaoId);
    return {
      sessao: atualizada!, mensagens, midias, avaliacao: estado.avaliacao, ferramentas: estado.ferramentas,
      bloqueios, correcoes, uso, respostaSegura: Boolean(falha) || !validacao.valido,
      encaminhamentoHumano: exigeHumano, respostasRejeitadas, diagnostico,
    };
  } finally {
    turnosEmAndamento.delete(sessaoId);
  }
}

export function validarRascunho(valor: unknown): Record<string, string> | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== 'object' || Array.isArray(valor)) {
    throw new HttpError(422, 'Rascunho inválido', 'Envie um objeto com blocos de texto', 'urn:maria-clara:validacao');
  }
  const permitidos = new Set([
    'identidade', 'comunicacao', 'ton', 'stone', 'tecnicas', 'objecoes',
    'inteligencia_comercial', 'ton_convencional', 'ton_pronta_entrega', 'negociacao',
  ]);
  const resultado: Record<string, string> = {};
  for (const [chave, conteudo] of Object.entries(valor as Record<string, unknown>)) {
    if (!permitidos.has(chave) || typeof conteudo !== 'string' || conteudo.length > 8_000) {
      throw new HttpError(422, 'Rascunho inválido', `Bloco inválido: ${chave}`, 'urn:maria-clara:validacao');
    }
    resultado[chave] = conteudo;
  }
  return resultado;
}
