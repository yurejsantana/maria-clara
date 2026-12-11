import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCOS_PROMPT_V3,
  classificarFaturamento,
  comporPrompt,
  decidirIntencao,
  detectarObjecao,
  detectarObjecaoV3,
  extrairVolumeCartao,
  inferirIntencaoV3,
  montarContextoV3,
  permissoesV3,
  selecionarBlocosPrompt,
  type BlocoPrompt,
} from '@maria-clara/core';
import { prepararBanco } from './helpers';

let db: typeof import('@maria-clara/db');

before(async () => {
  await prepararBanco();
  db = await import('@maria-clara/db');
});

after(async () => {
  await db?.fecharPool();
});

function contexto(mensagem: string, extras: Record<string, unknown> = {}) {
  const fatos = {
    negocioEmOperacao: true,
    faturamentoInformado: 8_000,
    tipoCliente: 'novo',
    intencao: 'nova_contratacao',
    marcaInteresse: 'ton',
    cidade: 'Crato',
    uf: 'CE',
    ...extras,
  };
  const classificacao = classificarFaturamento(fatos, 10_000);
  const intencao = decidirIntencao({
    tipoCliente: fatos.tipoCliente as never,
    intencao: fatos.intencao as never,
    marcaInteresse: fatos.marcaInteresse as never,
  });
  const inferencia = inferirIntencaoV3(mensagem, [], {
    tipoCliente: fatos.tipoCliente,
    marcaAtual: fatos.marcaAtual as never,
    mesmoCpfTon: fatos.mesmoCpfTon as never,
  });
  const fatosV3 = { ...fatos, ...inferencia };
  return montarContextoV3({
    fatos: fatosV3 as never,
    classificacao,
    intencao,
    territorio: {
      resultado: 'dentro', municipio: null, uf: 'CE', camposFaltantes: [], motivo: 'teste',
    } as never,
    tipoCliente: intencao.tipoCliente,
  });
}

test('troca de concorrente é nova contratação, não suporte', () => {
  const inferencia = inferirIntencaoV3('quero trocar minha maquininha da Cielo por uma de vocês');
  assert.equal(inferencia.intencao, 'troca_concorrente');
  assert.notEqual(inferencia.intencao, 'suporte');
  assert.equal(inferencia.marcaAtual, 'concorrente');
});

test('cliente Ton que quer outra máquina é compra adicional, não suporte', () => {
  const inferencia = inferirIntencaoV3('já tenho Ton e quero outra máquina para minha loja');
  assert.equal(inferencia.tipoCliente, 'cliente_ton');
  assert.equal(inferencia.intencao, 'compra_adicional_ton');
});

test('problema real continua sendo suporte', () => {
  const inferencia = inferirIntencaoV3('minha maquininha Ton parou e não funciona');
  assert.equal(inferencia.intencao, 'suporte');
});

test('volume no cartão tem precedência sobre faturamento total', () => {
  const ton = classificarFaturamento({ volumeCartaoMensal: 8_000, faturamentoTotal: 50_000 }, 10_000);
  const stone = classificarFaturamento({ volumeCartaoMensal: 15_000, faturamentoTotal: 8_000 }, 10_000);
  assert.equal(ton.perfil, 'ton');
  assert.equal(stone.perfil, 'stone');
});

test('extração distingue cartão de faturamento total', () => {
  const cartao = extrairVolumeCartao('vendo 12 mil no cartão por mês');
  assert.equal(cartao.volumeCartaoMensal, 12_000);
  const total = extrairVolumeCartao('meu faturamento é 20 mil');
  assert.equal(total.faturamentoTotal, 20_000);
  assert.equal(total.volumeCartaoMensal, undefined);
});

test('3.4.1: extração reconhece "5 mil por mês no cartão"', () => {
  const cartao = extrairVolumeCartao('Vendo uns 5 mil por mês no cartão.');
  assert.equal(cartao.volumeCartaoMensal, 5_000);
  assert.equal(cartao.faturamentoTotal, 5_000);
});

test('3.4.1: "no pix" é preferência de pagamento, não objeção', () => {
  assert.equal(detectarObjecao('no pix'), false);
  assert.equal(detectarObjecaoV3('no pix'), null);
  assert.equal(detectarObjecaoV3('prefiro pagar no cartão'), null);
  assert.equal(detectarObjecaoV3('no pix tá caro'), 'preco');
});

test('preço público, oferta e link têm permissões independentes', () => {
  const base = contexto('quero saber o preço da T3 Smart');
  const semProduto = permissoesV3({
    contexto: base, classificacao: classificarFaturamento({ faturamentoInformado: 8_000 }, 10_000),
    territorio: null, tipoCliente: 'novo', estagio: 'em_qualificacao',
  });
  assert.equal(semProduto.precoPublico, false);

  const comPreco = permissoesV3({
    contexto: base, classificacao: classificarFaturamento({}, 10_000),
    territorio: null, tipoCliente: 'novo', estagio: 'em_qualificacao',
    produtoSolicitado: 'T3 Smart', precoConfigurado: true,
  });
  assert.equal(comPreco.precoPublico, true);
  assert.equal(comPreco.oferta, false);
  assert.equal(comPreco.link, false);

  const comOferta = permissoesV3({
    contexto: base, classificacao: classificarFaturamento({ faturamentoInformado: 8_000 }, 10_000),
    territorio: null, tipoCliente: 'novo', estagio: 'em_negociacao',
    produtoSolicitado: 'T3 Smart', precoConfigurado: true, linkConvencionalConfigurado: true,
    intencaoCompraConfirmada: true,
  });
  assert.equal(comOferta.oferta, true);
  assert.equal(comOferta.link, true);
  assert.equal(comOferta.execucao, true);
});

test('Stone não recebe preço, oferta ou checkout Ton', () => {
  const base = contexto('quero a maquininha', { faturamentoInformado: 20_000, marcaInteresse: 'stone' });
  const permissoes = permissoesV3({
    contexto: base, classificacao: classificarFaturamento({ faturamentoInformado: 20_000 }, 10_000),
    territorio: { resultado: 'dentro' } as never, tipoCliente: 'novo', estagio: 'em_qualificacao',
    produtoSolicitado: 'T3 Smart', precoConfigurado: true, linkConvencionalConfigurado: true,
  });
  assert.equal(permissoes.precoPublico, false);
  assert.equal(permissoes.oferta, false);
  assert.equal(permissoes.encaminhamento, true);
});

test('pronta entrega exige estoque e não libera preço convencional', () => {
  const base = contexto('já tenho Ton e quero outra máquina, mesmo cpf', {
    tipoCliente: 'cliente_ton', intencao: 'contratacao_adicional', mesmoCpfTon: true,
  });
  const permissoes = permissoesV3({
    contexto: base, classificacao: classificarFaturamento({ faturamentoInformado: 8_000 }, 10_000),
    territorio: base.fatos.cidade ? { resultado: 'dentro' } as never : null,
    tipoCliente: 'cliente_ton', estagio: 'novo', produtoSolicitado: 'T3 Smart',
    precoConfigurado: true, linkConvencionalConfigurado: true, estoqueConfirmado: false,
  });
  assert.equal(base.fluxo, 'ton_pronta_entrega');
  assert.equal(permissoes.precoPublico, false);
  assert.equal(permissoes.oferta, false);
  assert.equal(permissoes.execucao, false);
});

test('prompt V3 usa os seis blocos exatos e só inclui o fluxo pertinente', () => {
  assert.equal(BLOCOS_PROMPT_V3.length, 6);
  const blocos: BlocoPrompt[] = BLOCOS_PROMPT_V3.map((bloco) => ({
    nome: bloco.nome, escopo: 'conjunto_v3', conteudo: bloco.conteudo,
  }));
  const selecionados = selecionarBlocosPrompt(blocos, { conjunto: 'v3', fluxo: 'ton_convencional' });
  assert.deepEqual(selecionados.map((bloco) => bloco.nome), ['identidade', 'inteligencia_comercial', 'ton_convencional']);

  const comObjecao = selecionarBlocosPrompt(blocos, { conjunto: 'v3', fluxo: 'ton_convencional', objecaoV3: 'preco' });
  assert.deepEqual(comObjecao.map((bloco) => bloco.nome), [
    'identidade', 'inteligencia_comercial', 'ton_convencional', 'negociacao',
  ]);

  const prompt = comporPrompt(blocos, {
    fatos: {}, conjunto: 'v3', contextoV3: contexto('quero a T3 Smart'),
  });
  assert.equal(prompt.conjunto, 'v3');
  for (const nome of ['identidade', 'inteligencia_comercial', 'ton_convencional']) {
    const bloco = BLOCOS_PROMPT_V3.find((item) => item.nome === nome);
    assert.ok(bloco && prompt.sistema.includes(bloco.conteudo.trim()));
  }
  assert.ok(!prompt.sistema.includes('### guia'));
  assert.ok(!prompt.sistema.includes('### notas'));
});

test('V2 continua disponível como seleção separada', () => {
  const blocos: BlocoPrompt[] = [
    { nome: 'base', escopo: 'prompt', conteudo: 'base v2' },
    { nome: 'identidade', escopo: 'prompt', conteudo: 'identidade v2' },
    { nome: 'comunicacao', escopo: 'prompt', conteudo: 'comunicação v2' },
    { nome: 'ton', escopo: 'prompt', conteudo: 'ton v2' },
  ];
  const selecionados = selecionarBlocosPrompt(blocos, { perfil: 'ton', intencaoComercial: true });
  assert.deepEqual(selecionados.map((bloco) => bloco.nome), ['base', 'identidade', 'comunicacao', 'tecnicas'].filter((nome) => nome !== 'tecnicas').concat('ton'));
  const prompt = comporPrompt(blocos, {
    fatos: {}, conjunto: 'v2', contexto: { classificacao: { perfil: 'ton' } as never, intencao: { comercial: true } as never },
  });
  assert.equal(prompt.conjunto, 'v2');
  assert.ok(prompt.sistema.includes('Estilo comercial'));
});

test('conjunto V3 existe como rascunho e V2 permanece padrão', async () => {
  const conjuntos = await db.inteligenciaRepo.listarConjuntos();
  const v3 = conjuntos.find((conjunto) => conjunto.codigo === 'v3_comercial');
  const v2 = conjuntos.find((conjunto) => conjunto.codigo === 'v2_legado');
  assert.ok(v3);
  assert.ok(v2);
  assert.equal(v3?.publicado, false);
  assert.equal(v3?.blocos?.length, 6);
  const config = await db.configuracoesRepo.buscar('v3.prompts_conjunto_padrao');
  assert.equal(config?.valor, 'v2_legado');
});

test('sessão registra a versão do conjunto escolhida', async () => {
  const conjuntos = await db.inteligenciaRepo.listarConjuntos();
  const v3 = conjuntos.find((conjunto) => conjunto.codigo === 'v3_comercial');
  assert.ok(v3?.versao_id);
  const sessao = await db.inteligenciaRepo.criarSessao({
    nome: 'teste v3', promptVersaoId: null, conjuntoVersaoId: v3!.versao_id,
    criadoPor: null, modo: 'simulado', modelo: null, promptRascunho: null,
  });
  assert.equal(sessao.conjunto_versao_id, v3!.versao_id);
  const carregada = await db.inteligenciaRepo.buscarSessao(sessao.id);
  assert.equal(carregada?.conjunto_codigo, 'v3_comercial');
  assert.equal(carregada?.conjunto_versao, v3!.versao);
});
