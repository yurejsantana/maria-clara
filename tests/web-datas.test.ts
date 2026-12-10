import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatarDataCurta } from '../apps/web/src/lib/datas';

test('3.4.1: catálogo tolera data nula, simples e ISO completa', () => {
  assert.equal(formatarDataCurta(null), '—');
  assert.equal(formatarDataCurta(undefined), '—');
  assert.equal(formatarDataCurta(''), '—');
  assert.match(formatarDataCurta('2026-12-09'), /09 de dez/);
  assert.match(formatarDataCurta('2026-12-09T15:30:00.000Z'), /09 de dez/);
  assert.equal(formatarDataCurta('data-invalida'), 'data-inval');
});
