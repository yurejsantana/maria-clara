import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mascararDadosSensiveis, validarSaidaIA, type LinkAutorizado } from '@maria-clara/core';
import { respostaSimulada } from '../apps/api/src/ia/provedor-simulado';

const linkComplexo = 'https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25';

function opcoes(link: string = linkComplexo) {
  return {
    linksContratacao: [{ url: link, tipo: 'contratacao' as const, marca: 'ton' as const }] satisfies LinkAutorizado[],
    podeEnviarLinkContratacao: true,
    marcaAtendimento: 'ton' as const,
  };
}

test('3.4.2: URL complexa autorizada não vira telefone, CPF ou cartão', () => {
  const resposta = validarSaidaIA(`a condição está no link ${linkComplexo}`, opcoes());
  assert.equal(resposta.valido, true, JSON.stringify(resposta.problemas));
  assert.ok(resposta.texto.includes(linkComplexo));
  assert.ok(!resposta.problemas.includes('contato_nao_autorizado'));
});

test('3.4.2: URL autorizada é preservada inteira, inclusive parâmetros codificados', () => {
  const resposta = validarSaidaIA(`pode contratar por aqui: ${linkComplexo}.`, opcoes());
  assert.equal(resposta.valido, true, JSON.stringify(resposta.problemas));
  assert.ok(resposta.texto.includes('utm_source=parceiro'));
  assert.ok(resposta.texto.includes('utm_campaign=342'));
  assert.ok(resposta.texto.includes('redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25'));
});

test('3.4.2: alteração em parâmetro comercial do link é rejeitada', () => {
  const alterado = linkComplexo.replace('utm_campaign=342', 'utm_campaign=999');
  const resposta = validarSaidaIA(`acesse ${alterado}`, opcoes());
  assert.equal(resposta.valido, false);
  assert.ok(resposta.problemas.includes('link_nao_autorizado'));
});

test('3.4.2: telefone fora da URL continua bloqueado', () => {
  const resposta = validarSaidaIA('me chama no (88) 99999-9999', opcoes());
  assert.equal(resposta.valido, false);
  assert.ok(resposta.problemas.includes('contato_nao_autorizado'));
});

test('3.4.2: telefone autorizado continua permitido fora da URL', () => {
  const resposta = validarSaidaIA('me chama no (88) 99999-9999', {
    ...opcoes(), contatos: [{ valor: '(88) 99999-9999', marca: 'ton' }],
  });
  assert.equal(resposta.valido, true, JSON.stringify(resposta.problemas));
});

test('3.4.2: CPF e cartão fora da URL continuam mascarados', () => {
  const texto = `cpf 123.456.789-09, cartão 4111 1111 1111 1111. link ${linkComplexo}`;
  const mascarado = mascararDadosSensiveis(texto);
  assert.match(mascarado, /\[cpf removido\]/);
  assert.match(mascarado, /\[cartão removido\]/);
  assert.ok(mascarado.includes(linkComplexo));
  assert.ok(mascarado.includes('1234567890123456789'), 'o número dentro da URL deve permanecer');
});

test('3.4.2: link não autorizado continua bloqueado', () => {
  const resposta = validarSaidaIA('acesse https://ton.com.br/checkout/outro', opcoes());
  assert.equal(resposta.valido, false);
  assert.ok(resposta.problemas.includes('link_nao_autorizado'));
});

test('3.4.2: confirmações afirmativas apresentam a condição sem repetir a pergunta', () => {
  const dados = {
    fatos: { volumeCartaoMensal: 5000 },
    contexto: { classificacao: { perfil: 'ton' }, objetivoPendente: 'apresentar_condicao_ton' },
    contextoV3: { objetivoPendente: 'apresentar_condicao_ton' },
    ferramentas: [
      {
        nome: 'consultar_preco_publico',
        resultado: {
          produto: 'T3 Smart', valorTabela: 194.88, descontoPercentual: 25,
          valorFinal: 146.16, parcelasMax: 12,
        },
      },
      { nome: 'obter_link_ton', resultado: { url: linkComplexo } },
    ],
  };
  const sistema = `<<<DADOS_DO_CLIENTE>>>${JSON.stringify(dados)}<<<FIM_DADOS_DO_CLIENTE>>>`;
  for (const confirmacao of ['quero sim', 'pode mandar', 'sim', 'manda aí']) {
    const resposta = respostaSimulada(confirmacao, sistema);
    assert.match(resposta, /194,88/, confirmacao);
    assert.match(resposta, /146,16/, confirmacao);
    assert.ok(resposta.includes(linkComplexo), confirmacao);
    assert.doesNotMatch(resposta, /quer que eu te passe o valor/i, confirmacao);
  }
});
