import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarHashSenha, minusculasPreservandoTokens, normalizarCidade, verificarSenha } from '../packages/core/src';

test('hash de senha confere e rejeita senha errada', async () => {
  const hash = await gerarHashSenha('senha-segura-123');
  assert.equal(await verificarSenha('senha-segura-123', hash), true);
  assert.equal(await verificarSenha('senha-errada', hash), false);
  assert.equal(await verificarSenha('senha-segura-123', 'hash-invalido'), false);
});

test('normalização de cidade remove acento, caixa e sufixo de UF', () => {
  assert.equal(normalizarCidade('Missão Velha'), 'missao velha');
  assert.equal(normalizarCidade('MISSÃO VELHA - CE'), 'missao velha');
  assert.equal(normalizarCidade('  Barbalha, CE '), 'barbalha');
});

test('minúsculas preservam links, cupons e códigos', () => {
  const texto = 'Olá! Use o cupom STONE25 em https://ton.com.br/CHECKOUT?ID=ABC e o código T3SMART';
  const resultado = minusculasPreservandoTokens(texto);

  assert.ok(resultado.startsWith('olá!'));
  assert.ok(resultado.includes('STONE25'));
  assert.ok(resultado.includes('https://ton.com.br/CHECKOUT?ID=ABC'));
  assert.ok(resultado.includes('T3SMART'));
});
