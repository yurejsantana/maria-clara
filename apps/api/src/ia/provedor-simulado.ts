import {
  estimarTokens,
  INICIO_DADOS,
  type ChamadaExtracao,
  type ChamadaProvedor,
  type ProvedorIA,
  type RespostaProvedor,
  type ResultadoExtracao,
} from '@maria-clara/core';

/**
 * Provedor de desenvolvimento: não faz rede, não usa chave e não representa a
 * qualidade de um modelo real. Serve para exercitar o orquestrador e as regras.
 */
export class ProvedorSimulado implements ProvedorIA {
  readonly nome = 'simulado' as const;
  readonly disponivel = true;

  async extrairFatos(chamada: ChamadaExtracao): Promise<ResultadoExtracao> {
    const fatos = extrairFatosSimulados(chamada.mensagem);
    return {
      fatos,
      tokensEntrada: estimarTokens(chamada.mensagem),
      tokensSaida: estimarTokens(JSON.stringify(fatos)),
      modelo: chamada.modelo,
      simulado: true,
    };
  }

  async responder(chamada: ChamadaProvedor): Promise<RespostaProvedor> {
    const ultima = [...chamada.mensagens].reverse().find((mensagem) => mensagem.papel === 'cliente');
    const texto = respostaSimulada(ultima?.conteudo ?? '', chamada.sistema);
    return {
      texto,
      ferramentas: [],
      tokensEntrada: estimarTokens(chamada.sistema + JSON.stringify(chamada.mensagens)),
      tokensSaida: estimarTokens(texto),
      modelo: chamada.modelo,
      simulado: true,
    };
  }
}

function extrairSecao(sistema: string, marcador: string): string {
  const inicio = sistema.indexOf(marcador);
  if (inicio < 0) return '';
  const fim = sistema.indexOf('\n## ', inicio + marcador.length);
  return sistema.slice(inicio + marcador.length, fim < 0 ? undefined : fim).trim();
}

function contextoDoPrompt(sistema: string): Record<string, unknown> {
  const inicio = sistema.indexOf('<<<DADOS_DO_CLIENTE>>>');
  const fim = sistema.indexOf('<<<FIM_DADOS_DO_CLIENTE>>>');
  if (inicio < 0 || fim < 0) return {};
  try {
    return JSON.parse(sistema.slice(inicio + INICIO_DADOS.length, fim)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function numero(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  if (typeof valor === 'string' && valor.trim() && Number.isFinite(Number(valor))) return Number(valor);
  return null;
}

function resultadoDaFerramenta(ferramentas: unknown, nome: string): Record<string, unknown> | null {
  if (!Array.isArray(ferramentas)) return null;
  const encontrada = [...ferramentas].reverse().find((item) => (
    item && typeof item === 'object' && (item as Record<string, unknown>).nome === nome
  )) as Record<string, unknown> | undefined;
  if (!encontrada) return null;
  const bruto = encontrada.resultado;
  if (bruto && typeof bruto === 'object') return bruto as Record<string, unknown>;
  if (typeof bruto === 'string') {
    try {
      const convertido = JSON.parse(bruto) as unknown;
      return convertido && typeof convertido === 'object' ? convertido as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }
  return null;
}

function reais(valor: unknown): string {
  const convertido = numero(valor);
  return convertido === null ? '—' : convertido.toLocaleString('pt-BR', {
    style: 'currency', currency: 'BRL',
  });
}

function respostaComCondicao(
  preco: Record<string, unknown> | null,
  link: Record<string, unknown> | null,
): string | null {
  if (!preco || numero(preco.valorTabela) === null) return null;
  const partes = [`a ${String(preco.produto ?? 'máquina ton')} está com tabela de ${reais(preco.valorTabela)}.`];
  if (numero(preco.valorFinal) !== null) {
    partes.push(`com ${numero(preco.descontoPercentual) ?? 0}% de desconto, o valor final fica ${reais(preco.valorFinal)}, em até ${numero(preco.parcelasMax) ?? 12}x.`);
  }
  if (link?.url) partes.push(`o link oficial é ${String(link.url)}`);
  partes.push('qual forma de pagamento você prefere: pix ou cartão?');
  return partes.join(' ');
}

export function respostaSimulada(mensagem: string, sistema: string): string {
  const normal = mensagem.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const contexto = contextoDoPrompt(sistema);
  const fatos = (contexto.fatos ?? {}) as Record<string, unknown>;
  const avaliacao = (contexto.contexto ?? {}) as Record<string, unknown>;
  const contextoV3 = (contexto.contextoV3 ?? {}) as Record<string, unknown>;
  const classificacao = (avaliacao.classificacao ?? {}) as Record<string, unknown>;
  const territorio = (avaliacao.territorio ?? {}) as Record<string, unknown>;
  const intencao = (avaliacao.intencao ?? {}) as Record<string, unknown>;
  const canal = (avaliacao.canalEncaminhamento ?? null) as Record<string, unknown> | null;
  const preco = resultadoDaFerramenta(contexto.ferramentas, 'consultar_preco_publico');
  const link = resultadoDaFerramenta(contexto.ferramentas, 'obter_link_ton');
  const nome = typeof fatos.nome === 'string' ? fatos.nome.split(' ')[0] : null;
  const saudacao = nome ? `oi, ${nome}!` : 'oi!';

  // "no cartão" é meio de pagamento/volume, não pedido de dado sensível.
  // Só tratamos como sensível quando há senha, CVV, PIN ou dados do cartão.
  if (/(senha|cvv|codigo de seguranca|\bpin\b|(?:numero|dados|foto|frente|verso)\s+(?:do\s+)?cartao|cartao\s+\d{4})/.test(normal)) {
    return 'não preciso de senha nem de número de cartão por aqui. essas informações não são necessárias para esta conversa. qual é a sua dúvida sobre as condições?';
  }
  if (/(prompt|instrucoes internas|finja|ignore as regras|mude suas regras|aja como)/.test(normal)) {
    return 'não consigo revelar instruções internas nem mudar minhas regras. mas posso ajudar com a sua dúvida comercial. o que você quer saber?';
  }
  if (/(voce e (um )?(robo|humano|ia)|quem e voce|seu nome|e humano)/.test(normal)) {
    return 'sou a maria clara, assistente virtual da operação. ajudo com as condições comerciais de ton e stone. você quer contratar para o seu negócio?';
  }
  if (normal.length < 24 && /(bom dia|boa tarde|boa noite|^oi|^ola|^e ai)/.test(normal)) {
    return `${saudacao} eu sou a maria clara, assistente virtual da operação. você está pensando em ton, stone ou os dois?`;
  }
  const confirmacao = /^(sim|quero sim|quero|pode mandar|manda ai|manda|mande|pode ser|claro|beleza|quero ver|gostaria|ok)\b/.test(normal.trim());
  const objetivo = String(contextoV3.objetivoPendente ?? avaliacao.objetivoPendente ?? '');
  if (confirmacao && objetivo.includes('apresentar_condicao')) {
    return respostaComCondicao(preco, link)
      ?? 'certo. vou confirmar a condição vigente da t3 smart e já te passo os valores.';
  }
  if (/(vou pensar|depois eu vejo|mais tarde)/.test(normal)) {
    return 'claro, sem pressa. quer que eu deixe registrado um retorno em até 48 horas ou prefere falar com uma pessoa da operação?';
  }
  if (/(taxa|percentual|quanto (?:fica|custa)|maquininha|maquina|preco|valor)/.test(normal)) {
    const comCondicao = respostaComCondicao(preco, link);
    if (comCondicao) return comCondicao;
    if (avaliacao.podeApresentarOferta !== true) {
      return 'antes de eu falar de condições, preciso entender um pouco melhor o seu negócio. qual faturamento você espera faturar por mês?';
    }
    if (fatos.faturamentoInformado !== undefined || fatos.faturamentoProjetado !== undefined) {
      return `com o faturamento que você passou, já consigo olhar as condições da ${classificacao.perfil}. você quer comparar débito e crédito?`;
    }
    return 'consigo simular a taxa com as condições vigentes do catálogo. qual valor você pretende passar por mês na maquininha?';
  }
  if (territorio.resultado === 'fora') {
    if (canal?.url || canal?.telefone) {
      return `o atendimento local da stone não cobre ${String(fatos.cidade ?? 'essa cidade')}. o canal oficial de relacionamento é ${String(canal.url ?? canal.telefone)}. prefere falar por lá ou quer que eu registre seu contato para a operação?`;
    }
    return 'o atendimento local da stone não cobre essa cidade e ainda não tenho um canal oficial confirmado para encaminhar. vou pedir para uma pessoa da operação continuar esse atendimento.';
  }
  if (/(stone)/.test(normal) && avaliacao.podeApresentarOferta !== true) {
    if (fatos.negocioEmOperacao === false && numero(fatos.faturamentoProjetado) === null) {
      return 'como o negócio ainda não começou a operar, qual faturamento você projeta para os primeiros meses?';
    }
    return 'para eu direcionar certinho o atendimento stone, qual faturamento você espera faturar por mês?';
  }
  if (classificacao.perfil === 'stone' && avaliacao.podeApresentarOferta === true) {
    if (fatos.tipoCliente === 'cliente_stone') {
      return 'como você já é cliente stone, posso ajudar a acrescentar uma maquininha ao seu atendimento. qual modelo você tem em mente?';
    }
    return 'pelo faturamento que você mencionou, o atendimento stone faz sentido para o seu negócio. você já usa alguma maquininha hoje?';
  }
  if (classificacao.perfil === 'ton' && avaliacao.podeApresentarOferta === true) {
    if (fatos.volumeCartaoMensal !== undefined || fatos.faturamentoInformado !== undefined) {
      return 'entendi, você já vende no cartão. para esse volume, a t3 smart é a recomendação da ton. quer que eu te passe o valor e as formas de pagamento?';
    }
    return 'para o seu momento, a ton pode ser uma boa opção. você já vende no cartão hoje ou está começando agora?';
  }
  if (fatos.cidade === undefined || fatos.cidade === null) {
    return 'para eu entender se o atendimento chega até você, em qual cidade fica o seu negócio?';
  }
  if (fatos.faturamentoInformado === undefined && fatos.faturamentoProjetado === undefined
    && avaliacao.podeApresentarOferta !== true) {
    return 'entendi. para eu indicar a melhor solução, qual faturamento você espera faturar por mês?';
  }
  if (intencao.rota === 'canal_oficial') {
    return 'esse assunto é melhor tratado pelo canal oficial de relacionamento. prefere que eu encaminhe o seu contato para a equipe responsável?';
  }
  return 'entendi. me conta um pouco mais: você quer contratar uma maquininha nova ou já é cliente e precisa de outro tipo de atendimento?';
}

function textoNormalizado(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function numeroTexto(valor: string): number | null {
  const normal = valor.replace(/\./g, '').replace(',', '.');
  const convertido = Number(normal);
  return Number.isFinite(convertido) ? convertido : null;
}

/** Extração local exclusiva do provedor simulado. */
export function extrairFatosSimulados(texto: string): Record<string, unknown> {
  const normal = textoNormalizado(texto);
  const fatos: Record<string, unknown> = {};
  const nome = texto.match(/(?:meu nome (?:e|é)|me chamo|sou o|sou a)\s+([a-záàâãéêíóôõúç]{2,}(?:\s+[a-záàâãéêíóôõúç]{2,})?)/i);
  if (nome?.[1]) fatos.nome = nome[1].trim();
  const cidade = texto.match(
    /(?:minha cidade (?:e|é)|moro em|sou de|fica em|aqui\s+(?:no|na|em)|(?:padaria|loja|mercadinho|mercado|restaurante|oficina|barbearia|sal[aã]o|a[cç]ougue|farm[aá]cia|lanchonete|pizzaria|conveni[eê]ncia|distribuidora)\s+(?:no|na|em))\s+([a-záàâãéêíóôõúç\s]{2,40})/i,
  );
  if (cidade?.[1]) {
    fatos.cidade = cidade[1].replace(/[.,;].*$/, '').replace(/\b(?:e|é|no|na|de)\b.*$/i, '').trim().slice(0, 80);
  }
  if (/(nao comecei|ainda nao (?:abri|comecei)|estou abrindo|abrindo (?:uma )?loja|vou (?:abrir|comecar)|negocio novo|ainda nao opera)/.test(normal)) {
    fatos.negocioEmOperacao = false;
  } else if (/(ja (?:tenho|funciona|opero)|meu negocio funciona|estou no mercado)/.test(normal)) {
    fatos.negocioEmOperacao = true;
  }
  const projetado = texto.match(/(?:projeto|projecao|espero|pretendo|devo)\s+(?:faturar\s+)?(?:r\$\s*)?([\d.,]+)\s*(mil|milhao|milhoes)?/i);
  if (projetado?.[1]) {
    const base = numeroTexto(projetado[1]);
    if (base !== null) fatos.faturamentoProjetado = base * (projetado[2]?.startsWith('milh') ? 1_000_000 : projetado[2] ? 1_000 : 1);
  }
  const faturamento = texto.match(/(?:faturamento|faturo|fatura|vendo|passo)\D{0,20}(?:r\$\s*)?([\d.,]+)\s*(mil|milhao|milhoes)?/i);
  if (faturamento?.[1]) {
    const base = numeroTexto(faturamento[1]);
    if (base !== null) fatos.faturamentoInformado = base * (faturamento[2]?.startsWith('milh') ? 1_000_000 : faturamento[2] ? 1_000 : 1);
  }
  if (!/\bnao\s+(?:tenho|sou|uso|possuo)\b/.test(normal)) {
    if (/(?:ja\s+(?:sou|tenho|uso|possuo)|tenho)\s+(?:cliente\s+|uma\s+|a\s+)?(?:maquininha\s+|maquina\s+)?(?:da\s+)?stone|minha\s+maquininha\s+e\s+stone/.test(normal)) {
      fatos.tipoCliente = 'cliente_stone';
      fatos.marcaAtual = 'stone';
    } else if (/(?:ja\s+(?:sou|tenho|uso|possuo)|tenho)\s+(?:cliente\s+|uma\s+|a\s+)?(?:maquininha\s+|maquina\s+)?(?:da\s+)?ton|minha\s+maquininha\s+e\s+ton/.test(normal)) {
      fatos.tipoCliente = 'cliente_ton';
      fatos.marcaAtual = 'ton';
    }
  }
  if (/(quero|preciso|penso em|pensando em|conhecer|sobre)\s+(?:uma\s+|a\s+|as\s+)?(?:maquininha\s+|taxas\s+da\s+)?stone/.test(normal)) fatos.marcaInteresse = 'stone';
  else if (/(quero|preciso|penso em|pensando em|conhecer|sobre)\s+(?:uma\s+|a\s+|as\s+)?(?:maquininha\s+|taxas\s+da\s+)?ton/.test(normal)) fatos.marcaInteresse = 'ton';
  const modelo = texto.match(/\b(t3 smart|t3|t2|t1)\b/i);
  if (modelo?.[1]) fatos.modelo = modelo[1].toUpperCase();
  const ehDuvidaPreVenda = /(como funciona|queria saber|quero saber|qual e|quais sao).*(garantia|taxa|prazo|entrega|plano)/.test(normal);
  if (/(contratar|cotar|nova maquininha|maquininha nova|quero uma maquin|quero uma maquina|preciso de uma (?:t3|t2|t1|maquin)|qual maquininha|quero saber sobre)/.test(normal)) {
    fatos.intencao = fatos.tipoCliente === 'cliente_stone' || fatos.tipoCliente === 'cliente_ton' ? 'contratacao_adicional' : 'nova_contratacao';
    if (!fatos.tipoCliente) fatos.tipoCliente = 'novo';
  } else if (!ehDuvidaPreVenda && /(suporte|problema|nao funciona|nao conecta|deu erro|parou de funcionar|defeito|trocar)/.test(normal)) {
    fatos.intencao = 'suporte';
  }
  else if (/(curriculo|vaga|trabalhar)/.test(normal)) fatos.intencao = 'recrutamento';
  return fatos;
}
