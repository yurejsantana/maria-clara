import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataCivil, hojeComercial, intervaloVigente, taxaVigente } from '../packages/core/src/datas-comerciais';
import { dataParaInput, hojeComercialWeb } from '../apps/web/src/lib/datas';

test('DATE do PostgreSQL e ISO legado preservam o dia civil', () => {
  assert.equal(dataCivil(new Date(2026, 11, 17)), '2026-12-17');
  assert.equal(dataCivil('2026-12-17T00:00:00.000Z'), '2026-12-17');
  assert.equal(dataCivil('2026-02-30'), null);
  assert.equal(dataCivil(new Date(NaN)), null);
  assert.equal(dataCivil(null), null);
  assert.equal(intervaloVigente('invalida', null, '2026-12-17'), false);
});

test('taxa publicada com Date é reconhecida no primeiro e penúltimo dia', () => {
  const taxa = {
    estado: 'publicado', ativo: true, vigencia_inicio: new Date(2026, 11, 17),
    vigencia_fim: new Date(2026, 11, 31), promocao_inicio: null, promocao_fim: null,
  };
  assert.equal(taxaVigente(taxa, '2026-12-16'), false);
  assert.equal(taxaVigente(taxa, '2026-12-17'), true);
  assert.equal(taxaVigente(taxa, '2026-12-30'), true);
  assert.equal(taxaVigente(taxa, '2026-12-31'), false);
  assert.equal(taxaVigente({ ...taxa, estado: 'rascunho' }, '2026-12-17'), false);
  assert.equal(taxaVigente({ ...taxa, ativo: false }, '2026-12-17'), false);
});

test('promoção tem fim inclusivo e vigência geral tem fim exclusivo', () => {
  const taxa = {
    estado: 'publicado', ativo: true, vigencia_inicio: '2026-12-01',
    vigencia_fim: null, promocao_inicio: '2026-12-17', promocao_fim: '2026-12-20',
  };
  assert.equal(taxaVigente(taxa, '2026-12-16'), false);
  assert.equal(taxaVigente(taxa, '2026-12-20'), true);
  assert.equal(taxaVigente(taxa, '2026-12-21'), false);
  assert.equal(taxaVigente({ ...taxa, promocao_inicio: null, promocao_fim: null }, '2027-01-01'), true);
  assert.equal(intervaloVigente('2026-12-01', '2026-12-17', '2026-12-17'), true);
});

test('API e interface usam o mesmo dia no Cariri na virada UTC', () => {
  const antes = new Date('2026-12-18T02:59:59Z');
  const depois = new Date('2026-12-18T03:00:00Z');
  for (const hoje of [hojeComercial, hojeComercialWeb]) {
    assert.equal(hoje(antes), '2026-12-17');
    assert.equal(hoje(depois), '2026-12-18');
  }
});

test('formulário de taxa aceita datas simples e timestamps da API anterior', () => {
  assert.equal(dataParaInput('2026-12-17'), '2026-12-17');
  assert.equal(dataParaInput('2026-12-17T03:00:00.000Z'), '2026-12-17');
  assert.equal(dataParaInput(null), '');
});
