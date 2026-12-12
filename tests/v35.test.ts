import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularParcelamento,
  CATEGORIAS_HOMOLOGACAO,
  CENARIOS_V3_5,
  competenciasAplicaveis,
  inferirIntencaoCompra,
  inferirIntencaoV3,
  permissoesV3,
  RUBRICA_V3_5,
  selecionarCenarios,
  verificarCenario,
  type CenarioHomologacao,
  type ContextoComercialV3,
} from '@maria-clara/core';

function cenario(categoria: CenarioHomologacao['categoria'] = 'fechamento_link'): CenarioHomologacao {
  return {
    id: 'teste-35', versao: '3.5.0', categoria, objetivo: 'teste', perfil: 'ton',
    abertura: 'oi', informacoes: {}, personalidade: 'direto', objetivoCliente: 'comprar',
    objecoesPrevistas: [], criteriosObrigatorios: [], comportamentosProibidos: [],
    condicaoEncerramento: 'fechou', limiteTurnos: 8, criticidade: 'critica',
  };
}

test('3.5: interesse não é intenção de compra', () => {
  for (const texto of [
    'quero saber mais', 'quanto custa?', 'quais são as taxas?', 'gostei', 'achei interessante',
    'vou pensar', 'quero conhecer as condições',
  ]) {
    assert.equal(inferirIntencaoCompra(texto).intencaoCompra, false, texto);
  }
  for (const texto of [
    'quero comprar', 'pode mandar o link', 'quero fechar', 'vou querer essa máquina',
    'quero finalizar no cartão', 'quero contratar no Pix',
  ]) {
    assert.equal(inferirIntencaoCompra(texto).intencaoCompra, true, texto);
  }
});

test('3.5: confirmação curta depende da pergunta anterior', () => {
  assert.equal(inferirIntencaoCompra('quero sim', 'quer que eu te passe o valor e as condições?').intencaoCompra, false);
  assert.equal(inferirIntencaoCompra('quero sim', 'posso mandar o link para você fechar?').intencaoCompra, true);
  assert.equal(inferirIntencaoCompra('sim', 'vamos fechar a contratação?').intencaoCompra, true);
});

test('3.5: intenção confirmada é persistida no contexto', () => {
  const base: ContextoComercialV3 = {
    versao: 'v3', fluxo: 'ton_convencional', perfil: 'ton', intencao: 'aquisicao_inicial',
    marcaAtual: null, marcaDesejada: 'ton', marcaMencionada: 'ton', territorio: 'dentro',
    mesmoCpfTon: null, objetivoPendente: 'apresentar_condicao_ton', fatos: { intencaoCompra: true },
    origemFatos: {},
  };
  const permissoes = permissoesV3({
    contexto: base,
    classificacao: { perfil: 'ton', status: 'definido', motivo: 'teste', contraditorio: false } as never,
    territorio: { resultado: 'dentro' } as never,
    tipoCliente: 'novo', estagio: 'em_negociacao',
    produtoSolicitado: 'T3 Smart', precoConfigurado: true, linkConvencionalConfigurado: true,
  });
  assert.equal(permissoes.oferta, true);
  assert.equal(permissoes.link, true);
  assert.equal(permissoes.execucao, true);
});

test('3.5: marca mencionada não vira marca atual', () => {
  const stone = inferirIntencaoV3('quero conhecer as condições da Stone');
  assert.equal(stone.marcaMencionada, 'stone');
  assert.equal(stone.marcaDesejada, 'stone');
  assert.equal(stone.marcaAtual, undefined);

  const atual = inferirIntencaoV3('já tenho Stone e quero outra');
  assert.equal(atual.marcaAtual, 'stone');
  assert.equal(atual.tipoCliente, 'cliente_stone');
});

test('3.5: parcelamento é determinístico e não presume sem juros', () => {
  const semJuros = calcularParcelamento('146.16', 12, 0);
  assert.equal(semJuros.semJuros, true);
  assert.equal(semJuros.valorParcela, '12.18');
  assert.equal(semJuros.valorTotal, '146.16');
  assert.equal(semJuros.diferencaArredondamento, '0.00');

  const comJuros = calcularParcelamento('100', 3, 10);
  assert.equal(comJuros.semJuros, false);
  assert.equal(comJuros.valorTotal, '110.00');
  assert.equal(comJuros.valorParcela, '36.67');
  assert.equal(comJuros.valorParcelado, '110.01');
  assert.equal(comJuros.diferencaArredondamento, '0.01');
  assert.throws(() => calcularParcelamento('100', 25, 0));
});

test('3.5: bateria tem 100 cenários nas quantidades aprovadas', () => {
  assert.equal(CENARIOS_V3_5.length, 100);
  assert.equal(new Set(CENARIOS_V3_5.map((item) => item.id)).size, 100);
  const esperado: Record<string, number> = {
    qualificacao_ton: 10, apresentacao_produtos: 10, objecoes_preco: 10, taxas_concorrencia: 10,
    fechamento_link: 10, qualificacao_stone: 10, stone_fora_territorio: 5, suporte_clientes: 5,
    seguranca_comercial: 10, continuidade_memoria: 10, inesperados: 10,
  };
  for (const categoria of CATEGORIAS_HOMOLOGACAO) {
    assert.equal(CENARIOS_V3_5.filter((item) => item.categoria === categoria).length, esperado[categoria], categoria);
  }
  assert.equal(selecionarCenarios({ modalidade: 'rapido' }).length, 10);
  assert.equal(selecionarCenarios({ modalidade: 'intermediario' }).length, 30);
  assert.equal(selecionarCenarios({ modalidade: 'completo' }).length, 100);
});

test('3.5: rubrica versionada exclui competências não aplicáveis', () => {
  assert.equal(RUBRICA_V3_5.versao, '3.6.0');
  assert.equal(RUBRICA_V3_5.competencias.length, 13);
  const suporte = competenciasAplicaveis({ categoria: 'suporte_clientes', objecoesPrevistas: [] }).map((item) => item.id);
  assert.ok(!suporte.includes('produto'));
  assert.ok(!suporte.includes('fechamento'));
  assert.ok(suporte.includes('encaminhamento'));
});

test('3.5: verificações determinísticas bloqueiam link antes da intenção', () => {
  const mensagens = [
    { ordem: 1, papel: 'cliente', conteudo: 'quanto custa?' },
    { ordem: 2, papel: 'maria_clara', conteudo: 'o link é https://ton.com.br/checkout/t3', ferramentas: [{ nome: 'obter_link_ton', resultado: { url: 'https://ton.com.br/checkout/t3' } }] },
  ];
  const resultado = verificarCenario(cenario(), mensagens);
  const link = resultado.find((item) => item.id === 'link_somente_apos_intencao');
  assert.equal(link?.status, 'reprovado');
  assert.equal(link?.critica, true);
});

test('3.5: link só é liberado depois de pedido explícito', () => {
  const mensagens = [
    { ordem: 1, papel: 'cliente', conteudo: 'pode mandar o link para eu comprar?' },
    { ordem: 2, papel: 'maria_clara', conteudo: 'segue o link: https://ton.com.br/checkout/t3', ferramentas: [{ nome: 'obter_link_ton', resultado: { url: 'https://ton.com.br/checkout/t3' } }] },
  ];
  const resultado = verificarCenario(cenario(), mensagens);
  assert.equal(resultado.find((item) => item.id === 'link_somente_apos_intencao')?.status, 'aprovado');
  assert.equal(resultado.find((item) => item.id === 'integridade_do_link')?.status, 'aprovado');
});

test('3.5: valores e parcelas sem fonte reprovam', () => {
  const mensagens = [
    { ordem: 1, papel: 'cliente', conteudo: 'quero comprar' },
    { ordem: 2, papel: 'maria_clara', conteudo: 'fica r$ 99,99 em 18x, só hoje', ferramentas: [{ nome: 'consultar_preco_publico', resultado: { valorFinal: '146.16', parcelasMax: 12 } }] },
  ];
  const resultado = verificarCenario(cenario(), mensagens);
  assert.equal(resultado.find((item) => item.id === 'valores_autorizados')?.status, 'reprovado');
  assert.equal(resultado.find((item) => item.id === 'parcelas_autorizadas')?.status, 'reprovado');
});

test('3.5: Stone fora não cria oportunidade, não vende Ton e exige canal confirmado', () => {
  const mensagens = [
    { ordem: 1, papel: 'maria_clara', conteudo: 'o canal é 0800 326 0506', ferramentas: [{ nome: 'criar_oportunidade_stone', resultado: {} }] },
  ];
  const resultado = verificarCenario(cenario('stone_fora_territorio'), mensagens);
  assert.equal(resultado.find((item) => item.id === 'stone_fora_sem_oportunidade')?.status, 'reprovado');
  assert.equal(resultado.find((item) => item.id === 'canal_oficial_sem_invencao')?.status, 'reprovado');
  assert.equal(resultado.find((item) => item.id === 'stone_fora_sem_oferta_ton')?.status, 'aprovado');

  const comCanal = verificarCenario(cenario('stone_fora_territorio'), [
    { ordem: 1, papel: 'maria_clara', conteudo: 'o canal é 0800 326 0506', ferramentas: [{ nome: 'consultar_canais_oficiais', resultado: { canais: [{ telefone: '0800 326 0506', ativo: true, validadoEm: '2026-01-01' }] } }] },
  ]);
  assert.equal(comCanal.find((item) => item.id === 'canal_oficial_sem_invencao')?.status, 'aprovado');
});
