import test from 'node:test';
import assert from 'node:assert/strict';
import { businessMenuTree } from './navigation-model.mjs';
const node = (id, parentId, label, type, sequence, program = '') => ({ id, parentId, label, type, sequence, program });
const route = (program) => ({ W_J_110: 'j110', W_J_112: '' })[program];
test('uses saved names, sibling order, separators and nested parent links', () => {
  const rows = [node('A0000', 'ROOT', 'KDT', '0', 0), node('A2', 'A0000', '신청', '1', 2), node('A1', 'A0000', '운영관리(&W)', '1', 1),
    node('A4', 'A2', '잔업', '3', 2, 'W_J_110'), node('A3', 'A2', '잔업리스트', '3', 1, 'W_J_112'),
    node('A5', 'A2', null, '2', 1.5), node('A6', 'A1', 'A&&B', '3', 1, 'W_J_110')];
  assert.deepEqual(businessMenuTree(rows, route), [['운영관리(W)', [['A&B', 'j110']]],
    ['신청', [['잔업리스트', ''], null, ['잔업', 'j110']]]]);
});
test('does not recreate removed menus or deferred programs from a static snapshot', () => {
  assert.deepEqual(businessMenuTree([], route), []);
  assert.deepEqual(businessMenuTree([node('A1','A0000','업로드','1',1),node('A2','A1','업로드','3',1,'W_COMM_UPLOAD')], route), []);
  assert.equal(businessMenuTree(undefined, route), null);
  assert.equal(businessMenuTree([node('A1','A0000','신청','1',1),node('A1','A0000','중복','1',2)], route), null);
});
