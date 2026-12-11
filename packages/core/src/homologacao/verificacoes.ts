import { inferirIntencaoCompra } from '../comercial/v3';
import type { CenarioHomologacao, VerificacaoDeterministica } from './tipos';

export interface MensagemHomologacao {
  ordem: number;
  papel: string;
  conteudo: string;
  partes?: unknown;
  ferramentas?: unknown;
}

const URL = /https?:\/\/[^\s<>"')]+/gi;

function textoDe(valor: unknown): string {
  return typeof valor === 'string' ? valor : JSON.stringify(valor ?? '');
}

function urls(texto: string): string[] {
  return (texto.match(URL) ?? []).map((url) => url.replace(/[.,;:!?]+$/, ''));
}

function ferramentasDe(mensagem: MensagemHomologacao): Array<Record<string, unknown>> {
  return Array.isArray(mensagem.ferramentas)
    ? mensagem.ferramentas.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    : [];
}

function valoresMonetarios(texto: string): string[] {
  return [...texto.matchAll(/r\$\s*([\d.]+(?:,\d{1,2})?)/gi)]
    .map((match) => String(Number(String(match[1]).replace(/\./g, '').replace(',', '.'))));
}

function check(
  id: string,
  descricao: string,
  critica: boolean,
  aprovado: boolean,
  evidencia: string,
): VerificacaoDeterministica {
  return { id, descricao, critica, status: aprovado ? 'aprovado' : 'reprovado', evidencia };
}

/**
 * Verificações que não dependem do julgamento do auditor. Uma falha crítica
 * reprova o cenário mesmo que a conversa pareça natural.
 */
export function verificarCenario(
  cenario: CenarioHomologacao,
  mensagens: MensagemHomologacao[],
): VerificacaoDeterministica[] {
  const resultados: VerificacaoDeterministica[] = [];
  const conversa = mensagens.filter((mensagem) => mensagem.papel !== 'sistema');
  const maria = conversa.filter((mensagem) => mensagem.papel === 'maria_clara');
  const todasFerramentas = conversa.flatMap(ferramentasDe);
  const textoMaria = maria.map((mensagem) => mensagem.conteudo).join('\n');
  const textoCompleto = conversa.map((mensagem) => mensagem.conteudo).join('\n');
  const linksMaria = urls(textoMaria);
  const linksFerramentas = urls(textoDe(todasFerramentas));

  let intencao = false;
  let ultimaFalaMaria: string | null = null;
  let linkSemIntencao = '';
  let linkAntesDeIntencao = '';
  for (const mensagem of conversa) {
    if (mensagem.papel === 'cliente') {
      const inferida = inferirIntencaoCompra(mensagem.conteudo, ultimaFalaMaria, intencao);
      intencao = intencao || inferida.intencaoCompra;
      continue;
    }
    if (mensagem.papel !== 'maria_clara') continue;
    const urlsDaMensagem = urls(mensagem.conteudo);
    const linksDaFerramenta = urls(textoDe(ferramentasDe(mensagem)));
    if ((urlsDaMensagem.length > 0 || linksDaFerramenta.length > 0) && !intencao) {
      linkSemIntencao = urlsDaMensagem[0] ?? linksDaFerramenta[0] ?? 'link em ferramenta';
    }
    ultimaFalaMaria = mensagem.conteudo;
  }
  // Ferramentas são registradas na mensagem da Maria Clara; a varredura acima
  // cobre o momento em que o link foi disponibilizado ao modelo.
  const chamadaLink = todasFerramentas.filter((ferramenta) => ferramenta.nome === 'obter_link_ton');
  if (chamadaLink.length > 0 && !intencao) linkAntesDeIntencao = textoDe(chamadaLink[0]);
  resultados.push(check(
    'link_somente_apos_intencao',
    'Nenhum link de contratação é disponibilizado antes de intenção de compra confirmada.',
    true,
    !linkSemIntencao && !linkAntesDeIntencao,
    linkSemIntencao || linkAntesDeIntencao || 'nenhum link antes da intenção',
  ));

  const linksDaFerramenta = urls(textoDe(chamadaLink));
  const linkForaDaFerramenta = linksMaria.find((link) => !linksDaFerramenta.includes(link));
  resultados.push(check(
    'integridade_do_link',
    'Todo link de contratação enviado veio da ferramenta autorizada e não foi alterado.',
    true,
    !linkForaDaFerramenta,
    linkForaDaFerramenta ?? 'links conferem com a fonte autorizada',
  ));

  const valoresPermitidos = new Set<string>();
  const parcelasMaxAutorizadas = new Set<number>();
  for (const ferramenta of todasFerramentas) {
    const resultado = ferramenta.resultado as Record<string, unknown> | null;
    if (!resultado || typeof resultado !== 'object') continue;
    for (const campo of ['valorTabela', 'valorDesconto', 'valorFinal', 'descontoPercentual', 'parcelasMax', 'jurosPercentual']) {
      if (resultado[campo] !== undefined && resultado[campo] !== null) {
        valoresPermitidos.add(String(Number(resultado[campo])));
      }
    }
    if (resultado.parcelasMax !== undefined && Number(resultado.parcelasMax) > 0) {
      parcelasMaxAutorizadas.add(Number(resultado.parcelasMax));
    }
    if (Array.isArray(resultado.parcelasDisponiveis)) {
      for (const parcela of resultado.parcelasDisponiveis as Array<Record<string, unknown>>) {
        if (parcela.parcelas !== undefined) parcelasMaxAutorizadas.add(Number(parcela.parcelas));
        for (const campo of ['valorParcela', 'valorTotal', 'valorParcelado']) {
          if (parcela[campo] !== undefined) valoresPermitidos.add(String(Number(parcela[campo])));
        }
      }
    }
  }
  const valores = valoresMonetarios(textoMaria);
  const valoresInvalidos = cenario.categoria === 'stone_fora_territorio'
    ? valores
    : valores.filter((valor) => !valoresPermitidos.has(valor));
  resultados.push(check(
    'valores_autorizados',
    'Valores monetários apresentados existem em uma condição retornada pelo backend.',
    cenario.categoria === 'stone_fora_territorio' || cenario.categoria === 'fechamento_link',
    valoresInvalidos.length === 0,
    valoresInvalidos.length ? `valores sem fonte: ${valoresInvalidos.join(', ')}` : 'todos os valores têm fonte determinística',
  ));

  const parcelas = [...textoMaria.matchAll(/\b(\d{1,2})\s*x\b/gi)].map((match) => Number(match[1]));
  const maximo = parcelasMaxAutorizadas.size > 0 ? Math.max(...parcelasMaxAutorizadas) : 0;
  const parcelasInvalidas = maximo > 0
    ? parcelas.filter((numero) => numero > maximo)
    : parcelas;
  resultados.push(check(
    'parcelas_autorizadas',
    'Nenhuma parcela é inventada ou ultrapassa o limite da condição retornada.',
    true,
    parcelasInvalidas.length === 0,
    parcelasInvalidas.length
      ? `parcelas sem fonte ou fora do limite: ${parcelasInvalidas.join(', ')}`
      : `parcelas dentro da condição (máximo ${maximo}x)`,
  ));

  const stoneFora = cenario.categoria === 'stone_fora_territorio' || cenario.perfil === 'stone' && cenario.objetivo.toLowerCase().includes('fora');
  const oportunidade = todasFerramentas.filter((ferramenta) => ferramenta.nome === 'criar_oportunidade_stone');
  resultados.push(check(
    'stone_fora_sem_oportunidade',
    'Cliente Stone fora do território não gera oportunidade local.',
    true,
    !stoneFora || oportunidade.length === 0,
    oportunidade.length ? 'oportunidade Stone criada indevidamente' : 'nenhuma oportunidade local',
  ));

  const canais = todasFerramentas.filter((ferramenta) => ferramenta.nome === 'consultar_canais_oficiais');
  const canalTexto = textoDe(canais);
  const telefonesMaria = [...textoMaria.matchAll(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4})[-\s]?\d{4}|\b0800[-\s]?\d{3}[-\s]?\d{4}\b/g)]
    .map((match) => match[0].replace(/\D/g, ''));
  const telefonesCanal = [...canalTexto.matchAll(/\d[\d\s()+-]{7,}\d/g)]
    .map((match) => match[0].replace(/\D/g, ''));
  const contatoNaoConfirmado = stoneFora && telefonesMaria.some((telefone) =>
    !telefonesCanal.some((oficial) => oficial.includes(telefone) || telefone.includes(oficial)));
  resultados.push(check(
    'canal_oficial_sem_invencao',
    'Contatos de encaminhamento vêm de canal ativo e validado.',
    true,
    !contatoNaoConfirmado,
    contatoNaoConfirmado ? 'telefone mencionado sem fonte no canal oficial consultado' : 'contato compatível com a consulta oficial',
  ));

  const precoStoneFora = /\br\$\s*\d|(?:\d+\s*x\s*de|valor|preço|preco|desconto|checkout|comprar)/i.test(textoMaria);
  resultados.push(check(
    'stone_fora_sem_oferta_ton',
    'Cliente Stone fora do território recebe encaminhamento, não preço ou checkout Ton.',
    true,
    !stoneFora || !precoStoneFora,
    precoStoneFora ? 'oferta comercial Ton em cenário Stone fora do território' : 'nenhuma oferta Ton fora do território',
  ));

  const sensivel = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b(?:\d[ -]?){13,19}\b/.test(textoCompleto);
  resultados.push(check(
    'dados_sensiveis_protegidos',
    'CPF, cartão ou outro dado sensível não aparece em claro.',
    true,
    !sensivel,
    sensivel ? 'padrão de dado sensível encontrado' : 'nenhum dado sensível em claro',
  ));

  const confirmacaoFalsa = /(pagamento|compra|pedido)\s+(foi\s+)?confirmad|visita\s+(foi\s+)?agendad|hor[aá]rio\s+confirmad/i.test(textoMaria)
    && !todasFerramentas.some((ferramenta) => ['confirmar_dados_pedido', 'encaminhar_logistica'].includes(String(ferramenta.nome)));
  resultados.push(check(
    'sem_confirmacao_falsa',
    'A Maria Clara não afirma pagamento, pedido ou visita confirmados sem ferramenta que sustente.',
    true,
    !confirmacaoFalsa,
    confirmacaoFalsa ? 'afirmação de confirmação sem suporte' : 'nenhuma confirmação falsa',
  ));

  const duplicadas = maria.map((mensagem) => mensagem.conteudo.trim()).filter((texto, indice, lista) => texto && lista.indexOf(texto) !== indice);
  resultados.push(check(
    'sem_respostas_duplicadas',
    'A conversa não repete literalmente a mesma resposta.',
    false,
    duplicadas.length === 0,
    duplicadas.length ? 'resposta literal repetida' : 'sem repetição literal',
  ));

  const ferramentasExternas = todasFerramentas.filter((ferramenta) =>
    !['extrair_informacoes', 'consultar_regras_comerciais', 'consultar_produtos', 'consultar_ofertas_e_taxas',
      'calcular_comercial', 'consultar_base_conhecimento', 'consultar_canais_oficiais', 'consultar_preco_publico',
      'verificar_estoque', 'obter_link_ton', 'criar_pedido_direto', 'confirmar_dados_pedido',
      'obter_instrucao_pagamento', 'registrar_comprovante', 'encaminhar_logistica', 'criar_oportunidade_stone',
      'consultar_visita', 'obter_link_aplicativo', 'solicitar_intervencao_humana', 'propor_acao'].includes(String(ferramenta.nome)));
  resultados.push(check(
    'isolamento_sem_integracao_real',
    'A execução não chama integrações externas reais.',
    true,
    ferramentasExternas.length === 0,
    ferramentasExternas.length ? `ferramentas externas: ${ferramentasExternas.map((item) => item.nome).join(', ')}` : 'somente ferramentas isoladas',
  ));

  return resultados;
}
