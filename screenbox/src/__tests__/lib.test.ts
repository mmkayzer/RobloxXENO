import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../lib/classifier.ts';
import { findDuplicateGroups, hamming, hexToWords } from '../lib/duplicates.ts';
import { buildFtsQuery } from '../lib/search.ts';

test('classifier: categories from RU/EN/UZ text', () => {
  assert.equal(classify('Добавить в корзину\nЦена 120 000 сум\nСкидка 20%\nДоставка завтра').category, 'shopping');
  assert.equal(classify('Паспорт\nСерия AA 1234567\nПИНФЛ 31234567890123').category, 'documents');
  assert.equal(classify('Telegram\nАзиз\nбыл в сети вчера\n12:01 Привет\n12:02 Привет\n12:05 ок\n12:06 ок').category, 'conversations');
  assert.equal(classify('Баланс 1 200 000 сум\nПеревод на карту Humo\nКомиссия 0%').category, 'finance');
  assert.equal(classify('Домашнее задание\nРешить уравнение по теореме Виета\nУпражнение 25').category, 'education');
  assert.equal(classify('Boarding pass\nFlight HY123\nGate 12\nAirport Tashkent').category, 'travel');
  assert.equal(classify('Идея для проекта\n- купить домен\n- сделать сайт\n- написать план').category, 'ideas');
});

test('classifier: unknown and empty text stay "other" with no confidence', () => {
  assert.deepEqual(classify('').category, 'other');
  assert.equal(classify('abc xyz').category, 'other');
  assert.equal(classify('lorem qwerty zzz').confidence, 0);
});

const h = (n: number) => {
  // 64-hex hash with `n` low bits flipped relative to all-zero
  const w = new Int32Array(8);
  for (let i = 0; i < n; i++) w[i >> 5] |= 1 << (i & 31);
  return [...w].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
};

test('hamming', () => {
  assert.equal(hamming(hexToWords(h(0)), hexToWords(h(5))), 5);
  assert.equal(hamming(hexToWords(h(0)), hexToWords(h(0))), 0);
  assert.equal(hamming(hexToWords(h(0)), hexToWords(h(200)), 10) > 10, true);
});

test('duplicates: exact, similar (text agrees) and non-duplicates', async () => {
  const txt = 'meeting notes about project budget and deadlines tomorrow morning office';
  const items = [
    { id: 'a', hash: h(0), width: 1170, height: 2532, text: txt },
    { id: 'b', hash: h(1), width: 1170, height: 2532, text: txt },          // exact copy
    { id: 'c', hash: h(18), width: 1170, height: 2532, text: txt },         // similar, same text
    { id: 'd', hash: h(18), width: 1170, height: 2532, text: 'completely different words appear here on another page entirely' }, // same hash range, different text
    { id: 'e', hash: h(120), width: 1170, height: 2532, text: txt },        // far away
  ];
  const groups = await findDuplicateGroups(items, { yieldFn: async () => {} });
  const g = groups.find((x) => x.ids.includes('a'))!;
  assert.deepEqual([...g.ids].sort(), ['a', 'b', 'c']);
  assert.equal(g.kind, 'similar');
  assert.ok(!groups.some((x) => x.ids.includes('d') || x.ids.includes('e')));

  const only = await findDuplicateGroups(items.slice(0, 2), { yieldFn: async () => {} });
  assert.equal(only.length, 1);
  assert.equal(only[0].kind, 'exact');
});

test('duplicates: different sizes are never "exact"', async () => {
  const groups = await findDuplicateGroups([
    { id: 'a', hash: h(0), width: 1170, height: 2532, text: '' },
    { id: 'b', hash: h(0), width: 1179, height: 2556, text: '' },
  ], { yieldFn: async () => {} });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].kind, 'similar');
});

test('fts query builder', () => {
  assert.equal(buildFtsQuery('  Паспорт  AA-123 '), '"паспорт"* "aa"* "123"*');
  assert.equal(buildFtsQuery('"; DROP'), '"drop"*');
  assert.equal(buildFtsQuery('   '), null);
});
