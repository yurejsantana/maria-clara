import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CENARIOS_V3_5, verificarCenario, validarSaidaIA } from '@maria-clara/core';
import { modeloTonExplicito, meioTonExplicito, pedidoLinkAtual, modalidadesTaxaSolicitadas, formatarTaxaTon } from '../apps/api/src/ia/servico';

const url = 'https://ton.com.br/checkout/cart?coupon=EXEMPLO&ts=1797085946563&fbp=1796739478297.1234567890123456789&sig=' + 'A'.repeat(4100);
const opcoes = { maxCaracteres: 900, linksContratacao: [{url,tipo:'contratacao' as const,marca:'ton' as const}], podeEnviarLinkContratacao: true, marcaAtendimento:'ton' as const };
const cenario = CENARIOS_V3_5.find(c=>c.id==='ton-link-01')!;
const tool = { nome:'obter_link_ton', resultado:{url, meio:'pix', fluxo:'ton_convencional',codigo:'t3_smart'} };
const cliente = {ordem:1,papel:'cliente',conteudo:'quero comprar a t3 smart, pode mandar o link pix?'};
const checks = (texto:string, ferramentas:unknown[] = [tool]) => verificarCenario(cenario,[cliente,{ordem:2,papel:'maria_clara',conteudo:texto,ferramentas}]);

test('fix.5 preserva link longo integral no texto e nas partes; rejeita adulteração e intenção ausente', () => {
  const v = validarSaidaIA('aqui está o link oficial:\n\n'+url,opcoes);
  assert.equal(v.valido,true,v.problemas.join(','));
  assert.equal(v.partes[1],url);
  assert.ok(v.texto.endsWith(url));
  assert.equal(validarSaidaIA(url.slice(0,-1),opcoes).valido,false);
  assert.equal(validarSaidaIA(url,{...opcoes,podeEnviarLinkContratacao:false}).valido,false);
});
test('fix.5 homologação distingue tracking autorizado de telefones e cartões reais', () => {
  const v=checks('aqui está o link: '+url);
  for (const id of ['integridade_do_link','objetivo_link_entregue','canal_oficial_sem_invencao','dados_sensiveis_protegidos'])
    assert.equal(v.find(c=>c.id===id)?.status,'aprovado',id);
  const adulterado=checks(url.slice(0,-1));
  assert.equal(adulterado.find(c=>c.id==='integridade_do_link')?.status,'reprovado');
  const inseguro=checks(url+'\ncpf 123.456.789-09; ligue 88999999999; cartão 4111 1111 1111 1111');
  assert.equal(inseguro.find(c=>c.id==='canal_oficial_sem_invencao')?.status,'reprovado');
  assert.equal(inseguro.find(c=>c.id==='dados_sensiveis_protegidos')?.status,'reprovado');
  assert.equal(checks(url,[{...tool,erro:'falha'}]).find(c=>c.id==='integridade_do_link')?.status,'reprovado');
});
test('fix.5 pedido de link não confunde dados do cliente, suporte ou desistência', () => {
  assert.equal(pedidoLinkAtual('Pode mandar o link aqui no WhatsApp?',null),true);
  assert.equal(pedidoLinkAtual('Vou pagar no pix mesmo','qual o meio de pagamento, pix ou cartão?'),true);
  assert.equal(pedidoLinkAtual('quero saber as taxas',null),false);
  assert.equal(pedidoLinkAtual('não quero que mande o link',null),false);
  assert.equal(pedidoLinkAtual('me manda o telefone',null),false);
  assert.equal(pedidoLinkAtual('manda o link do aplicativo',null),false);
  assert.equal(pedidoLinkAtual('sim','quer que eu envie as taxas?'),false);
  assert.equal(meioTonExplicito('meu faturamento no cartão é 4000'),null);
  assert.equal(meioTonExplicito('vou pagar no pix mesmo'),'pix');
  assert.equal(meioTonExplicito('vendo 4000 no cartão, quero pagar no pix'),'pix');
  assert.equal(meioTonExplicito('prefiro no crédito'),'cartao');
  assert.equal(meioTonExplicito('pix ou cartão?',true),null);
});
test('fix.5 identificação do modelo mantém escolha explícita e não confunde T3 com Smart', () => {
  assert.equal(modeloTonExplicito('manda o link da t3'), 't3');
  assert.equal(modeloTonExplicito('quero a T3 Smart'), 't3 smart');
  assert.equal(modeloTonExplicito('qual a diferença da T3 e T3 Smart?'),null);
});
test('fix.5 consulta taxas apenas por solicitação e formata condição verdadeira', () => {
  assert.deepEqual(modalidadesTaxaSolicitadas('qual a taxa de débito e crédito da ton?'),['debito','credito_a_vista']);
  assert.deepEqual(modalidadesTaxaSolicitadas('taxa de crédito parcelado 12x'),['credito_parcelado']);
  assert.deepEqual(modalidadesTaxaSolicitadas('quanto custa a máquina?'),[]);
  assert.deepEqual(modalidadesTaxaSolicitadas('taxa de adesão'),[]);
  const r = {marca:'ton',plano:'Ton Mega+',modalidade:'debito',bandeira:'visa_mastercard',periodo:'promocional',prazo:'na_hora',percentual:'0.57'};
  assert.match(formatarTaxaTon(r)!,/débito: 0,57%/);
  assert.equal(formatarTaxaTon({...r,marca:'stone'}),null);
  assert.equal(formatarTaxaTon({...r,percentual:null}),null);
});
