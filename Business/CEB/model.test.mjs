import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  dateSpan, graphNeighborhood, indexCorpus, matchesYears, patchRoute, safeUrl, selectRecords,
} from './web/model.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`./cii/data/${name}.json`, import.meta.url), 'utf8'));
const manifest = read('manifest');
const names = Object.keys(manifest).slice(0, 22);
const data = Object.fromEntries(names.map((name) => [name, read(name)]));
const index = indexCorpus(data, [], manifest);
const find = (query) => selectRecords(index, new URLSearchParams(query));

test('indexes every row and preserves stable IDs including periods and legacy spellings', () => {
  assert.equal(index.byId.size, Object.values(data).reduce((sum, table) => sum + table.length, 0));
  assert.ok([...index.byId.keys()].some((id) => id.includes('.')));
  assert.equal(find('view=search&q=scientific+design')[0].id, 'scientific-design');
  assert.equal(find('view=search&q=Alfred+Saffer')[0].id, 'alfred-salter');
  assert.equal(find('view=people&q=阿尔弗雷德+萨弗')[0].id, 'alfred-salter');
  assert.equal(find('view=people&q=Alfred+Salter')[0].id, 'alfred-salter');
});

test('finds PTA patents, Yulong and its source without changing their historical fields', () => {
  assert.equal(find('view=library&q=US2833816A')[0].id, 'PAT06');
  assert.equal(find('view=plants&q=裕龙')[0].id, 'PL12');
  const r = index.byId.get('PL12').record;
  assert.equal(r.capacity, '1020000');
  assert.equal(r.capacity_basis, 'historical_design_or_announced');
  assert.equal(r.source_ids, 'S95');
  assert.equal(r.start_up_date, '');
  assert.equal(r.license_award_date, '');
  assert.equal(r.announcement_date, '2022-04-08');
  assert.equal(find('view=library&q=S95')[0].id, 'S95');
});

test('1958 stays year-only and TX01/TX06 group their source narratives', () => {
  const timeline = find('view=timeline&from=1958&to=1958');
  assert.ok(timeline.some(({ id }) => id === 'TX01'));
  assert.ok(timeline.some(({ id }) => id === 'EV105'));
  assert.ok(!timeline.some(({ id }) => id === 'EV107'));
  assert.deepEqual(index.timelineNotes.get('TX06').map(({ id }) => id).sort(), ['EV019', 'EV020']);
  assert.equal(index.linked.get('TX06').filter((r) => r.table === 'relations').length, 2);
  const deal = index.byId.get('TX06').record;
  assert.equal(deal.stake_percent, '50');
  assert.match(deal.price_basis, /50% JV equity stake/);
  assert.match(deal.price_basis, /not final net proceeds/);
});

test('unknown, range, decade and different date precisions filter separately', () => {
  assert.deepEqual(dateSpan('1960–1970年代'), { kind: 'approximate', first: 1960, last: 1979 });
  assert.deepEqual(dateSpan('1958'), { kind: 'dated', first: 1958, last: 1958 });
  assert.ok(matchesYears('1950年代', { from: '1958', to: '1958', dates: 'approximate' }));
  assert.ok(!matchesYears('1950年代', { from: '1948', to: '1948' }));
  assert.ok(matchesYears('', { from: '1958', dates: 'unknown' }));
  assert.ok(!matchesYears('', { from: '1958' }));
});

test('retains every evidence locator and limits superseded claims to audit', () => {
  const entry = index.claims.get('alfred-salter');
  assert.ok(entry.length > 1);
  assert.ok(new Set(entry.map((claim) => claim.source_locator)).size > 1);
  assert.ok(find('view=audit&audit=superseded').every(({ record }) => record.verification === 'superseded'));
  assert.ok(find('view=audit&audit=conflicts').every(({ record }) => record.verification === 'conflicting_source'));
  assert.ok(!find('view=search').some(({ record }) => record.verification === 'superseded'));
});

test('filters by role, region, stage and bibliographic metadata', () => {
  assert.ok(find('view=organizations&role=R02&country=US').some(({ id }) => id === 'scientific-design'));
  assert.ok(find('view=plants&stage=license_awarded').some(({ id }) => id === 'PL12'));
  assert.ok(find('view=library&table=bibliography&translation=not_checked').every(({ table }) => table === 'bibliography'));
  assert.ok(find('view=plants&q=searchTermDoesNotExist').length === 0);
});

test('core graph omits candidates and optionally expands the focus only', () => {
  const graph = read('graph');
  const extended = read('graph_extended');
  const one = graphNeighborhood(graph.edges, 'scientific-design', 1, () => true);
  const two = graphNeighborhood(graph.edges, 'scientific-design', 2, () => true);
  assert.ok(one.ids.length < manifest.graph_nodes);
  assert.ok(two.ids.length >= one.ids.length);
  assert.ok(one.edges.every((edge) => edge.verification === 'sourced_anchor' && edge.edge_kind === 'historical_claim'));
  const candidates = graphNeighborhood([...graph.edges, ...graph.candidate_edges], 'scientific-design', 1, () => true);
  assert.ok(candidates.edges.some((edge) => edge.verification === 'conflicting_source'));
  assert.ok(!graph.edges.some((edge) => edge.edge_kind === 'record_navigation'));
  assert.ok(extended.edges.some((edge) => edge.edge_kind === 'record_navigation'));
  assert.ok(extended.edges.some((edge) => edge.edge_kind === 'taxonomy'));
});

test('deep links preserve filters and source links require uncredentialed HTTP(S)', () => {
  const url = patchRoute(new URLSearchParams('view=plants&q=%E8%A3%95%E9%BE%99&page=2'), { id: 'PL12' });
  assert.equal(url.get('q'), '裕龙');
  assert.equal(url.get('page'), '2');
  assert.equal(url.get('id'), 'PL12');
  for (const bad of ['javascript:alert(1)', 'file:///example', 'https://user:pw@example.com', '//example.com']) {
    assert.equal(safeUrl(bad), null);
  }
  assert.equal(safeUrl('https://example.com/paper'), 'https://example.com/paper');
});
