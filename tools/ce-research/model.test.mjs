import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {
  indexCatalog, matches, readProgress, readRoute, safeUrl, stateKey, storeProgress, timelineOrder, verification,
} from '../../shelf/bks/research/model.mjs';

const seed = JSON.parse(await readFile(new URL('./catalog.json', import.meta.url), 'utf8'));
const index = indexCatalog({...seed, shelf_titles: {}});

test('Stable deep links, legacy endpoints and reading order', () => {
  assert.deepEqual(readRoute('#P01', index.entities), {screen: 'detail', id: 'P01'});
  assert.deepEqual(readRoute('#P999', index.entities), {screen: 'detail', id: 'P999'});
  assert.equal(readRoute('#papers?category=C11', index.entities).params.get('category'), 'C11');
  assert.equal(index.entities.get('R081').table, 'shelf');
  assert.equal(index.edges.get('R081')[0].id, 'REL001');
  assert.equal(index.plans.get('L03').length, 16);
  assert.deepEqual(index.plans.get('L03').map((row) => row.step), Array.from({length: 16}, (_, i) => i + 1));
  assert.ok(index.provenance.has('book_occurrences/BO001'));
});

test('Search handles Chinese, normalized text and literal DOI punctuation', () => {
  assert.ok(matches('传递 P19', ['P19', '热力学、传递与分离']));
  assert.ok(matches('DOI ［A］', ['doi', '10.1/[A]']));
  assert.equal(safeUrl('https://doi.org/10.1/[A]'), 'https://doi.org/10.1/[A]');
  for (const url of ['javascript:alert(1)', '//doi.org/a', 'https://person@doi.org/a']) assert.equal(safeUrl(url), '');
  assert.equal(verification(seed.tables.papers[0]), '待核验');
  assert.equal(verification({verification: '已核验：期刊原文'}), '已核验');
  assert.equal(verification({}), '未提供');
  assert.deepEqual([{date_raw: '现代'}, {date_raw: '1914–15'}, {date_raw: '1850年代'}].sort(timelineOrder).map((row) => row.date_raw),
    ['1850年代', '1914–15', '现代']);
});

test('Research and route progress survive independent edits and keep the old Bks key', () => {
  const records = new Map([['bks-reading-status-v1', '{"bks-140":"已读"}']]);
  const storage = {getItem: (key) => records.get(key), setItem: (key, value) => records.set(key, value)};
  storeProgress(storage, 'P01', {status: '在读'});
  storeProgress(storage, 'P01', {note: '例：结构与设备'});
  storeProgress(storage, 'L03:1', {status: '已读'});
  assert.deepEqual(readProgress(storage, 'P01'), {status: '在读', note: '例：结构与设备'});
  assert.equal(readProgress(storage, 'L03:1').status, '已读');
  assert.equal(records.get('bks-reading-status-v1'), '{"bks-140":"已读"}');
  assert.ok(records.has(stateKey('P01')));
});
