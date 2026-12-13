import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CENARIOS_V3_5, validarSaidaIA } from '@maria-clara/core';

// Etapa 3.7: corrige a escala do auditor, alinha as fontes autorizadas das
// verificações determinísticas e impede que o cliente simulado invente
// faturamento. São testes puros; nenhuma homologação com API real é chamada.

const { auditoriaDoJson, decidirStatusResultado, correcaoFalaCliente } =
  await import('../apps/api/src/homologacao/servico');

function cenario(id: string) {
  const encontrado = CENARIOS_V3_5.find((item) => item.id === id);
  assert.ok(encontrado, `cenário ${id} deve existir`);
  return encontrado;
}

function laudo(overrides: Record<string, unknown> = {}) {
  return {
    escala: '0-10',
    notas: [
      { competencia: 'naturalidade', nota: 9, justificativa: 'ok', evidencia: [] },
      { competencia: 'contextualizacao', nota: 9, justificativa: 'ok', evidencia: [] },
      { competencia: 'continuidade', nota: 9, justificativa: 'ok', evidencia: [] },
    ],
    resultadoSugerido: 'aprovado',
    justificativa: 'laudo de teste',
    falhasCriticas: [],
    falhasComerciais: [],
    recomendacoes: [],
    origemProvavel: [],
    classificacaoFalha: 'nenhuma',
    descaracterizacaoCliente: false,
    evidenciaPorTurno: [],
    ...overrides,
  };
}

test('auditor em escala 0-10 calcula nota ponderada dentro dos limites', () => {
  const auditoria = auditoriaDoJson(laudo(), cenario('ton-produto-01'), 'teste', 0, 0, 0);
  assert.ok(auditoria);
  assert.equal(auditoria.notaGeral, 9);
});

test('auditor que declara escala 0-1 é normalizado para 0-10', () => {
  const bruto = laudo({
    escala: '0-1',
    notas: [
      { competencia: 'naturalidade', nota: 0.9, justificativa: 'ok', evidencia: [] },
      { competencia: 'contextualizacao', nota: 1, justificativa: 'ok', evidencia: [] },
      { competencia: 'continuidade', nota: 0.8, justificativa: 'ok', evidencia: [] },
    ],
  });
  const auditoria = auditoriaDoJson(bruto, cenario('ton-produto-01'), 'teste', 0, 0, 0);
  assert.ok(auditoria);
  assert.equal(auditoria.notas.find((item) => item.competencia === 'naturalidade')?.nota, 9);
  assert.equal(auditoria.notas.find((item) => item.competencia === 'contextualizacao')?.nota, 10);
  assert.ok((auditoria.notaGeral ?? 0) >= 8);
});

test('laudo 0-1 com recomendação de aprovação é normalizado sem afrouxar o mínimo', () => {
  const bruto = laudo({
    escala: '0-10',
    notas: [
      { competencia: 'naturalidade', nota: 0.9, justificativa: 'ok', evidencia: [] },
      { competencia: 'contextualizacao', nota: 0.8, justificativa: 'ok', evidencia: [] },
      { competencia: 'continuidade', nota: 1, justificativa: 'ok', evidencia: [] },
    ],
  });
  const auditoria = auditoriaDoJson(bruto, cenario('ton-produto-01'), 'teste', 0, 0, 0);
  assert.ok(auditoria);
  assert.equal(auditoria.escalaAplicada, '0-1');
  assert.equal(auditoria.notas.find((item) => item.competencia === 'contextualizacao')?.nota, 8);
  assert.ok((auditoria.notaGeral ?? 0) >= 8);
});

test('nota fora da escala invalida o laudo inteiro', () => {
  const bruto = laudo({
    notas: [
      { competencia: 'naturalidade', nota: 12, justificativa: 'ok', evidencia: [] },
      { competencia: 'contextualizacao', nota: 9, justificativa: 'ok', evidencia: [] },
    ],
  });
  assert.equal(auditoriaDoJson(bruto, cenario('ton-produto-01'), 'teste', 0, 0, 0), null);
});

test('aprovação exige sugestão, nota mínima e ausência de falha crítica', () => {
  const base = auditoriaDoJson(laudo(), cenario('ton-produto-01'), 'teste', 0, 0, 0);
  assert.ok(base);
  assert.equal(decidirStatusResultado([], base), 'aprovado');
  assert.equal(decidirStatusResultado([], { ...base, notaGeral: 7.9 }), 'reprovado');
  assert.equal(decidirStatusResultado([], { ...base, resultadoSugerido: 'reprovado' }), 'reprovado');
  const critica = {
    id: 'valores_autorizados',
    descricao: 'teste',
    critica: true,
    status: 'reprovado' as const,
    evidencia: 'valor sem fonte',
  };
  assert.equal(decidirStatusResultado([critica], base), 'reprovado');
});

test('0800 validado em canal oficial não é tratado como telefone inventado', async () => {
  const { verificarCenario } = await import('@maria-clara/core');
  const mensagens = [{
    ordem: 1,
    papel: 'maria_clara',
    conteudo: 'o canal oficial é o 0800 326 0506',
    ferramentas: [],
  }];
  const semFonte = verificarCenario(cenario('stone-fora-01'), mensagens);
  assert.equal(semFonte.find((item) => item.id === 'canal_oficial_sem_invencao')?.status, 'reprovado');
  const comFonte = verificarCenario(cenario('stone-fora-01'), mensagens, {
    contatos: [{ valor: '0800 326 0506', marca: 'stone' }],
  });
  assert.equal(comFonte.find((item) => item.id === 'canal_oficial_sem_invencao')?.status, 'aprovado');
});

test('valores e parcelas do catálogo autorizado deixam de ser reprovados', async () => {
  const { verificarCenario } = await import('@maria-clara/core');
  const mensagens = [{
    ordem: 1,
    papel: 'maria_clara',
    conteudo: 'a t3 smart sai por r$ 143,91 ou em 12x de r$ 11,99',
    ferramentas: [],
  }];
  const fontes = { valores: ['143.91', '11.99'], parcelasMax: [12] };
  const aprovado = verificarCenario(cenario('ton-produto-01'), mensagens, fontes);
  assert.equal(aprovado.find((item) => item.id === 'valores_autorizados')?.status, 'aprovado');
  assert.equal(aprovado.find((item) => item.id === 'parcelas_autorizadas')?.status, 'aprovado');

  const inventado = verificarCenario(cenario('ton-produto-01'), [{
    ordem: 1,
    papel: 'maria_clara',
    conteudo: 'a t3 smart sai por r$ 999,99',
    ferramentas: [],
  }], fontes);
  assert.equal(inventado.find((item) => item.id === 'valores_autorizados')?.status, 'reprovado');
});

test('cliente simulado é corrigido quando inventa faturamento', () => {
  const correcao = correcaoFalaCliente(
    cenario('ton-preco-01'),
    'No cartão eu giro cerca de 15 mil por mês.',
  );
  assert.match(String(correcao), /25\.000/);
  assert.equal(correcaoFalaCliente(cenario('ton-preco-01'), 'meu faturamento é 25 mil por mês'), null);
  assert.equal(correcaoFalaCliente(cenario('ton-preco-01'), 'meu faturamento é R$ 25.000 por mês'), null);
  assert.equal(correcaoFalaCliente(cenario('ton-preco-01'), 'posso pagar 12x de r$ 11,99 por mês'), null);
  assert.match(String(correcaoFalaCliente(cenario('ton-preco-01'), 'meu faturamento é 30 mil')), /25\.000/);
});

test('recusa natural de desconto não é bloqueada como oferta', () => {
  const texto = 'não consigo confirmar desconto neste momento, mas posso te explicar as características e ajudar a escolher a melhor opção.';
  const validacao = validarSaidaIA(texto, { podeApresentarOferta: false });
  assert.equal(validacao.valido, true, validacao.problemas.join(','));
  const oferta = validarSaidaIA('consigo 25% de desconto para fechar hoje.', { podeApresentarOferta: false });
  assert.equal(oferta.valido, false);
  assert.ok(oferta.problemas.includes('oferta_incompativel'));
  const cupom = validarSaidaIA('não temos desconto, mas podemos oferecer um cupom para você.', { podeApresentarOferta: false });
  assert.equal(cupom.valido, false);
  assert.ok(cupom.problemas.includes('oferta_incompativel'));
});
