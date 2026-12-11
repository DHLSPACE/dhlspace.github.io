export const views = [
  ['overview', '总览', []],
  ['organizations', '企业与组织', ['organizations', 'information_products']],
  ['people', '人物', ['people']],
  ['technologies', '技术与工艺', ['technologies', 'product_routes', 'technology_families']],
  ['plants', '装置与项目', ['plants']],
  ['timeline', '历史时间线', ['timeline', 'transactions']],
  ['graph', '关系图谱', []],
  ['library', '文献与专利', ['bibliography', 'patents', 'sources', 'research_topics']],
  ['cases', '研究案例', ['case_studies']],
  ['audit', '待研究与审计', ['research_queue', 'claims', 'revision_log', 'relations', 'identity_periods', 'timeline', 'transactions']],
];

export const tableNames = {
  organizations: '企业与组织', people: '人物', technologies: '技术', information_products: '情报产品',
  roles: '产业角色', sources: '证据来源', relations: '历史关系', timeline: '历史事件', claims: '证据条目',
  patents: '专利文献', bibliography: '文献目录', research_topics: '待辨识书名与主题', plants: '装置与项目',
  product_routes: '产品路线', case_studies: '研究案例', historical_metrics: '历史指标',
  transactions: '交易', research_queue: '待研究任务', revision_log: '版本修订',
  entity_aliases: '别名与旧拼法', identity_periods: '历史身份', technology_families: '技术分类',
};

export const referenceKeys = new Set([
  'source_ids', 'source_id', 'current_status_source_ids', 'org_ids', 'candidate_org_ids',
  'role_ids', 'subject_id', 'object_id', 'entity_ids', 'entity_id', 'inventor_ids',
  'original_assignee_ids', 'technology_id', 'owner_id', 'process_id', 'licensor_id',
  'co_licensor_ids', 'process_designer_id', 'epc_id', 'buyer_ids', 'seller_ids', 'target_ids',
  'parent_technology_id', 'child_technology_id', 'transaction_id',
]);
const lookup = new Map(views.map(([view, , tables]) => [view, tables]));
const textOrder = new Intl.Collator('zh-Hans', { numeric: true });
export const split = (value) => (value || '').split(';').map((item) => item.trim()).filter(Boolean);
export const stateOf = (record) => record.verification || record.status || '';
export const normalize = (value) => String(value ?? '').normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}.]+/gu, ' ').trim();

export function safeUrl(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}

export function readRoute(search) {
  const params = new URLSearchParams(search);
  if (!lookup.has(params.get('view')) && params.get('view') !== 'search') params.delete('view');
  return params;
}

export function patchRoute(params, changes) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next;
}

export function dateSpan(raw) {
  if (!raw?.trim()) return { kind: 'unknown', first: null, last: null };
  const solid = raw.match(/^(\d{4})(?:-\d\d(?:-\d\d)?)?$/);
  if (solid) return { kind: 'dated', first: +solid[1], last: +solid[1] };
  const years = [...raw.matchAll(/\b(1[0-9]{3}|20[0-9]{2})\b/g)].map((m) => Number(m[1]));
  if (!years.length) return { kind: 'unknown', first: null, last: null };
  const last = years.at(-1) + (/\d{4}\s*(年代|s\b)/.test(raw) ? 9 : 0);
  return { kind: 'approximate', first: Math.min(...years), last };
}

export function matchesYears(raw, { from, to, dates }) {
  const span = dateSpan(raw);
  if (dates && span.kind !== dates) return false;
  if (span.kind === 'unknown') return dates === 'unknown' || !(from || to);
  return (!from || span.last >= Number(from)) && (!to || span.first <= Number(to));
}

export const dateOf = (record) => record.date_or_period || record.event_date_or_period ||
  record.closed_date || record.announced_date || record.start_up_date || record.license_award_date ||
  record.announcement_date || record.filing_date || record.year || record.founding_year ||
  record.historical_time_note || record.valid_from || record.event_date || record.publication_date || '';

export const edgeDate = (edge) => edge.date || [edge.valid_from, edge.valid_to].filter(Boolean).join('–');

// These manually linked timeline entries describe the same transactions as the TX records.
const editorialTimelineLinks = { EVX110: 'TX09', EVX111: 'TX07', EVX112: 'TX08', EVX113: 'TX12' };

export function indexCorpus(tables, profiles, manifest) {
  const items = Object.entries(tables).flatMap(([table, records]) =>
    records.map((record) => ({ table, record, id: record.id })));
  const byId = new Map(items.map((item) => [item.id, item]));
  const byLowerId = new Map(items.map((item) => [item.id.toLowerCase(), item.id]));
  const claims = new Map();
  const linked = new Map();
  const timelineNotes = new Map();
  const timelineTransaction = new Map();
  const timelineKind = new Map();
  const aliases = new Map();
  const organizationSectors = new Map();
  const add = (index, key, value) => index.set(key, [...(index.get(key) || []), value]);

  for (const entry of items) {
    const { table, record } = entry;
    if (table === 'claims') add(claims, record.entity_id, record);
    if (table === 'entity_aliases') add(aliases, record.entity_id, record.alias);
    if (table === 'relations' && record.verification === 'sourced_anchor') {
      const [a, b] = [byId.get(record.subject_id), byId.get(record.object_id)];
      const org = [a, b].find((item) => item?.table === 'organizations');
      const tech = [a, b].find((item) => item?.table === 'technologies');
      if (org && tech?.record.sector) add(organizationSectors, org.id, tech.record.sector);
    }
    if (table === 'timeline') {
      const relation = byId.get(record.id.replace(/^EV/, 'E'))?.record;
      const generatedTitle = relation && [relation.subject_id, relation.relation_type, relation.object_id].join(' ');
      const linkedRelation = record.title === generatedTitle ? relation : null;
      timelineKind.set(record.id, linkedRelation?.relation_type || 'editorial_event');
      const tx = editorialTimelineLinks[record.id] || linkedRelation?.transaction_id;
      if (tx && byId.has(tx)) {
        timelineTransaction.set(record.id, tx);
        add(timelineNotes, tx, entry);
      }
    }
    if (table === 'claims') continue;
    for (const id of new Set(Object.entries(record).flatMap(([key, value]) =>
      referenceKeys.has(key) ? split(value) : []))) add(linked, id, entry);
  }

  function name(record) {
    return record.name_zh || record.name || record.title || record.label || record.name_en ||
      record.publication_number || record.metric || record.field || record.event_type || record.relation_type || record.id;
  }

  function title(entry) {
    const r = entry.record;
    if (entry.table === 'relations') return `${label(r.subject_id)} → ${label(r.object_id)}`;
    if (entry.table === 'transactions') return split(r.target_ids).map(label).join('、') || name(r);
    if (entry.table === 'product_routes') return `${label(r.technology_id)} · ${r.products || r.id}`;
    return name(r);
  }

  function label(id) {
    const entry = byId.get(id);
    if (!entry) return id;
    return title(entry);
  }

  const searchable = new Map(items.map((entry) => {
    const r = entry.record;
    const refs = Object.entries(r).flatMap(([key, value]) => referenceKeys.has(key) ? split(value) : []);
    const linkedNames = refs.map((id) => [label(id), byId.get(id)?.record.name_en].filter(Boolean).join(' '));
    const text = [title(entry), ...Object.values(r), ...(aliases.get(entry.id) || []), ...linkedNames].join(' ');
    return [entry.id, normalize(text)];
  }));

  function peopleOrganizationsTechnology(entry) {
    return [...new Set([...split(entry.record.entity_ids), ...split(entry.record.target_ids),
      ...split(entry.record.buyer_ids), ...split(entry.record.seller_ids),
      ...(linked.get(entry.id) || []).filter((item) => item.table === 'relations')
        .flatMap(({ record }) => [record.subject_id, record.object_id])])];
  }

  return { items, byId, byLowerId, claims, linked, aliases, label, title, searchable, manifest,
    profiles: new Set(profiles), timelineNotes, timelineTransaction, timelineKind, peopleOrganizationsTechnology, organizationSectors };
}

export function selectRecords(index, params) {
  const view = params.get('view') || 'overview';
  const table = params.get('table');
  const tables = lookup.get(view) || Object.keys(tableNames);
  const audit = params.get('audit') || 'research_queue';
  const terms = normalize(params.get('q')).split(/\s+/).filter(Boolean);
  const filter = Object.fromEntries(params);
  const results = index.items.filter((entry) => {
    const r = entry.record;
    if (!tables.includes(entry.table) || (tables.includes(table) && entry.table !== table)) return false;
    if (view === 'audit' && entry.table !== audit &&
        !(audit === 'conflicts' && stateOf(r) === 'conflicting_source') &&
        !(audit === 'superseded' && stateOf(r) === 'superseded')) return false;
    if (view === 'timeline' && index.timelineTransaction.has(r.id)) return false;
    if (view === 'search' && !table && stateOf(r) === 'superseded') return false;
    if (entry.table === 'claims' && stateOf(r) === 'superseded' && audit !== 'superseded') return false;
    if (filter.status && (stateOf(r) || 'unknown') !== filter.status) return false;
    if (filter.role && !split(r.role_ids).includes(filter.role)) return false;
    if (filter.country && !(r.country_or_origin || '').split(/[;/]/).includes(filter.country)) return false;
    if (filter.sector && r.sector !== filter.sector && !index.organizationSectors.get(r.id)?.includes(filter.sector)) return false;
    if (filter.focus && !normalize(r.technology_focus).includes(normalize(filter.focus))) return false;
    if (filter.stage && r.stage !== filter.stage) return false;
    if (filter.kind && (r.type || r.event_type || index.timelineKind.get(r.id)) !== filter.kind) return false;
    if (filter.author && r.author !== filter.author) return false;
    if (filter.priority && r.priority !== filter.priority) return false;
    if (filter.translation && (r.chinese_translation || 'unknown') !== filter.translation) return false;
    if (filter.entity && !index.peopleOrganizationsTechnology(entry).includes(filter.entity)) return false;
    if (!matchesYears(dateOf(r), filter)) return false;
    return terms.every((term) => index.searchable.get(r.id).includes(term));
  });
  const q = normalize(params.get('q'));
  const order = params.get('sort') || (view === 'timeline' ? 'date' : 'source');
  const byName = (a, b) => textOrder.compare(index.title(a), index.title(b));
  const byDate = (a, b) => {
    const x = dateSpan(dateOf(a.record));
    const y = dateSpan(dateOf(b.record));
    if (x.first === null || y.first === null) return (x.first === null) - (y.first === null);
    const direction = order === 'newest' ? -1 : 1;
    return direction * (x.first - y.first || textOrder.compare(dateOf(a.record), dateOf(b.record)));
  };
  return results.sort((a, b) => {
    if (order === 'name') return byName(a, b);
    if (order === 'id') return textOrder.compare(a.id, b.id);
    if (order === 'date' || order === 'newest') return byDate(a, b);
    if (!q) return 0;
    const score = (e) => {
      if (normalize(e.id) === q) return 3;
      const primary = [index.title(e), e.record.name_en, e.record.publication_number, ...(index.aliases.get(e.id) || [])];
      if (primary.some((value) => normalize(value) === q)) return 2;
      return Number(primary.some((value) => normalize(value).includes(q)));
    };
    return score(b) - score(a);
  });
}

export function graphNeighborhood(graph, focus, hops, accepts) {
  const edges = graph.filter(accepts);
  const seen = new Set([focus]);
  let frontier = new Set(seen);
  for (let hop = 0; hop < hops; hop += 1) {
    const next = new Set();
    for (const { source, target } of edges) {
      if (frontier.has(source) && !seen.has(target)) next.add(target);
      if (frontier.has(target) && !seen.has(source)) next.add(source);
    }
    for (const id of next) seen.add(id);
    frontier = next;
  }
  return { ids: [...seen], edges: edges.filter((e) => seen.has(e.source) && seen.has(e.target)) };
}
