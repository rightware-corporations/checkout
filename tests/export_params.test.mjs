import test from 'node:test';
import assert from 'node:assert/strict';
import { uniqueExportParams } from '../src/backend/reporting/export-params.mjs';

const parse = query => uniqueExportParams(new URLSearchParams(query));
const error = { error: 'Filtro repetido ou inválido.' };

test('Preserves unique export selectors, filters and empty values', () => {
  assert.deepEqual(parse('tipo=movimentos&produto=legacy%3A1&de=2026-12-01&ate='), {
    params: { tipo: 'movimentos', produto: 'legacy:1', de: '2026-12-01', ate: '' },
  });
  assert.deepEqual(parse(''), { params: {} });
});
test('Rejects repeated selectors even if the values are identical', () => {
  for (const query of ['tipo=saldos&tipo=movimentos', 'secao=resumo&secao=resumo', 'produto=a&produto=b', 'agrupar=dia&agrupar=mes']) {
    assert.deepEqual(parse(query), error);
  }
});
test('Rejects duplicate dates and stock filters instead of silently selecting the last value', () => {
  for (const key of ['de', 'ate', 'q', 'situacao', 'modo', 'estado']) {
    assert.deepEqual(parse(`${key}=a&tipo=saldos&${key}=b`), error);
  }
});
test('Recognizes URL-decoded duplicate keys and preserves literal plus characters', () => {
  assert.deepEqual(parse('de=a&%64e=b'), error);
  assert.deepEqual(parse('q=A%2BB+CD'), { params: { q: 'A+B CD' } });
});
test('Handles arbitrary keys without mutating prototypes or reflecting input in errors', () => {
  const result = parse('__proto__=value&constructor=other');
  assert.equal(Object.getPrototypeOf(result.params), Object.prototype);
  assert.equal(Object.hasOwn(result.params, '__proto__'), true);
  assert.equal(result.params.__proto__, 'value');
  assert.deepEqual(parse('unknown=1&unknown=2'), error);
  assert.deepEqual(parse('q=&q='), error);
});
