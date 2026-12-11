import {
  agendaFollowup,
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
  comercialRepo,
  configuracoesRepo,
  cuponsRepo,
  faixasRepo,
  inteligenciaRepo,
  ofertasRepo,
  pedidosRepo,
  produtosRepo,
  taxasRepo,
  v3Repo,
  type MensagemTesteRow,
  type SessaoTesteRow,
} from '@maria-clara/db';
import { config } from '../config';
import { HttpError } from '../errors';
import { avaliarComercial, type AvaliacaoComercial, type FatosComerciais } from '../comercial/servico';
import { ProvedorOpenAI } from './provedor-openai';
import { ProvedorSimulado } from './provedor-simulado';
import { produtoDoTermo } from '../produto-util';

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

function dataISO(valor: string | Date | null | undefined): string | null {
  if (!valor) return null;
  if (valor instanceof Date) {
    const mes = String(valor.getMonth() + 1).padStart(2, '0');
    const dia = String(valor.getDate()).padStart(2, '0');
    return `${valor.getFullYear()}-${mes}-${dia}`;
  }
  return String(valor).slice(0, 10);
}

function dataValida(inicio: string | Date | null | undefined, fim: string | Date | null | undefined, hoje: string): boolean {
  const inicioISO = dataISO(inicio);
  const fimISO = dataISO(fim);
  if (inicioISO && inicioISO > hoje) return false;
  if (fimISO && fimISO < hoje) return false;
  return true;
}

function ofertaVigente(oferta: { estado: string; ativo: boolean; vigencia_inicio: string | null; vigencia_fim: string | null }, hoje: string): boolean {
  return oferta.estado === 'publicado' && oferta.ativo && dataValida(oferta.vigencia_inicio, oferta.vigencia_fim, hoje);
}

function taxaVigente(taxa: { estado: string; ativo: boolean; vigencia_inicio: string; vigencia_fim: string | null; promocao_inicio: string | null; promocao_fim: string | null }, hoje: string): boolean {
  return taxa.estado === 'publicado' && taxa.ativo
    && dataValida(taxa.vigencia_inicio, taxa.vigencia_fim, hoje)
    && dataValida(taxa.promocao_inicio, taxa.promocao_fim, hoje);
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
  const [produtos, ofertas, taxas, canais, cupons, faixas, condicoes] = await Promise.all([
    produtosRepo.listar(false), ofertasRepo.listar(), taxasRepo.listar(),
    comercialRepo.listarCanaisOficiais(), cuponsRepo.listar(), faixasRepo.listar(),
    estado.avaliacao.conjunto === 'v3'
      ? v3Repo.listarCondicoesVigentes(estado.hoje) : Promise.resolve([]),
  ]);
  const perfil = estado.avaliacao.classificacao.perfil;
  const marcaAtendimento = perfil === 'ton' || perfil === 'stone' ? perfil : null;
  const autorizacoes: AutorizacaoComercial[] = [];
  const linksContratacao: LinkAutorizado[] = [];
  const linksCanais: LinkAutorizado[] = [];
  const contatos: ContatoAutorizado[] = [];
  const produtosPermitidos: Array<{ nome: string; marca: 'ton' | 'stone' | null }> = [];
  const mapaProdutos = new Map(produtos.map((produto) => [produto.id, produto]));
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
  }

  if (estado.avaliacao.conjunto === 'v3') {
    for (const condicao of condicoes) {
      if (!condicao.produto_id) continue;
      if (condicao.codigo !== estado.avaliacao.contextoV3.fluxo) continue;
      if (!podeOfertar && !estado.avaliacao.permissoesV3.precoPublico) continue;
      const produto = mapaProdutos.get(condicao.produto_id);
      if (!produto || !produto.ativo || produto.marca !== 'ton') continue;
      if (condicao.valor_tabela === null) continue;
      const calculo = calcularOferta(condicao.valor_tabela, condicao.desconto_percentual);
      const contexto = { marca: 'ton' as const, produto: produto.nome };
      autorizacoes.push(
        { id: `condicao:${condicao.id}:tabela`, tipo: 'oferta', token: String(Number(calculo.valorTabela)), contexto },
        { id: `condicao:${condicao.id}:desconto`, tipo: 'oferta', token: `${Number(calculo.descontoPercentual)}%`, contexto },
        { id: `condicao:${condicao.id}:valorDesconto`, tipo: 'oferta', token: String(Number(calculo.valorDesconto)), contexto },
        { id: `condicao:${condicao.id}:final`, tipo: 'oferta', token: String(Number(calculo.valorFinal)), contexto },
        { id: `condicao:${condicao.id}:parcelas`, tipo: 'oferta', token: `${condicao.parcelas_max}x`, contexto },
      );
      for (let numero = 1; numero <= (condicao.parcelas_max ?? 12); numero += 1) {
        const parcela = calcularParcelamento(calculo.valorFinal, numero, condicao.juros_percentual);
        autorizacoes.push(
          { id: `condicao:${condicao.id}:${numero}x:parcela`, tipo: 'oferta', token: String(Number(parcela.valorParcela)), contexto },
          { id: `condicao:${condicao.id}:${numero}x:total`, tipo: 'oferta', token: String(Number(parcela.valorTotal)), contexto },
          { id: `condicao:${condicao.id}:${numero}x`, tipo: 'oferta', token: `${numero}x`, contexto },
        );
      }
      if (linkLiberado) {
        const url = condicao.link_contratacao ?? condicao.link_cartao;
        if (url) linksContratacao.push({ url, tipo: 'contratacao', marca: 'ton' });
      }
    }
  }

  for (const oferta of estado.avaliacao.conjunto === 'v3' ? [] : ofertas) {
    if (!podeOfertar) continue;
    if (!ofertaVigente(oferta, estado.hoje)) continue;
    const produto = mapaProdutos.get(oferta.produto_id);
    const contexto = {
      marca: marcaDoProduto(produto?.marca),
      produto: produto ? `${produto.nome} ${produto.codigo}` : null,
    };
    if (marcaAtendimento && contexto.marca !== marcaAtendimento) continue;
    if (contexto.produto && contexto.marca) {
      const chave = `${contexto.marca}:${contexto.produto}`;
      if (!produtosPermitidos.some((item) => `${item.marca}:${item.nome}` === chave)) {
        produtosPermitidos.push({ nome: contexto.produto, marca: contexto.marca });
      }
    }
    autorizacoes.push(
      { id: `oferta:${oferta.id}:final`, tipo: 'oferta', token: String(Number(oferta.valor_final)), contexto },
      { id: `oferta:${oferta.id}:tabela`, tipo: 'oferta', token: String(Number(oferta.valor_tabela)), contexto },
      { id: `oferta:${oferta.id}:parcelas`, tipo: 'oferta', token: `${oferta.parcelas_max}x`, contexto },
    );
    if (oferta.cupom) autorizacoes.push({ id: `oferta:${oferta.id}:cupom`, tipo: 'cupom', token: oferta.cupom, contexto });
    if (linkLiberado && oferta.link_contratacao && contexto.marca) {
      linksContratacao.push({ url: oferta.link_contratacao, tipo: 'contratacao', marca: contexto.marca });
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
    if (cupom.estado !== 'publicado' || !dataValida(cupom.vigencia_inicio, cupom.vigencia_fim, estado.hoje)) continue;
    const oferta = ofertas.find((item) => item.id === cupom.oferta_id);
    const produto = oferta ? mapaProdutos.get(oferta.produto_id) : null;
    const contexto = {
      marca: marcaDoProduto(produto?.marca),
      produto: produto ? `${produto.nome} ${produto.codigo}` : null,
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
    restricoes.push('não informe preço, desconto, taxa ou condição comercial neste turno');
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

function historicoParaPrompt(historico: MensagemTesteRow[]): MensagemIA[] {
  return historico
    .filter((item) => item.papel !== 'sistema')
    .slice(-8)
    .map((item) => ({
      papel: item.papel as 'cliente' | 'maria_clara',
      conteudo: item.conteudo.replace(/\s+/g, ' ').trim().slice(0, 700),
    }));
}

function ferramentasParaPrompt(ferramentas: FerramentaChamada[]): Array<{ nome: string; erro: string | null; resultado: string }> {
  // O orçamento de contexto precisa comportar o preço, a condição e os canais
  // consultados no mesmo turno. Quatro resultados curtos não bastavam.
  return ferramentas.slice(-8).map((ferramenta) => ({
    nome: ferramenta.nome,
    erro: ferramenta.erro ?? null,
    resultado: JSON.stringify(ferramenta.resultado ?? null).slice(0,
      ferramenta.nome === 'consultar_preco_publico' ? 6_000 : 1_800),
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
        if (!midia.oficial) continue;
        const lista = midiasPorProduto.get(midia.produto_id) ?? [];
        lista.push({
          id: midia.id, tipo: midia.tipo, url: midia.url ?? midia.caminho,
          textoAlt: midia.texto_alt, ordem: midia.ordem,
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
          descricao: produto.descricao, caracteristicas: produto.caracteristicas, beneficios: produto.beneficios,
          midias: (midiasPorProduto.get(produto.id) ?? []).slice(0, 3),
        }));
      resultado = {
        produtos: resultado,
        nivel: 'informacao_geral',
        aviso: 'use apenas para explicar características e benefícios; preços, taxas e links exigem elegibilidade',
      };
      return resultado;
    }
    if (nome === 'consultar_preco_publico') {
      if (estado.avaliacao.conjunto !== 'v3' || !estado.avaliacao.permissoesV3.precoPublico) {
        throw new Error('preço público não autorizado para o fluxo atual');
      }
      const produtos = await produtosRepo.listar(false);
      const termo = argumentos.produto ?? argumentos.modelo
        ?? estado.avaliacao.produtoSugerido?.nome;
      const produto = produtoDoTermo(produtos, termo)
        ?? produtoDoTermo(produtos, estado.avaliacao.produtoSugerido?.nome);
      if (!produto || produto.marca !== 'ton' || !produto.ativo) throw new Error('modelo Ton não encontrado');
      const condicao = await v3Repo.buscarCondicaoFluxo('ton_convencional', estado.hoje, produto.id);
      if (!condicao || condicao.valor_tabela === null) {
        resultado = {
          produto: produto.nome, codigo: produto.codigo, disponivel: false,
          motivo: 'condicao_v3_nao_publicada',
          aviso: 'não há condição V3 publicada para este modelo; não invente valor nem reaproveite preço de outro modelo',
        };
        return resultado;
      }
      const valorTabela = Number(condicao.valor_tabela);
      const oferta = calcularOferta(valorTabela, condicao.desconto_percentual);
      const ofertaAutorizada = podeApresentarOferta(estado);
      const parcelasMax = condicao.parcelas_max ?? 12;
      const parcelasDisponiveis = Array.from({ length: parcelasMax }, (_, indice) =>
        calcularParcelamento(oferta.valorFinal, indice + 1, condicao.juros_percentual));
      resultado = {
        produto: produto.nome, codigo: produto.codigo, valorTabela,
        ...(ofertaAutorizada ? {
          descontoPercentual: Number(condicao.desconto_percentual),
          valorDesconto: Number(oferta.valorDesconto),
          valorFinal: Number(oferta.valorFinal),
        } : {}),
        parcelasMax,
        jurosPercentual: Number(condicao.juros_percentual),
        parcelasDisponiveis: ofertaAutorizada ? parcelasDisponiveis : [],
        linkDisponivel: Boolean(podeEnviarLink(estado)
          && (condicao.link_contratacao || condicao.link_cartao)),
        fonte: `condicao_v3:${condicao.id}:v${condicao.versao}`,
        simulacao: condicao.simulacao,
        aviso: ofertaAutorizada
          ? 'condição V3 autorizada; apresente somente os valores retornados e confirme o meio de pagamento'
          : 'preço de tabela; a oferta ainda não foi autorizada neste contexto',
      };
      return resultado;
    }
    if (nome === 'verificar_estoque') {
      if (estado.avaliacao.conjunto !== 'v3' || estado.avaliacao.contextoV3.fluxo !== 'ton_pronta_entrega') {
        throw new Error('estoque local só se aplica à pronta entrega autorizada');
      }
      const produtos = await produtosRepo.listar(false);
      const produto = produtoDoTermo(produtos, argumentos.produto);
      if (!produto || produto.codigo !== 't3_smart') throw new Error('pronta entrega disponível somente para T3 Smart');
      const condicao = await v3Repo.buscarCondicaoFluxo('ton_pronta_entrega', estado.hoje, produto.id);
      const estoque = await v3Repo.obterEstoque(produto.id);
      const solicitado = Number.isInteger(argumentos.quantidade) ? Number(argumentos.quantidade) : 1;
      resultado = {
        produto: produto.nome, disponivel: Boolean(condicao && estoque.disponivel >= solicitado),
        quantidadeDisponivel: estoque.disponivel, condicaoId: condicao?.id ?? null,
        simulacao: condicao?.simulacao ?? true,
        aviso: condicao ? 'estoque local confirmado para pronta entrega' : 'sem condição publicada de pronta entrega; não prometa disponibilidade',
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
      const produtos = await produtosRepo.listar(false);
      const produto = produtoDoTermo(produtos, argumentos.produto);
      if (!produto || produto.marca !== 'ton') throw new Error('modelo Ton não encontrado');
      let url: string | null = null;
      let fonte = '';
      let simulacao = true;
      if (fluxo === 'ton_pronta_entrega') {
        const condicao = await v3Repo.buscarCondicaoFluxo(fluxo, estado.hoje, produto.id);
        url = meio === 'cartao'
          ? condicao?.link_cartao ?? condicao?.link_contratacao ?? null
          : condicao?.link_contratacao ?? null;
        fonte = condicao ? `condicao:${condicao.id}:v${condicao.versao}` : '';
        simulacao = condicao?.simulacao ?? true;
      } else {
        const condicao = await v3Repo.buscarCondicaoFluxo('ton_convencional', estado.hoje, produto.id);
        url = meio === 'cartao'
          ? condicao?.link_cartao ?? condicao?.link_contratacao ?? null
          : condicao?.link_contratacao ?? null;
        fonte = condicao ? `condicao_v3:${condicao.id}:v${condicao.versao}` : '';
        simulacao = condicao?.simulacao ?? true;
      }
      if (!url) throw new Error('link oficial não publicado; não invente endereço');
      autorizarLink(estado, url, 'contratacao');
      resultado = { url, fonte, meio, fluxo, simulacao, efeitoExterno: false };
      return resultado;
    }
    if (nome === 'obter_link_aplicativo') {
      const condicao = await v3Repo.buscarCondicaoFluxo('ton_convencional', estado.hoje);
      const plataforma = argumentos.plataforma === 'iphone' ? 'iphone' : 'android';
      const url = condicao?.aplicativos?.[plataforma] ?? null;
      if (!url) throw new Error('link de aplicativo não publicado; não invente endereço');
      autorizarLink(estado, url, 'canal');
      resultado = { url, plataforma, simulacao: condicao?.simulacao ?? true, efeitoExterno: false };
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
      const produtos = await produtosRepo.listar(false);
      const produto = produtoDoTermo(produtos, argumentos.produto);
      if (!produto || produto.codigo !== 't3_smart') throw new Error('pedido direto disponível somente para T3 Smart');
      const condicao = await v3Repo.buscarCondicaoFluxo('ton_pronta_entrega', estado.hoje, produto.id);
      if (!condicao || condicao.valor_tabela === null || Number(condicao.desconto_percentual) !== 0) {
        throw new Error('condição de pronta entrega não publicada ou com desconto indevido');
      }
      const configReserva = await configuracoesRepo.buscar('v3.reserva_minutos');
      const reservaMinutos = Number(configReserva?.valor ?? 30) || 30;
      const pedido = await pedidosRepo.criarPedidoDireto({
        leadId: estado.sessao.lead_id,
        sessaoId: estado.sessao.id,
        produtoId: produto.id,
        condicaoId: condicao.id,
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
      if (estado.avaliacao.conjunto === 'v3') {
        const [condicoes, produtos, taxas, faixas] = await Promise.all([
          v3Repo.listarCondicoesVigentes(estado.hoje), produtosRepo.listar(false),
          taxasRepo.listar(), faixasRepo.listar(),
        ]);
        const mapaProdutos = new Map(produtos.map((produto) => [produto.id, produto]));
        const produtoId = typeof argumentos.produtoId === 'string' ? argumentos.produtoId : null;
        const linkLiberado = podeEnviarLink(estado);
        const condicoesDoFluxo = condicoes.filter((condicao) => {
          if (condicao.codigo !== estado.avaliacao.contextoV3.fluxo) return false;
          if (produtoId && condicao.produto_id !== produtoId) return false;
          const produto = condicao.produto_id ? mapaProdutos.get(condicao.produto_id) : null;
          return Boolean(produto?.marca === 'ton' && produto.ativo);
        });
        resultado = {
          fonte: 'condicoes_fluxo_v3',
          ofertas: condicoesDoFluxo.map((condicao) => {
            const produto = condicao.produto_id ? mapaProdutos.get(condicao.produto_id) : null;
            const calculo = condicao.valor_tabela === null ? null
              : calcularOferta(condicao.valor_tabela, condicao.desconto_percentual);
            const link = condicao.link_contratacao ?? condicao.link_cartao;
            return {
              id: condicao.id, condicaoId: condicao.id, versao: condicao.versao,
              produto: produto?.nome ?? condicao.produto_nome, produtoId: condicao.produto_id,
              codigo: produto?.codigo ?? condicao.produto_codigo, marca: 'ton',
              valorTabela: calculo ? Number(calculo.valorTabela) : null,
              descontoPercentual: Number(condicao.desconto_percentual),
              valorDesconto: calculo ? Number(calculo.valorDesconto) : null,
              valorFinal: calculo ? Number(calculo.valorFinal) : null,
              parcelasMax: condicao.parcelas_max, freteGratis: condicao.frete_gratis,
              prazoMinDias: condicao.prazo_min_dias, prazoMaxDias: condicao.prazo_max_dias,
              link: linkLiberado ? link : null, linkDisponivel: Boolean(linkLiberado && link),
              simulacao: condicao.simulacao,
            };
          }),
          taxas: [],
          aviso: 'fonte única V3: condições publicadas; ofertas legadas não são misturadas neste fluxo',
        };
        return resultado;
      }
      const [ofertas, taxas, faixas, produtos] = await Promise.all([
        ofertasRepo.listar(), taxasRepo.listar(), faixasRepo.listar(), produtosRepo.listar(false),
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
      resultado = {
        ofertas: ofertas
          .filter((oferta) => ofertaVigente(oferta, estado.hoje))
          .filter((oferta) => {
            const produto = mapaProdutos.get(oferta.produto_id);
            return Boolean(produto?.marca && (!marcaAtendimento || produto.marca === marcaAtendimento));
          })
          .filter((oferta) => !produtoId || oferta.produto_id === produtoId)
          .slice(0, 8)
          .map((oferta) => {
            const produto = mapaProdutos.get(oferta.produto_id);
            return {
              id: oferta.id, produto: produto?.nome ?? oferta.produto_nome, marca: produto?.marca ?? null,
              valorTabela: oferta.valor_tabela, descontoPercentual: oferta.desconto_percentual,
              valorFinal: oferta.valor_final, parcelasMax: oferta.parcelas_max, cupom: oferta.cupom,
              link: linkLiberado ? oferta.link_contratacao : null,
              linkDisponivel: Boolean(linkLiberado && oferta.link_contratacao),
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
          .slice(0, 12)
          .map((taxa) => ({
            id: taxa.id, plano: taxa.plano, marca: marcaDoPlano(taxa.plano), bandeira: taxa.bandeira,
            modalidade: taxa.modalidade, parcelas: taxa.parcelas, percentual: taxa.percentual,
            prazo: taxa.prazo, faixaId: taxa.faixa_id,
          })),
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
      const marca = typeof argumentos.marca === 'string' ? argumentos.marca : null;
      const tipo = typeof argumentos.tipo === 'string' ? argumentos.tipo : null;
      const contexto = typeof argumentos.contexto === 'string' ? argumentos.contexto : null;
      const perfil = estado.avaliacao.classificacao.perfil;
      const marcaAtendimento = perfil === 'ton' || perfil === 'stone' ? perfil : null;
      resultado = (await comercialRepo.listarCanaisOficiais())
        .filter((canal) => canal.ativo && canal.validado_em)
        .filter((canal) => !marcaAtendimento || canal.marca === marcaAtendimento)
        .filter((canal) => !marca || canal.marca === marca)
        .filter((canal) => !tipo || canal.tipo === tipo)
        .filter((canal) => !contexto || canal.contextos.includes(contexto)
          || (contexto === 'fora_territorio' && canal.finalidade === 'encaminhamento'))
        .sort((a, b) => a.prioridade - b.prioridade)
        .map((canal) => ({
          marca: canal.marca, tipo: canal.tipo, rotulo: canal.rotulo, telefone: canal.telefone,
          url: canal.url, finalidade: canal.finalidade, contextos: canal.contextos,
          prioridade: canal.prioridade,
        }));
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
  const hoje = new Date().toISOString().slice(0, 10);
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
    const respostas: RespostaProvedor[] = [];
    let extracaoSimulada = sessao.modo === 'simulado';
    let falha: string | null = null;
    let ultimaResposta: RespostaProvedor | null = null;
    let validacao = { valido: false, partes: [] as string[], problemas: ['nao_executado'], texto: '' };
    let correcoes = 0;
    const respostasRejeitadas: Array<{ passo: number; texto: string; problemas: string[] }> = [];
    let promptBlocos: string[] = [];
    let continuacao: { saidaAnterior: unknown; resultados: Array<{ chamadaId: string; nome: string; resultado: unknown }> } | null = null;

    try {
      if (!extrator.extrairFatos) {
        throw new ErroProvedorIA('EXTRACAO_INDISPONIVEL', 'O provedor selecionado não oferece extração estruturada');
      }
      const extracao = await extrator.extrairFatos({
        mensagem: mensagemSegura,
        memoria: estado.memoria,
        modelo: sessao.modelo ?? parametros.modelo,
        maxTokens: parametros.maxTokens,
        temperatura: 0,
      });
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
      fatosExtraidos.linkSolicitado = intencaoCompra.linkSolicitado;
      if (volumeCartao.volumeCartaoMensal !== undefined) fatosExtraidos.volumeCartaoMensal = volumeCartao.volumeCartaoMensal;
      if (volumeCartao.faturamentoTotal !== undefined) fatosExtraidos.faturamentoTotal = volumeCartao.faturamentoTotal;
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
      if (sessao.modo === 'simulado') {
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
        const restantes = Math.max(0, parametros.maxChamadas - estado.ferramentas.length);
        for (const planejada of planejadas.filter((item) => permitidasNoTurno.has(item.nome)).slice(0, restantes)) {
          await executarFerramenta(planejada.nome, planejada.argumentos, estado);
        }
      }

      const maxPassos = Math.max(1, parametros.maxTentativas) + Math.max(0, parametros.maxChamadas) + 2;
      for (let passo = 0; passo < maxPassos; passo += 1) {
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
        }, restricoesDoTurno(estado));
        promptBlocos = prompt.blocos;
        const ferramentasDoTurno = selecionarFerramentas(contextoFerramentas(estado));
        let resposta: RespostaProvedor;
        try {
          resposta = await provedor.responder({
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
          });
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
          perguntaIdentidade: perguntaSobreIdentidade(mensagemSegura),
        });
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
    const textoFinal = !falha && validacao.valido ? validacao.texto : textoFallback;
    const partes = !falha && validacao.valido ? validacao.partes : [textoFallback];
    const produtosConsultados = estado.ferramentas
      .filter((ferramenta) => ferramenta.nome === 'consultar_produtos')
      .flatMap((ferramenta) => {
        const bruto = ferramenta.resultado as { produtos?: Array<Record<string, unknown>> } | null;
        return Array.isArray(bruto?.produtos) ? bruto!.produtos : [];
      });
    const produtoCitado = produtosConsultados.find((produto) =>
      typeof produto.nome === 'string' && normalizar(textoFinal).includes(normalizar(produto.nome)))
      ?? produtosConsultados.find((produto) => Array.isArray(produto.midias)
        && (produto.midias as unknown[]).length > 0);
    const midias = [...new Map(
      ((produtoCitado?.midias as Array<Record<string, unknown>> | undefined) ?? [])
        .filter((midia) => typeof midia.url === 'string' && midia.url)
        .map((midia) => [String(midia.url), midia]),
    ).values()].slice(0, 3);
    const bloqueios = falha ? [falha] : (validacao.valido ? [] : validacao.problemas);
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
