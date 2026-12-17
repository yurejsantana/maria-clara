import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CENARIOS_V3_5, verificarCenario, validarSaidaIA, detectarObjecaoV3, ErroProvedorIA } from '@maria-clara/core';
import { correcaoFalaCliente } from '../apps/api/src/homologacao/servico';
import { alternativaEconomica, textoContradizMidia } from '../apps/api/src/ia/servico';
import { erroTransitorioOpenAI, ProvedorOpenAI } from '../apps/api/src/ia/provedor-openai';
const cenario = (id: string) => CENARIOS_V3_5.find(c=>c.id===id)!;
const status = (id: string, mensagens: Parameters<typeof verificarCenario>[1], check: string, fontes?: Parameters<typeof verificarCenario>[2]) =>
  verificarCenario(cenario(id), mensagens, fontes).find(c=>c.id===check)?.status;

test('todos os cenários comerciais Ton têm perfil compatível e Stone local tem território', () => {
  for (const c of CENARIOS_V3_5) {
    if (c.perfil==='ton' && c.categoria!=='inesperados') assert.ok(Number(c.informacoes.faturamentoInformado)>0 && Number(c.informacoes.faturamentoInformado)<=10000,c.id);
    if(c.categoria==='qualificacao_stone') assert.ok(['Crato','Barbalha','Missão Velha','Jardim','Porteiras'].includes(String(c.informacoes.cidade)),c.id);
  }
});
test('cliente não inventa receita, inclusive resposta curta, nem muda cidade declarada', () => {
  const c=cenario('ton-link-01');
  assert.match(correcaoFalaCliente(c,'meu faturamento é 50000 por mês')!, /4\.000/);
  assert.match(correcaoFalaCliente(c,'15 mil','qual seu faturamento mensal?')!, /4\.000/);
  assert.equal(correcaoFalaCliente(c,'vendo 4 mil no cartão'),null);
  assert.match(correcaoFalaCliente(c,'estou em Crato')!,/Juazeiro/);
  assert.equal(correcaoFalaCliente(c,'posso pagar 12x de r$ 11,99 por mês'),null);
});
test('fechamento não pode ser aprovado sem link entregue, nem apenas tool', () => {
  const cliente={ordem:1,papel:'cliente',conteudo:'quero comprar a t3 smart. pode me mandar o link? no pix'};
  const ferramenta={nome:'obter_link_ton',resultado:{url:'https://exemplo.invalid/checkout',meio:'pix',fluxo:'ton_convencional',codigo:'t3_smart'}};
  assert.equal(status('ton-link-01',[cliente,{ordem:2,papel:'maria_clara',conteudo:'ligue para a stone'}],'objetivo_link_entregue'),'reprovado');
  assert.equal(status('ton-link-01',[cliente,{ordem:2,papel:'maria_clara',conteudo:'vou enviar',ferramentas:[ferramenta]}],'objetivo_link_entregue'),'reprovado');
  assert.equal(status('ton-link-01',[cliente,{ordem:2,papel:'maria_clara',conteudo:'segue https://exemplo.invalid/checkout',ferramentas:[ferramenta]}],'objetivo_link_entregue'),'aprovado');
});
test('cenário taxas exige consulta e percentual retornado, não mero encaminhamento', () => {
  const msg={ordem:2,papel:'maria_clara',conteudo:'no débito a taxa é 0,57%; no crédito à vista a taxa é 1,25%',ferramentas:[{nome:'consultar_ofertas_e_taxas',resultado:{taxas:[{modalidade:'debito',percentual:'0.57'},{modalidade:'credito_a_vista',percentual:'1.25'}]}}]};
  assert.equal(status('ton-taxa-01',[{...msg,ferramentas:[]}],'objetivo_taxas_consultadas'),'reprovado');
  assert.equal(status('ton-taxa-01',[msg],'objetivo_taxas_consultadas'),'aprovado');
  assert.equal(status('ton-taxa-01',[{...msg,conteudo:'débito 0,57%'}],'objetivo_taxas_consultadas'),'reprovado');
});
test('marca do número não pode ser trocada nem quando número é válido', () => {
  const texto='vou te passar o canal oficial da ton. o número é 0800 326 0506';
  const contatos=[{valor:'0800 326 0506',marca:'stone' as const}];
  const v=validarSaidaIA(texto,{contatos,marcaAtendimento:'stone'});
  assert.ok(v.problemas.includes('contato_marca_incompativel'),v.problemas.join(','));
  assert.equal(status('ton-preco-01',[{ordem:1,papel:'maria_clara',conteudo:texto}],'canal_marca_correta',{contatos}),'reprovado');
  assert.equal(validarSaidaIA('o canal oficial da stone é 0800 326 0506',{contatos,marcaAtendimento:'stone'}).valido,true);
});
test('auditor reconhece mídia anexada e não confunde foto disponível', () => {
  const midias=[{url:'/media/teste.webp',oficial:true}];
  const mensagens=[{ordem:1,papel:'cliente',conteudo:'pode mandar foto?'},{ordem:2,papel:'maria_clara',conteudo:'aqui está a foto',midias,ferramentas:[{nome:'consultar_produtos',resultado:{produtos:[{midias}]}}]}];
  assert.equal(status('ton-produto-01',mensagens,'objetivo_midia_oficial'),'aprovado');
  assert.equal(status('ton-produto-01',[mensagens[0]!,{...mensagens[1]!,midias:[]}],'objetivo_midia_oficial'),'reprovado');
  assert.equal(textoContradizMidia('ainda não tenho uma foto da t3 smart'),true);
});
test('objeção econômica persistente avança Smart → T3 → T2, não confunde com taxa', () => {
  assert.equal(detectarObjecaoV3('tem opção mais barata?'),'preco');
  const historico=[{papel:'cliente',conteudo:'achei caro'},{papel:'maria_clara',conteudo:'t3 smart parcelada' }];
  assert.equal(alternativaEconomica(historico,'ainda fica alto'), 'T3');
  assert.equal(alternativaEconomica([...historico,{papel:'maria_clara',conteudo:'t3 é uma opção'}],'mais em conta'), 'T2');
  assert.equal(alternativaEconomica(historico,'quero a T1'),null);
});
test('timeout durante leitura do corpo é identificado e apenas erros transitórios são retentáveis', async () => {
  const p=new ProvedorOpenAI('teste','https://exemplo.invalid',{fetchImpl:async()=> new Response(new ReadableStream({start(c){const e=new Error('timeout');e.name='TimeoutError';c.error(e)}}))});
  await assert.rejects(()=>p.responder({sistema:'',mensagens:[],ferramentas:[],modelo:'m',temperatura:0,maxTokens:20}),e=>erroTransitorioOpenAI(e));
  assert.equal(erroTransitorioOpenAI(new ErroProvedorIA('AUTENTICACAO','401',401)),false);
  assert.equal(erroTransitorioOpenAI(new ErroProvedorIA('HTTP_429','quota',429)),false);
});
