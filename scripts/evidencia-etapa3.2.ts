import {
  comporPrompt,
  estimarTokens,
  FERRAMENTAS_IA,
  selecionarFerramentas,
  type BlocoPrompt,
} from '@maria-clara/core';

/**
 * Comparação estática e reproduzível. Não é uma medição da OpenAI: usa o mesmo
 * estimador local do projeto (caracteres / 4) para isolar o efeito da composição.
 */
const blocos: BlocoPrompt[] = [
  { nome: 'base', escopo: 'base', conteudo: 'base '.repeat(250) },
  { nome: 'identidade', escopo: 'base', conteudo: 'identidade e limites '.repeat(250) },
  { nome: 'comunicacao', escopo: 'base', conteudo: 'comunicação natural e breve '.repeat(300) },
  { nome: 'ton', escopo: 'ton', conteudo: 'instruções ton '.repeat(600) },
  { nome: 'stone', escopo: 'stone', conteudo: 'instruções stone '.repeat(600) },
  { nome: 'tecnicas', escopo: 'base', conteudo: 'técnicas comerciais '.repeat(350) },
  { nome: 'objecoes', escopo: 'base', conteudo: 'objeções e respostas '.repeat(350) },
];

const historicoAntigo = Array.from({ length: 12 }, (_, indice) => ({
  papel: indice % 2 === 0 ? 'cliente' : 'maria_clara',
  conteudo: `mensagem de histórico ${indice + 1} `.repeat(18),
}));
const historicoNovo = historicoAntigo.slice(-8).map((item) => ({
  ...item,
  conteudo: item.conteudo.slice(0, 700),
}));

const fatos = { cidade: 'fortaleza', negocioEmOperacao: true, faturamentoInformado: 15_000, marcaInteresse: 'stone' };
const contextoStoneSemTerritorio = {
  classificacao: { perfil: 'stone', status: 'definido', motivo: 'faturamento_informado' },
  intencao: { comercial: true, intencao: 'nova_contratacao' },
  territorio: { resultado: 'desconhecido' },
  funil: 'stone',
  estagioAtual: 'novo',
  proximaAcao: 'esclarecer_cidade',
  camposFaltantes: ['cidade'],
} as never;

const sistemaAntigo = [
  ...blocos.map((bloco) => `### ${bloco.nome}\n${bloco.conteudo}`),
  JSON.stringify({ fatos, contexto: contextoStoneSemTerritorio, memoria: { ...fatos, correcoes: [] }, resumo: 'resumo longo '.repeat(100), ferramentas: FERRAMENTAS_IA }),
].join('\n');
const promptNovo = comporPrompt(blocos, {
  fatos,
  contexto: contextoStoneSemTerritorio,
  memoria: { ...fatos, correcoes: [{ campo: 'cidade', anterior: 'crato', novo: 'fortaleza', em: '2026-12-09' }] },
  resumo: 'resumo curto '.repeat(40),
  ferramentas: [{ nome: 'consultar_regras_comerciais', erro: null, resultado: '{"proximaAcao":"esclarecer_cidade"}' }],
  objecao: false,
});
const ferramentasNovas = selecionarFerramentas({
  perfil: 'stone', intencaoComercial: true, podeApresentarOferta: false,
});

const antes = estimarTokens(JSON.stringify({ sistema: sistemaAntigo, mensagens: historicoAntigo, ferramentas: FERRAMENTAS_IA }));
const depois = estimarTokens(JSON.stringify({ sistema: promptNovo.sistema, mensagens: historicoNovo, ferramentas: ferramentasNovas }));

console.log(JSON.stringify({
  metodo: 'estimativa local por caracteres/4; não representa cobrança da OpenAI',
  antesTokens: antes,
  depoisTokens: depois,
  reducaoPercentual: Number((((antes - depois) / antes) * 100).toFixed(1)),
  blocosAntes: blocos.map((bloco) => bloco.nome),
  blocosDepois: promptNovo.blocos,
  ferramentasAntes: FERRAMENTAS_IA.length,
  ferramentasDepois: ferramentasNovas.map((ferramenta) => ferramenta.name),
  historicoMensagensAntes: historicoAntigo.length,
  historicoMensagensDepois: historicoNovo.length,
}, null, 2));
