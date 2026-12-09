import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErroProvedorIA } from '@maria-clara/core';
import { ProvedorOpenAI } from '../apps/api/src/ia/provedor-openai';

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
}

test('extração OpenAI usa JSON schema e valida os fatos retornados', async () => {
  let corpo: Record<string, unknown> | null = null;
  const provedor = new ProvedorOpenAI('chave-de-teste', 'https://api.openai.com/v1', {
    fetchImpl: async (_url, init) => {
      corpo = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return resposta({
        output_text: JSON.stringify({ cidade: 'crato', faturamentoProjetado: 20000, negocioEmOperacao: false }),
        usage: { input_tokens: 120, output_tokens: 30 },
      });
    },
  });

  const resultado = await provedor.extrairFatos({
    mensagem: 'vou abrir meu negócio em crato, projetei 20 mil', memoria: null,
    modelo: 'gpt-4.1-mini', maxTokens: 400,
  });

  assert.equal(resultado.fatos.faturamentoProjetado, 20000);
  assert.equal(resultado.tokensEntrada, 120);
  assert.equal(resultado.tokensSaida, 30);
  assert.equal(resultado.simulado, false);
  const formato = (corpo as unknown as { text: { format: { type: string; strict: boolean } } }).text.format;
  assert.equal(formato.type, 'json_schema');
  assert.equal(formato.strict, true);
  assert.match(String((corpo as unknown as { instructions: string }).instructions), /não classifique/i);
});

test('adaptador devolve múltiplas ferramentas e continua o contexto com todos os resultados', async () => {
  const corpos: Array<Record<string, unknown>> = [];
  const provedor = new ProvedorOpenAI('chave-de-teste', 'https://api.openai.com/v1', {
    fetchImpl: async (_url, init) => {
      corpos.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (corpos.length === 1) {
        return resposta({
          id: 'resp-1', status: 'completed',
          output: [
            { type: 'function_call', name: 'extrair_informacoes', arguments: '{"faturamentoInformado":20000}', call_id: 'c1' },
            { type: 'function_call', name: 'consultar_regras_comerciais', arguments: '{}', call_id: 'c2' },
          ],
          usage: { input_tokens: 200, output_tokens: 40 },
        });
      }
      return resposta({ output_text: 'tudo certo', usage: { input_tokens: 300, output_tokens: 10 } });
    },
  });

  const primeira = await provedor.responder({
    sistema: 'sistema', mensagens: [{ papel: 'cliente', conteudo: 'quero stone' }], ferramentas: [],
    modelo: 'gpt-4.1-mini', temperatura: 0.2, maxTokens: 300,
  });
  assert.equal(primeira.ferramentas.length, 2);

  await provedor.responder({
    sistema: 'sistema', mensagens: [{ papel: 'cliente', conteudo: 'quero stone' }], ferramentas: [],
    modelo: 'gpt-4.1-mini', temperatura: 0.2, maxTokens: 300,
    continuacao: {
      saidaAnterior: primeira.bruto,
      resultados: [
        { chamadaId: 'c1', nome: 'extrair_informacoes', resultado: { fatos: { faturamentoInformado: 20000 } } },
        { chamadaId: 'c2', nome: 'consultar_regras_comerciais', resultado: { perfil: 'stone' } },
      ],
    },
  });

  const entrada = corpos[1]?.input as Array<Record<string, unknown>>;
  assert.equal(entrada.filter((item) => item.type === 'function_call_output').length, 2);
  assert.ok(entrada.some((item) => item.call_id === 'c1'));
  assert.ok(entrada.some((item) => item.call_id === 'c2'));
});

test('adaptador distingue autenticação, timeout e resposta incompleta', async () => {
  const autenticacao = new ProvedorOpenAI('chave', 'https://api.openai.com/v1', {
    fetchImpl: async () => resposta({ error: { message: 'chave inválida' } }, 401),
  });
  await assert.rejects(
    () => autenticacao.responder({ sistema: 's', mensagens: [], ferramentas: [], modelo: 'm', temperatura: 0, maxTokens: 10 }),
    (erro: unknown) => erro instanceof ErroProvedorIA && erro.codigo === 'AUTENTICACAO' && erro.statusHttp === 401,
  );

  const timeout = new ProvedorOpenAI('chave', 'https://api.openai.com/v1', {
    fetchImpl: async () => { const erro = new Error('tempo'); erro.name = 'TimeoutError'; throw erro; },
  });
  await assert.rejects(
    () => timeout.responder({ sistema: 's', mensagens: [], ferramentas: [], modelo: 'm', temperatura: 0, maxTokens: 10 }),
    (erro: unknown) => erro instanceof ErroProvedorIA && erro.codigo === 'TIMEOUT',
  );

  const incompleta = new ProvedorOpenAI('chave', 'https://api.openai.com/v1', {
    fetchImpl: async () => resposta({
      status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' },
      usage: { input_tokens: 90, output_tokens: 10 },
    }),
  });
  await assert.rejects(
    () => incompleta.responder({ sistema: 's', mensagens: [], ferramentas: [], modelo: 'm', temperatura: 0, maxTokens: 10 }),
    (erro: unknown) => erro instanceof ErroProvedorIA && erro.codigo === 'RESPOSTA_INCOMPLETA'
      && erro.tokensEntrada === 90 && erro.tokensSaida === 10,
  );
});

test('argumentos inválidos de ferramenta não são silenciados', async () => {
  const provedor = new ProvedorOpenAI('chave', 'https://api.openai.com/v1', {
    fetchImpl: async () => resposta({
      output: [{ type: 'function_call', name: 'calcular_comercial', arguments: '{', call_id: 'c1' }],
    }),
  });
  const respostaProvider = await provedor.responder({
    sistema: 's', mensagens: [], ferramentas: [], modelo: 'm', temperatura: 0, maxTokens: 10,
  });
  assert.equal(respostaProvider.ferramentas[0]?.erro, 'argumentos_invalidos');
});
