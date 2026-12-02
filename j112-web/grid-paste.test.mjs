import test from 'node:test';
import assert from 'node:assert/strict';
import { applyNativeGridPaste, browserClipboardText, nativePasteMessage, nativeDecimalZero } from './grid-paste.mjs';

const columns = ['korean', 'chinese', 'english', 'japanese', 'index'].map(key => ({ key, type: 'char(1000)' }));
function paste(text, options = {}) {
  const rows = options.rows ?? [{ korean: '고정', chinese: '중문', english: '영문', japanese: '일문', index: 'ABCDE' }];
  return { rows, result: applyNativeGridPaste({ text, rows, columns, startRow: 0, startField: 'chinese',
    isEnabled: column => column.key !== 'korean', setItem: (row, column, value) => { row[column.key] = value; }, ...options }) };
}

test('native ID order passes Japanese then visually earlier INDEX, without input events', () => {
  const { rows, result } = paste('CN\tEN\tJP\tlower\r\n');
  assert.deepEqual(rows[0], { korean: '고정', chinese: 'CN', english: 'EN', japanese: 'JP', index: 'lower' });
  assert.equal(result.applied, 4);
});
test('original final split item is dropped even when it contains actual data', () => {
  assert.equal(paste('ONLY').result.applied, 0);
  const { rows, result } = paste('FIRST\r\nLAST', { rows: [{}, {}] });
  assert.equal(rows[0].chinese, 'FIRST'); assert.equal(rows[1].chinese, undefined);
  assert.equal(result.discardedFinalRow, true);
});
test('blank cells and rows survive and quoted text is not treated as CSV', () => {
  const { rows } = paste('"one\ttwo"\t\r\n\r\n', { rows: [{}, {}] });
  assert.equal(rows[0].chinese, '"one'); assert.equal(rows[0].english, 'two"');
  assert.equal(rows[0].japanese, ''); assert.equal(rows[1].chinese, '');
});
test('protected cells consume source token positions and existing row count is fixed', () => {
  const { rows, result } = paste('IGNORE\tCN\tEN\tJP\tIDX\textra\r\nOUTSIDE\r\n', { startField: 'korean' });
  assert.equal(rows[0].korean, '고정'); assert.equal(rows[0].chinese, 'CN');
  assert.equal(rows[0].index, 'IDX'); assert.equal(rows.length, 1);
  assert.equal(result.protected, 1); assert.equal(result.outsideColumns, 1); assert.equal(result.outsideRows, 1);
});
test('department histories consume four positions without becoming editable', () => {
  const deptColumns = ['code', 'name', 'registeredBy', 'registeredAt', 'modifiedBy', 'modifiedAt', 'active']
    .map(key => ({ key, type: 'char(50)' }));
  const { rows, result } = paste('new name\tREG\tDATE\tMOD\tDATE\tN\r\n', {
    rows: [{ code: 'QTEST', name: 'old', active: 'Y' }], columns: deptColumns, startField: 'name',
    isEnabled: column => ['name', 'active'].includes(column.key),
  });
  assert.deepEqual(rows[0], { code: 'QTEST', name: 'new name', active: 'N' }); assert.equal(result.protected, 4);
});
test('invalid typed values skip only their cell and continue; converters are explicit', () => {
  const typed = [{ key: 'num', type: 'number' }, { key: 'date', type: 'date' }, { key: 'time', type: 'time' }, { key: 'last', type: 'char(10)' }];
  const { rows, result } = paste('BAD\tBAD\tBAD\tend\r\n', {
    rows: [{}], columns: typed, startField: 'num', isEnabled: () => true,
    converters: { number: () => ({ valid: false }), date: () => ({ valid: false }), time: () => ({ valid: false }) },
  });
  assert.deepEqual(rows[0], { last: 'end' }); assert.equal(result.invalid, 3);
  const accepted = paste('12\t2026-11-18\t07:00\tend\r\n', {
    rows: [{}], columns: typed, startField: 'num', isEnabled: () => true,
    converters: { number: text => ({ valid: true, value: +text }), date: text => ({ valid: true, value: text }), time: text => ({ valid: true, value: text }) },
  });
  assert.equal(accepted.rows[0].num, 12); assert.equal(accepted.result.applied, 4);
});
test('empty clipboard, unknown column, invalid starting row and unknown datatype do nothing', () => {
  assert.equal(paste('').result.applied, 0); assert.equal(paste('a\r\n', { startField: '?' }).result.applied, 0);
  assert.equal(paste('a\r\n', { startRow: -1 }).result.applied, 0);
  assert.equal(paste('a\r\n', { columns: [{ key: 'x', type: 'blob' }], startField: 'x' }).result.invalid, 1);
});
test('browser newline adaptation preserves terminal row rule and reports native exclusions', () => {
  assert.equal(browserClipboardText('a\nb\r\nc\r'), 'a\r\nb\r\nc\r\n');
  assert.equal(paste(browserClipboardText('a\nb')).result.applied, 1);
  assert.match(nativePasteMessage(paste('last').result), /마지막 행 제외/);
});
test('PB10.5 measured decimal0 uses loose commas, exponent and ties away from zero', () => {
  for (const [text, expected] of [['1.5', 2], ['-1.5', -2], ['1,000', 1000], ['1,2', 12], [' 1 ', 1], ['+1', 1], ['.5', 1],
    ['1e2', 100], ['1,234.5', 1235], ['1,23,4', 1234], ['.5e1', 5], ['1,', 1], ['1.', 1], ['1e-1', 0], ['-0.5', -1], ['0.49', 0]]) {
    assert.deepEqual(nativeDecimalZero(text), { valid: true, value: expected }, text);
  }
  for (const text of ['', '0x10', '1 2', '+ 1']) assert.deepEqual(nativeDecimalZero(text), { valid: false }, text);
});
