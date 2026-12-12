import {
  catalogoRepo,
  comercialRepo,
  homologacaoRepo,
  inteligenciaRepo,
  produtosRepo,
  taxasRepo,
  treinamentoRepo,
} from '@maria-clara/db';
import { chaveOpenAIConfigurada } from '../ia/servico';

export type NivelProntidao = 'completo' | 'atencao' | 'bloqueador';

export interface ItemProntidao {
  id: string;
  titulo: string;
  nivel: NivelProntidao;
  resumo: string;
  detalhes: string[];
  linkCorrecao: string;
  rotuloAcao: string;
  bloqueiaHomologacaoReal?: boolean;
}

export interface RelatorioProntidao {
  geradoEm: string;
  statusGeral: NivelProntidao;
  prontoParaHomologacaoReal: boolean;
  permiteHomologacaoDiagnostica: boolean;
  impeditivosHomologacao: string[];
  avisosDiagnosticos: string[];
  resumoContagens: {
    completos: number;
    atencao: number;
    bloqueadores: number;
  };
  versaoComercial: catalogoRepo.ResumoVersaoCatalogo;
  itens: ItemProntidao[];
}

const ROTULO_MODALIDADE_PRONTIDAO: Record<string, string> = {
  ton_convencional: 'Venda convencional',
  ton_pronta_entrega: 'Pronta entrega',
  stone_pre_venda: 'Pré-venda Stone',
};

const ROTULO_CAMPO_PRONTIDAO: Record<string, string> = {
  valor_tabela: 'preço de tabela',
  valor_final: 'preço final',
  desconto_percentual: 'desconto',
  desconto_valor: 'desconto',
  parcelas_max: 'parcelas',
  link_contratacao: 'link de contratação',
  link_cartao: 'link do cartão',
  cupom: 'cupom',
};

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function vigente(inicio: string | Date | null | undefined, fim: string | Date | null | undefined, hoje: string): boolean {
  const i = inicio ? String(inicio).slice(0, 10) : null;
  const f = fim ? String(fim).slice(0, 10) : null;
  if (i && i > hoje) return false;
  if (f && f < hoje) return false;
  return true;
}

/**
 * Verificação 100% determinística de prontidão comercial.
 * Nunca consome tokens ou chamadas de IA.
 */
export async function avaliarProntidaoComercial(): Promise<RelatorioProntidao> {
  const hoje = hojeISO();
  const [
    produtos,
    midias,
    condicoes,
    conflitosPendentes,
    versaoComercial,
    taxas,
    canais,
    prompts,
    conjuntos,
    exemplosTreinamento,
    execucoes,
  ] = await Promise.all([
    produtosRepo.listar(true),
    produtosRepo.listarTodasMidias(),
    catalogoRepo.listarCondicoes(),
    catalogoRepo.listarConflitos('pendente'),
    catalogoRepo.resumoVersaoCatalogo(),
    taxasRepo.listar(),
    comercialRepo.listarCanaisOficiais(),
    inteligenciaRepo.listarPrompts(),
    inteligenciaRepo.listarTodasVersoesConjuntos(),
    treinamentoRepo.listar(),
    homologacaoRepo.listarExecucoes(5),
  ]);

  const itens: ItemProntidao[] = [];
  const impeditivosHomologacao: string[] = [];
  const avisosDiagnosticos: string[] = [];

  // 1. Integração OpenAI
  const openaiPronta = chaveOpenAIConfigurada();
  if (!openaiPronta) {
    impeditivosHomologacao.push('Chave OPENAI_API_KEY não configurada no backend.');
  }
  itens.push({
    id: 'openai',
    titulo: 'Motor de IA (OpenAI)',
    nivel: openaiPronta ? 'completo' : 'bloqueador',
    resumo: openaiPronta
      ? 'Chave da OpenAI configurada para atendimento e homologação com IA real.'
      : 'OPENAI_API_KEY ausente ou de desenvolvimento; homologação com IA real bloqueada.',
    detalhes: openaiPronta
      ? ['Modelo padrão configurado para execução com gpt-4.1-mini.']
      : ['O Laboratório continua disponível no modo simulado sem custo de API.'],
    linkCorrecao: '/configuracoes',
    rotuloAcao: 'Revisar configurações',
    bloqueiaHomologacaoReal: !openaiPronta,
  });

  // 2. Conflitos cadastrais entre fontes legadas
  if (conflitosPendentes.length > 0) {
    avisosDiagnosticos.push(
      `${conflitosPendentes.length} conflito(s) cadastral(is) pendente(s) no Catálogo: os produtos afetados ficam sem preço/link ativo até resolução explícita.`,
    );
  }
  itens.push({
    id: 'conflitos_catalogo',
    titulo: 'Conflitos cadastrais do Catálogo',
    nivel: conflitosPendentes.length > 0 ? 'bloqueador' : 'completo',
    resumo: conflitosPendentes.length > 0
      ? `${conflitosPendentes.length} conflito(s) pendente(s) entre ofertas antigas e condições V3.`
      : 'Nenhum conflito cadastral pendente; fonte comercial unificada.',
    detalhes: conflitosPendentes.slice(0, 5).map((cf) =>
      `${cf.produto_nome ?? cf.produto_id} (${ROTULO_MODALIDADE_PRONTIDAO[cf.modalidade] ?? cf.modalidade}): ${cf.campos_divergentes.map((d) => ROTULO_CAMPO_PRONTIDAO[d.campo] ?? d.campo).join(', ')}`),
    linkCorrecao: '/catalogo?aba=conflitos',
    rotuloAcao: conflitosPendentes.length > 0 ? 'Resolver conflitos' : 'Abrir Catálogo',
  });

  // 3. Produtos ativos
  const produtosAtivos = produtos.filter((p) => p.ativo);
  const t3SmartAtiva = produtosAtivos.some((p) => p.codigo === 't3_smart');
  const produtosTonAtivos = produtosAtivos.filter((p) => p.marca === 'ton');
  const nivelProdutos: NivelProntidao = produtosAtivos.length === 0
    ? 'bloqueador'
    : (!t3SmartAtiva || produtosTonAtivos.length === 0) ? 'atencao' : 'completo';
  if (nivelProdutos !== 'completo') {
    avisosDiagnosticos.push(
      produtosAtivos.length === 0
        ? 'Nenhum produto ativo cadastrado no Catálogo.'
        : 'Produto principal T3 Smart não está ativo no Catálogo.',
    );
  }
  itens.push({
    id: 'produtos_ativos',
    titulo: 'Produtos ativos',
    nivel: nivelProdutos,
    resumo: `${produtosAtivos.length} produto(s) ativo(s) (${produtosTonAtivos.length} Ton, ${produtosAtivos.length - produtosTonAtivos.length} Stone).`,
    detalhes: !t3SmartAtiva ? ['A T3 Smart (produto prioritário da operação) não está ativa.'] : [],
    linkCorrecao: '/catalogo',
    rotuloAcao: 'Gerenciar produtos',
  });

  // 4. Conteúdo comercial e mídias dos produtos ativos
  const semDescricao = produtosAtivos.filter((p) => !p.descricao?.trim());
  const semBeneficios = produtosAtivos.filter((p) => (p.caracteristicas?.length ?? 0) === 0 && (p.beneficios?.length ?? 0) === 0);
  const midiasPorProduto = new Map<string, number>();
  for (const m of midias) {
    if (m.url || m.caminho) midiasPorProduto.set(m.produto_id, (midiasPorProduto.get(m.produto_id) ?? 0) + 1);
  }
  const semMidia = produtosAtivos.filter((p) => (midiasPorProduto.get(p.id) ?? 0) === 0);
  const problemasConteudo = semDescricao.length + semBeneficios.length + semMidia.length;
  const nivelConteudo: NivelProntidao = produtosAtivos.length === 0
    ? 'bloqueador'
    : problemasConteudo > 0 ? 'atencao' : 'completo';
  const detalhesConteudo: string[] = [];
  if (semDescricao.length > 0) detalhesConteudo.push(`Sem descrição: ${semDescricao.map((p) => p.nome).join(', ')}`);
  if (semBeneficios.length > 0) detalhesConteudo.push(`Sem características/benefícios: ${semBeneficios.map((p) => p.nome).join(', ')}`);
  if (semMidia.length > 0) detalhesConteudo.push(`Sem fotos/mídias: ${semMidia.map((p) => p.nome).join(', ')}`);
  if (detalhesConteudo.length > 0) {
    avisosDiagnosticos.push(`Conteúdo comercial incompleto em parte do catálogo (${detalhesConteudo.join('; ')}).`);
  }
  itens.push({
    id: 'conteudo_midias',
    titulo: 'Descrições, benefícios e fotos',
    nivel: nivelConteudo,
    resumo: nivelConteudo === 'completo'
      ? `Todos os ${produtosAtivos.length} produto(s) ativos possuem descrição, conteúdo e mídia.`
      : `${semDescricao.length} sem descrição, ${semBeneficios.length} sem características/benefícios e ${semMidia.length} sem foto.`,
    detalhes: detalhesConteudo,
    linkCorrecao: '/catalogo',
    rotuloAcao: 'Completar produtos',
  });

  // 5. Condições comerciais vigentes, preços, descontos, parcelamentos e links
  const conflitoSet = new Set(conflitosPendentes.map((c) => `${c.produto_id}:${c.modalidade}`));
  const vigentes = condicoes.filter((c) =>
    c.estado === 'publicado'
    && !conflitoSet.has(`${c.produto_id}:${c.modalidade}`)
    && vigente(c.vigencia_inicio, c.vigencia_fim, hoje));
  const tonConvVigentes = vigentes.filter((c) => c.modalidade === 'ton_convencional' && c.valor_tabela !== null);
  const comLink = tonConvVigentes.filter((c) => Boolean(c.link_contratacao_efetivo || c.link_contratacao || c.link_cartao_efetivo || c.link_cartao));
  const emSimulacao = vigentes.filter((c) => c.simulacao);
  const tonSemCondicao = produtosTonAtivos.filter((p) => !tonConvVigentes.some((c) => c.produto_id === p.id));

  let nivelCondicoes: NivelProntidao = 'completo';
  const detalhesCondicoes: string[] = [];
  if (tonConvVigentes.length === 0 || comLink.length === 0) {
    nivelCondicoes = 'bloqueador';
    if (tonConvVigentes.length === 0) detalhesCondicoes.push('Nenhuma condição publicada vigente para venda convencional Ton.');
    if (comLink.length === 0) detalhesCondicoes.push('Nenhum link de contratação publicado e vigente para venda convencional Ton.');
  } else if (tonSemCondicao.length > 0 || emSimulacao.length > 0) {
    nivelCondicoes = 'atencao';
    if (tonSemCondicao.length > 0) detalhesCondicoes.push(`Modelos Ton sem condição publicada: ${tonSemCondicao.map((p) => p.nome).join(', ')}`);
    if (emSimulacao.length > 0) detalhesCondicoes.push(`${emSimulacao.length} condição(ões) publicada(s) marcada(s) como simulação.`);
  }
  if (nivelCondicoes !== 'completo') {
    avisosDiagnosticos.push(detalhesCondicoes.join(' '));
  }
  itens.push({
    id: 'condicoes_comerciais',
    titulo: 'Condições comerciais, preços e links',
    nivel: nivelCondicoes,
    resumo: `${vigentes.length} condição(ões) vigente(s), ${comLink.length} link(s) convencional(is) publicado(s) (${versaoComercial.assinatura}).`,
    detalhes: detalhesCondicoes,
    linkCorrecao: '/catalogo',
    rotuloAcao: 'Revisar condições',
  });

  // 6. Taxas publicadas vigentes
  const taxasVigentes = taxas.filter((t) =>
    t.estado === 'publicado' && t.ativo
    && vigente(t.vigencia_inicio, t.vigencia_fim, hoje)
    && vigente(t.promocao_inicio, t.promocao_fim, hoje));
  const nivelTaxas: NivelProntidao = taxasVigentes.length === 0 ? 'atencao' : 'completo';
  if (nivelTaxas !== 'completo') {
    avisosDiagnosticos.push('Nenhuma taxa comercial publicada e vigente no cadastro de Taxas.');
  }
  itens.push({
    id: 'taxas',
    titulo: 'Taxas comerciais vigentes',
    nivel: nivelTaxas,
    resumo: taxasVigentes.length > 0
      ? `${taxasVigentes.length} taxa(s) publicada(s) e vigente(s).`
      : 'Nenhuma taxa publicada vigente; a Maria Clara não poderá informar taxas oficiais.',
    detalhes: taxas.length > 0 && taxasVigentes.length === 0
      ? [`Existem ${taxas.length} taxa(s) cadastrada(s) em rascunho, inativas ou fora de vigência.`]
      : [],
    linkCorrecao: '/taxas',
    rotuloAcao: 'Gerenciar taxas',
  });

  // 7. Canais oficiais validados
  const canaisValidados = canais.filter((c) => c.ativo && c.validado_em);
  const temStoneEncaminhamento = canaisValidados.some((c) =>
    c.marca === 'stone' && (c.finalidade === 'encaminhamento' || c.tipo === 'relacionamento' || c.tipo === 'suporte'));
  const temTonSuporte = canaisValidados.some((c) => c.marca === 'ton');
  let nivelCanais: NivelProntidao = 'completo';
  const detalhesCanais: string[] = [];
  if (canaisValidados.length === 0) {
    nivelCanais = 'bloqueador';
    detalhesCanais.push('Nenhum canal oficial ativo e validado cadastrado.');
  } else if (!temStoneEncaminhamento || !temTonSuporte) {
    nivelCanais = 'atencao';
    if (!temStoneEncaminhamento) detalhesCanais.push('Falta canal oficial validado da Stone para encaminhamento/suporte.');
    if (!temTonSuporte) detalhesCanais.push('Falta canal oficial validado da Ton para suporte a clientes.');
  }
  if (detalhesCanais.length > 0) {
    avisosDiagnosticos.push(detalhesCanais.join(' '));
  }
  itens.push({
    id: 'canais_oficiais',
    titulo: 'Canais oficiais validados',
    nivel: nivelCanais,
    resumo: `${canaisValidados.length} canal(is) ativo(s) e validado(s) (${canais.length} total).`,
    detalhes: detalhesCanais,
    linkCorrecao: '/inteligencia?aba=canais',
    rotuloAcao: 'Validar canais',
  });

  // 8. Inteligência, Prompts e Exemplos de Treinamento
  const conjuntoPublicado = conjuntos.find((c) => c.publicado) ?? null;
  const exemplosAprovados = exemplosTreinamento.filter((e) => e.status === 'aprovado');
  const nivelInteligencia: NivelProntidao = prompts.length === 0 && conjuntos.length === 0
    ? 'bloqueador'
    : 'completo';
  itens.push({
    id: 'inteligencia_treinamento',
    titulo: 'Prompts e Exemplos de treinamento',
    nivel: nivelInteligencia,
    resumo: `${conjuntoPublicado ? `${conjuntoPublicado.codigo} v${conjuntoPublicado.versao} publicado` : `${conjuntos.length} versão(ões) V3 em rascunho`} • ${exemplosAprovados.length} exemplo(s) de treinamento aprovado(s).`,
    detalhes: [
      `${prompts.length} bloco(s) de prompt V2 disponível(is).`,
      'Prompts nunca são publicados automaticamente; a aprovação é sempre manual.',
    ],
    linkCorrecao: '/inteligencia?aba=treinamento',
    rotuloAcao: 'Abrir Maria Clara',
  });

  // 9. Estado da Homologação
  const ultima = execucoes[0] ?? null;
  const resumoUltima = (ultima?.resumo ?? {}) as {
    percentualAprovacao?: number;
    falhasCriticasDeterministicas?: number;
    falhasCriticasAuditor?: number;
    criterios?: { aprovado?: boolean };
  };
  const homologacaoAprovada = Boolean(ultima && ultima.status === 'concluida' && resumoUltima.criterios?.aprovado);
  const versaoDaUltima = (ultima?.configuracao as { versaoComercial?: string } | undefined)?.versaoComercial ?? null;
  const desatualizada = Boolean(homologacaoAprovada && versaoDaUltima && versaoDaUltima !== versaoComercial.assinatura);
  const nivelHomologacao: NivelProntidao = homologacaoAprovada && !desatualizada ? 'completo' : 'atencao';
  itens.push({
    id: 'homologacao',
    titulo: 'Estado da Homologação comercial',
    nivel: nivelHomologacao,
    resumo: !ultima
      ? 'Nenhuma bateria de homologação executada até o momento.'
      : homologacaoAprovada
        ? desatualizada
          ? `Última homologação aprovada (${resumoUltima.percentualAprovacao ?? 0}%), mas o Catálogo mudou desde então.`
          : `Homologação aprovada (${ultima.aprovados}/${ultima.total_cenarios} — ${resumoUltima.percentualAprovacao ?? 0}%).`
        : `Última execução (${ultima.nome}): ${ultima.status} — ${ultima.aprovados} aprovados, ${ultima.reprovados} reprovados, ${ultima.inconclusivos} inconclusivos.`,
    detalhes: ultima
      ? [
          `Versão comercial atual: ${versaoComercial.assinatura}`,
          `Falhas críticas determinísticas: ${resumoUltima.falhasCriticasDeterministicas ?? 0} | Auditor: ${resumoUltima.falhasCriticasAuditor ?? 0}`,
        ]
      : ['Execute uma bateria rápida ou completa após conferir o catálogo e os canais.'],
    linkCorrecao: '/laboratorio?aba=homologacao',
    rotuloAcao: 'Abrir Homologação',
  });

  const resumoContagens = {
    completos: itens.filter((i) => i.nivel === 'completo').length,
    atencao: itens.filter((i) => i.nivel === 'atencao').length,
    bloqueadores: itens.filter((i) => i.nivel === 'bloqueador').length,
  };
  const statusGeral: NivelProntidao = resumoContagens.bloqueadores > 0
    ? 'bloqueador'
    : resumoContagens.atencao > 0 ? 'atencao' : 'completo';

  return {
    geradoEm: new Date().toISOString(),
    statusGeral,
    prontoParaHomologacaoReal: impeditivosHomologacao.length === 0 && resumoContagens.bloqueadores === 0,
    permiteHomologacaoDiagnostica: impeditivosHomologacao.length === 0,
    impeditivosHomologacao,
    avisosDiagnosticos,
    resumoContagens,
    versaoComercial,
    itens,
  };
}
