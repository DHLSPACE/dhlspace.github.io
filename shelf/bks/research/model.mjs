export const statuses = ['未标记', '计划阅读', '在读', '已读', '搁置'];
export const labels = {
  papers: '论文', books: '推荐书目', resources: '学术资源', timeline: '历史节点',
  elements: '工业元素', plans: '阅读路线', graph: '主题图谱', sources: '数据与核验', overview: '研究总览',
  search_queries: '检索词', categories: '分类', book_occurrences: '推荐记录',
  relations: '主题关联', reading_plans: '路线步骤', shelf: '原书库',
};
export const lists = ['papers', 'books', 'resources', 'timeline', 'elements'];
export const split = (value = '') => value.split(';').map((token) => token.trim()).filter(Boolean);
export const keyFor = (table, row) => table === 'reading_plans' ? `${row.plan_id}:${row.step}` : row.id ?? row.occurrence_id;
export const groupFor = (row) => row.category_zh ?? row.category ?? row.group;
export const itemTitle = (row) => row.title ?? row.event ?? row.name_zh ?? row.query ?? row.plan_name ?? row.reason ?? row.id;
export const priorities = {S: 'S · 核心', A: 'A · 优先', B: 'B · 扩展'};
export const relationLabel = (type) => ({related_topic: '主题关联', same_title_candidate: '题名匹配候选'})[type] ?? type;
export const normalize = (value) => String(value ?? '').normalize('NFKC').toLowerCase();
export const matches = (query, fields) => {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  const text = fields.map(normalize).join(' ');
  return words.every((word) => text.includes(word));
};

export function safeUrl(value) {
  if (!value || /[\s\x00-\x20\x7f\\]/.test(value)) return '';
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && url.port !== '0' ? url.href : '';
  } catch {
    return '';
  }
}

export function verification(row) {
  if (!row.verification?.trim()) return '未提供';
  return /^(已核验|已核对)([：:；;，,\s]|$)/.test(row.verification.trim()) ? '已核验' : '待核验';
}

export function readRoute(hash, entities) {
  const [path, query = ''] = hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  if (entities.has(path) || /^(?:P|B|BO|BC|C|X|E|T|REL|Q|L|R|bks-)\d+$/.test(path)) return {screen: 'detail', id: path};
  const [screen, id] = path.split('/');
  if (screen === 'detail') return {screen, id};
  return {screen: ['overview', ...lists, 'plans', 'graph', 'sources'].includes(screen) ? screen : 'overview', id, params};
}

export function timelineOrder(a, b) {
  const start = (row) => Number(row.date_raw.match(/^\s*(\d{3,4})/)?.[1] ?? Infinity);
  const first = start(a);
  const second = start(b);
  return first === second ? 0 : first - second;
}

export function resourceSection(row) {
  if (row.query !== undefined) return '检索词';
  if (row.category.startsWith('期刊')) return '期刊';
  return row.category === '法规与标准' ? row.category : '数据库、报告与工具';
}

export function indexCatalog(catalog) {
  const {tables} = catalog;
  const entities = new Map();
  const plans = new Map();
  const edges = new Map();
  const provenance = new Map();
  const revisions = new Map();
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      if (table === 'reading_plans') {
        if (!plans.has(row.plan_id)) plans.set(row.plan_id, []);
        plans.get(row.plan_id).push(row);
        entities.set(row.plan_id, {table: 'plans', row: {id: row.plan_id, title: row.plan_name}});
      } else {
        entities.set(keyFor(table, row), {table, row});
      }
    }
  }
  for (const steps of plans.values()) steps.sort((a, b) => a.step - b.step);
  const shelf = (id) => {
    if (!entities.has(id)) entities.set(id, {table: 'shelf', row: {id, title: catalog.shelf_titles[id] ?? id}});
  };
  for (const row of tables.books) if (row.existing_book_id) shelf(row.existing_book_id);
  for (const row of tables.timeline) for (const id of split(row.related_ids)) if (!entities.has(id)) shelf(id);
  for (const row of tables.reading_plans) if (!entities.has(row.resource_id)) shelf(row.resource_id);
  for (const edge of tables.relations) {
    for (const id of [edge.from_id, edge.to_id]) {
      if (!entities.has(id)) shelf(id);
      if (!edges.has(id)) edges.set(id, []);
      edges.get(id).push(edge);
    }
  }
  for (const batch of catalog.imports) {
    for (const [table, keys] of Object.entries(batch.records)) {
      for (const key of keys) provenance.set(`${table}/${key}`, batch);
    }
    for (const [table, keys] of Object.entries(batch.revisions ?? {})) {
      for (const key of keys) revisions.set(`${table}/${key}`, batch);
    }
  }
  return {entities, plans, edges, provenance, revisions};
}

export const otherEnd = (edge, id) => edge.from_id === id ? edge.to_id : edge.from_id;
export const stateKey = (id) => `bks-ce-research-v1:${id}`;

export function readProgress(storage, id) {
  try {
    const saved = JSON.parse(storage.getItem(stateKey(id)));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

export function storeProgress(storage, id, patch) {
  const next = {...readProgress(storage, id), ...patch};
  storage.setItem(stateKey(id), JSON.stringify(next));
}
