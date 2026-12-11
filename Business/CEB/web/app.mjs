import {
  dateOf, dateSpan, indexCorpus, normalize, patchRoute, readRoute, selectRecords, split, stateOf, tableNames, views,
} from './model.mjs';
import { fields, labelOf } from './labels.mjs';
import { edgeDetail, recordDetail } from './detail.mjs';
import { action, control, disclosure, downloadCsv, el, fetchData, lazyDocument, section, select } from './ui.mjs';

const $ = (id) => document.getElementById(id);
const compact = window.matchMedia('(max-width: 1000px)');
const detail = $('detail');
const path = location.pathname;
const docs = {
  report: ['研究总报告', './docs/MASTER_RESEARCH_REPORT.md'],
  cases: ['案例原文档案', './docs/CASE_STUDIES.md'],
  schema: ['数据字典与证据协议', './docs/schema.md'],
  changes: ['v0.3 修订说明', './reports/CHANGELOG.md'],
  validation: ['发行数据验证报告', './reports/VALIDATION.md'],
};
const auditViews = [
  ['research_queue', '待研究任务'], ['conflicts', '来源冲突'], ['claims', '证据条目'],
  ['revision_log', '修订记录'], ['superseded', '旧断言'],
  ['relations', '原始关系表'], ['identity_periods', '历史身份'],
];
const paths = [
  ['SD', 'Scientific Design', '从工程团队到工艺许可', ['scientific-design', 'CS01']],
  ['PTA', '氧化、纯化与技术权利', 'Mid-Century、Amoco 与原始专利', ['T12', 'T57', 'PAT06']],
  ['EO / EG', '乙烯氧化与许可', '裕龙项目与工业催化剂', ['T14', 'PL12', 'CS03']],
  ['Halcon', '工程放大与合资', 'Halcon、Oxirane 与 MEG 案例', ['halcon', 'oxirane', 'CS05']],
  ['FCC', '流化催化裂化', '竞争工艺、授权与协同研发', ['T10', 'CS12']],
  ['DMTO', '甲醇制烯烃', '从科研机构到示范与工业应用', ['T64', 'CS15']],
  ['HPPO', '环氧丙烷工艺', '联产路线、供应与技术许可', ['T16', 'CS14']],
  ['公司谱系', '历史身份与交易', '分拆、并购和品牌沿革', ['TX06', 'CS17', 'CS19']],
];

let index;
let current = readRoute(location.search);
let viewKey = '';
let detailKey = '';
let detailTrigger;
let renderedDetailMode;
let graphModule;

function href(params) {
  const query = new URLSearchParams(params).toString();
  return path + (query ? '?' + query : '');
}

const withoutDetail = (params) => patchRoute(params, { id: '', edge: '' });
const base = (changes) => patchRoute(withoutDetail(current), changes);
const recordHref = (id) => href(base({ id }));
const edgeHref = (id) => href(base({ edge: id }));
const navLink = (text, target, attrs) => el('a', { href: target, 'data-cii-route': '', ...attrs }, text);
const routeLink = (text, params, attrs) => navLink(text, href(params), attrs);
const recordLink = (id, text) => navLink(text || index.label(id), recordHref(id), { class: 'text-link' });
const edgeLink = (id, text) => navLink(text, edgeHref(id), { class: 'text-link' });
const graphLink = (id, extended = false) => routeLink('在图谱中聚焦', extended ?
  { view: 'graph', focus: id, nav: '1' } : { view: 'graph', focus: id }, { class: 'cii-button' });

function openRoute(params, { replace = false, focus = false } = {}) {
  const next = href(params);
  if (next !== location.pathname + location.search || location.hash) {
    history[replace ? 'replaceState' : 'pushState'](null, '', next);
  }
  render(focus);
}

function change(updates, options) {
  openRoute(base(updates), options);
}

function setFilter(updates) {
  change({ page: '', ...updates });
}

function closeDetail() {
  openRoute(withoutDetail(current), { replace: true });
  if (detailTrigger?.isConnected) detailTrigger.focus({ preventScroll: true });
  else $('view-title').focus({ preventScroll: true });
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href);
    $('announce').textContent = '已复制档案深链接';
  } catch {
    const input = el('input', { value: location.href, readonly: true, 'aria-label': '档案深链接' });
    $('detail-body').prepend(input);
    input.select();
    $('announce').textContent = '请选择并复制链接';
  }
}

function resolveDoc(url, label) {
  if (url === 'CASE_STUDIES.md') return routeLink(label, { doc: 'cases' }, { class: 'text-link' });
  if (url.endsWith('/CHANGELOG.md')) return routeLink(label, { view: 'audit', doc: 'changes' }, { class: 'text-link' });
  if (url.endsWith('/VALIDATION.md')) return routeLink(label, { view: 'audit', doc: 'validation' }, { class: 'text-link' });
  const profile = url.match(/^(?:profiles\/)?([\w.-]+)\.md$/)?.[1];
  return profile && index.profiles.has(profile) ? recordLink(profile, label) : null;
}

function pagination(page, pages, name = 'page') {
  if (pages <= 1) return null;
  return el('nav', { class: 'pagination', 'aria-label': name === 'gp' ? '图谱节点分页' : '结果分页' },
    page > 1 ? routeLink('上一页', base({ [name]: page - 1 }), { class: 'cii-button' }) : null,
    el('span', {}, `第 ${page} / ${pages} 页`),
    page < pages ? routeLink('下一页', base({ [name]: page + 1 }), { class: 'cii-button' }) : null);
}

function dateControls(params, update) {
  const year = (name, text) => control(text, el('input', {
    type: 'number', name, inputmode: 'numeric', min: 1000, max: 2999, step: 1,
    value: params.get(name) || '', placeholder: '年份',
    onchange: (event) => {
      const input = event.target;
      if (!input.value || input.checkValidity()) update({ [name]: input.value });
      else input.reportValidity();
    },
  }));
  return [
    year('from', '起始年'), year('to', '截止年'),
    select('日期精度', [['', '不限'], ['dated', labelOf('dated')], ['approximate', labelOf('approximate')], ['unknown', labelOf('unknown')]],
      params.get('dates') || '', (v) => update({ dates: v })),
  ];
}

function contextLinks(view) {
  return [
    el('h2', {}, '研究资料'),
    el('ul', { class: 'refs' }, Object.entries(docs).map(([key, [name]]) =>
      el('li', {}, routeLink(name, { view: view === 'audit' ? 'audit' : 'overview', doc: key }, { class: 'text-link' })))),
    el('h3', {}, '证据口径'),
    el('p', {}, '“有锚点”指某部分史料可定位。逐项查看证据范围、原始日期和来源。'),
    el('p', {}, '原书章页继承 v0.2。公司现时权属、装置当前运行和未经确认的译本留待核对。'),
    el('a', { class: 'text-link', href: './data/manifest.json' }, '查看版本清单'),
  ];
}

function overview() {
  const m = index.manifest;
  const stats = ['organizations', 'people', 'technologies', 'plants', 'sources', 'claims'];
  const coverage = ['organizations', 'people', 'technologies', 'bibliography'];
  return [
    el('p', { class: 'dim' }, `CII v${m.schema_version} · ${m.as_of} · 化工产业史、技术与企业组织`),
    el('div', { class: 'stats' }, stats.map((key) => routeLink([
      el('strong', {}, m[key].toLocaleString('zh-CN')), el('span', {}, tableNames[key]),
    ], {
      view: key === 'sources' ? 'library' : key === 'claims' ? 'audit' : key,
      table: key === 'sources' ? 'sources' : null, audit: key === 'claims' ? 'claims' : null,
    }))),
    section('研究路径', el('ol', { class: 'research-paths' }, paths.map(([short, name, desc, ids]) => el('li', {},
      recordLink(ids[0], short), el('div', {}, el('h4', {}, recordLink(ids[0], name)), el('p', {}, desc)),
      el('div', { class: 'path-links' }, ids.slice(1).map((id) => recordLink(id, id))))))),
    section('证据覆盖', el('p', { class: 'dim' }, '此处按有锚点的记录计数，完整字段核验另行记录。'),
      el('div', { class: 'coverage' }, coverage.map((key) => {
        const count = m[key + '_sourced'];
        const total = m[key];
        return el('div', {}, el('span', {}, tableNames[key]), el('progress', { max: total || 1, value: count, 'aria-label': tableNames[key] + '锚点覆盖' }),
          el('span', {}, `${count} / ${total} · ${total ? (count / total * 100).toFixed(1) : '0.0'}%`));
      })),
      el('p', { class: 'dim' }, `v0.3 核阅公开选段或元数据 ${m.sources_v03_checked} 条，待研究任务 ${m.research_queue} 项。`)),
  ];
}

function distinct(entries, extract) {
  return [...new Set(entries.flatMap(({ record }) => extract(record)).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'zh-Hans', { numeric: true }));
}

function filterPanel(view, tables, params) {
  const selected = params.get('table');
  const entries = index.items.filter((entry) => (tables.includes(selected) ? selected === entry.table : tables.includes(entry.table)));
  const options = (key, extract) => distinct(entries, extract || ((r) => [r[key]])).map((k) => [k, labelOf(k)]);
  const pick = (title, key, values) => select(title, [['', '不限'], ...values], params.get(key) || '', (v) => setFilter({ [key]: v }));
  const searchTable = tables.length > 1 ? pick('记录类型', 'table', tables.map((name) => [name, tableNames[name]])) : null;
  const sort = select('排序', [['', view === 'timeline' ? '历史顺序' : '资料顺序／检索相关度'],
    ['name', '名称'], ['id', '稳定 ID'], ['date', '日期从早到晚'], ['newest', '日期从晚到早']],
  params.get('sort') || '', (v) => setFilter({ sort: v }));
  const orgFilters = view === 'organizations' ? [
    pick('国别／地区', 'country', options('country', (r) => (r.country_or_origin || '').split(/[;/]/))),
    pick('产业角色', 'role', options('role', (r) => split(r.role_ids)).map(([id]) => [id, index.label(id)])),
    pick('史料关系涉及的行业', 'sector', [...new Set([...index.organizationSectors.values()].flat())]
      .sort((a, b) => a.localeCompare(b, 'zh-Hans')).map((value) => [value, value])),
    control('技术方向关键词', el('input', { type: 'search', value: params.get('focus') || '', placeholder: '例如 乙烯',
      onchange: (event) => setFilter({ focus: event.target.value.trim() }) })),
  ] : [];
  const library = view === 'library' ? [
    pick('来源／文献类型', 'kind', options('type')),
    pick('作者', 'author', options('author')), pick('优先级', 'priority', options('priority')),
    pick('中译本', 'translation', options('chinese_translation')),
  ] : [];
  const timeline = view === 'timeline' ? [
    pick('事件类别', 'table', [['timeline', '历史事件'], ['transactions', '交易']]),
    pick('事件谓词', 'kind', [...new Set([...index.timelineKind.values(),
      ...index.items.filter((item) => item.table === 'transactions').map(({ record }) => record.event_type)])]
      .sort().map((kind) => [kind, labelOf(kind)])),
    control('相关企业、人物或技术', el('input', { type: 'search', value: params.get('entity') || '', list: 'timeline-entities',
      placeholder: '输入实体 ID 或名称', onchange: (event) => {
        const value = event.target.value.trim();
        const id = index.byLowerId.get(value.toLowerCase()) || index.items.find((e) =>
          ['organizations', 'people', 'technologies'].includes(e.table) &&
          [e.record.name_en, e.record.name_zh, ...(index.aliases.get(e.id) || [])].some((n) => normalize(n) === normalize(value)))?.id;
        setFilter({ entity: id || value });
      } })),
    el('datalist', { id: 'timeline-entities' }, index.items.filter((e) => ['organizations', 'people', 'technologies'].includes(e.table))
      .map((e) => el('option', { value: e.id, label: index.title(e) }))),
  ] : [];
  const fieldControls = [
    view === 'timeline' ? null : searchTable,
    pick('证据状态', 'status', options('status', (r) => [stateOf(r)])), sort, ...orgFilters, ...library, ...timeline,
    view === 'technologies' ? pick('行业／技术领域', 'sector', options('sector')) : null,
    view === 'plants' ? pick('项目阶段', 'stage', options('stage')) : null,
    ...dateControls(params, setFilter),
  ].filter(Boolean);
  if (view === 'timeline') return el('div', { class: 'cii-filters' }, fieldControls);
  return el('details', { class: 'filter-box', open: [...params.keys()].some((key) =>
    ['table', 'status', 'sort', 'role', 'country', 'sector', 'focus', 'stage', 'author', 'kind', 'priority', 'translation',
      'from', 'to', 'dates'].includes(key)) }, el('summary', {}, '筛选与排序'), el('div', { class: 'cii-filters' }, fieldControls));
}

function summaryOf(entry) {
  const r = entry.record;
  if (entry.table === 'transactions') return [labelOf(r.event_type), r.price_basis, r.note].filter(Boolean).join(' · ');
  if (entry.table === 'plants') return [labelOf(r.stage), r.site, r.capacity, r.capacity_unit, r.notes].filter(Boolean).join(' · ');
  if (entry.table === 'claims') return [fields[r.field] || r.field, r.value, r.source_id, r.source_locator].filter(Boolean).join(' · ');
  if (entry.table === 'sources') return [r.publisher, r.v03_review_scope || r.access_note].filter(Boolean).join(' · ');
  return r.historical_anchor || r.research_anchor || r.detail || r.source_summary || r.research_value ||
    r.research_note || r.research_query || r.reason || r.note || r.notes || '';
}

function row(entry, view) {
  const r = entry.record;
  const tags = [stateOf(r) && labelOf(stateOf(r)), r.country_or_origin, r.sector, r.author].filter(Boolean);
  const subtitle = [r.name_zh && r.name_en, r.publication_number, r.isbn_or_identifier].filter(Boolean).join(' · ');
  const date = dateOf(r);
  const verb = index.timelineKind.get(r.id);
  const title = verb && verb !== 'editorial_event' ?
    `${split(r.entity_ids).map(index.label).join(' → ')} · ${labelOf(verb)}` : index.title(entry);
  return el('li', { class: 'record', 'data-record': r.id },
    view === 'timeline' ? el('div', { class: 'record-date' }, date || '日期未知',
      el('small', {}, r.date_precision === 'period_or_unknown' ? labelOf(dateSpan(date).kind) : labelOf(r.date_precision || dateSpan(date).kind))) : null,
    el('div', { class: 'record-main' },
      el('div', { class: 'record-kicker' }, tableNames[entry.table], ' · ', r.id),
      el('h3', {}, recordLink(r.id, title)),
      subtitle ? el('p', { class: 'dim' }, subtitle) : null,
      summaryOf(entry) ? el('p', { class: 'record-summary' }, summaryOf(entry)) : null,
      tags.length ? el('div', { class: 'record-tags' }, tags.map((value) => el('span', {}, value))) : null));
}

function listing(view, tables, params) {
  const items = selectRecords(index, params);
  const size = Number(params.get('size')) === 48 ? 48 : 24;
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.max(1, Math.min(pages, parseInt(params.get('page'), 10) || 1));
  const visible = items.slice((page - 1) * size, page * size);
  const records = el('ol', { class: 'records' + (view === 'timeline' ? ' timeline' : '') }, visible.map((entry) => row(entry, view)));
  const selected = params.get('table') || (tables.length === 1 ? tables[0] : '');
  const download = tables.includes(selected) ? el('a', {
    href: `./data/${selected}.csv`, download: '', class: 'cii-button',
  }, '原表 CSV') : null;
  const reset = routeLink('清除筛选', { view, audit: params.get('audit') }, { class: 'cii-button' });
  return [
    view === 'audit' ? el('div', { class: 'audit-intro' },
      disclosure('版本、证据范围与变更',
        el('p', {}, `v${index.manifest.schema_version} · ${index.manifest.as_of} · ${index.manifest.revision_log} 项修订。原始记录与历次证据口径可逐条查阅。`),
        routeLink('修订说明', { view: 'audit', doc: 'changes' }, { class: 'text-link' })),
      select('审计范围', auditViews, params.get('audit') || 'research_queue',
        (v) => change({ audit: v, table: '', status: '', page: '' }))) : null,
    filterPanel(view, tables, params),
    view === 'timeline' ? el('p', { class: 'dim' }, '同一交易按交易编号合列，买卖双方和不同层级的原始叙述见详情。区间与近似日期保留史料原文。') : null,
    view === 'library' ? el('p', { class: 'dim' }, '未确认书名列在研究主题中。文献和专利的元数据核阅范围见详情。') : null,
    view === 'cases' ? routeLink('阅读案例原文档案', { view, doc: 'cases' }, { class: 'text-link' }) : null,
    el('div', { class: 'list-tools' }, el('p', { role: 'status' }, items.length ?
      `${items.length} 条 · 显示 ${(page - 1) * size + 1}–${(page - 1) * size + visible.length}` : '没有符合条件的记录。'),
    el('div', { class: 'cii-actions' }, reset, download,
      action('导出筛选 CSV', () => downloadCsv(items.map(({ table, record }) => ({ table, ...record })), `cii-${view}.csv`),
        { disabled: !items.length }))),
    records,
    el('div', { class: 'list-tools' }, pagination(page, pages),
      items.length > 24 ? select('每页', [['24', '24 条'], ['48', '48 条']], String(size), (v) => setFilter({ size: v })) : null),
  ].filter(Boolean);
}

const ctx = { get index() { return index; }, recordLink, edgeLink, routeLink, recordHref, edgeHref, graphLink,
  resolveDoc, copyLink, dateControls, change, pagination };

function showDocument(params) {
  const [title, url] = docs[params.get('doc')];
  const body = el('article');
  $('view-title').textContent = title;
  $('results').replaceChildren(el('div', { class: 'cii-actions' },
    routeLink('返回栏目', withoutDetail(patchRoute(params, { doc: '' })), { class: 'cii-button' }),
    el('a', { href: url, download: '', class: 'cii-button' }, '下载 Markdown')), body);
  lazyDocument(body, url, resolveDoc);
}

function loadGraph() {
  graphModule ||= import('./graph.mjs').catch((error) => {
    graphModule = null;
    throw error;
  });
  return graphModule;
}

function showView(view, params, restore) {
  const sectionInfo = views.find(([id]) => id === view);
  const results = $('results');
  $('view-title').textContent = sectionInfo?.[1] || '全库检索';
  if (Object.hasOwn(docs, params.get('doc'))) return showDocument(params);
  if (view === 'overview') return results.replaceChildren(...overview());
  if (view === 'graph') {
    const panel = el('div', {}, el('p', { role: 'status' }, '正在载入图谱…'));
    results.replaceChildren(panel);
    loadGraph().then((module) => module.renderGraph(panel, params, ctx, restore)).catch(() => {
      panel.replaceChildren(el('p', { role: 'alert' }, '图谱无法载入。'), action('重试图谱', () => showView(view, current)));
    });
    return;
  }
  results.replaceChildren(...listing(view, sectionInfo?.[2] || Object.keys(tableNames), params));
}

function detailMode() {
  const mode = compact.matches ? 'mobile' : 'desktop';
  if (detail.open && mode === renderedDetailMode) return;
  if (detail.open) detail.close();
  if (compact.matches) detail.showModal();
  else detail.show();
  renderedDetailMode = mode;
}

async function showDetail(id, edge) {
  const body = $('detail-body');
  const key = detailKey;
  if (!id && !edge) {
    if (detail.open) detail.close();
    $('context').hidden = false;
    return;
  }
  $('context').hidden = true;
  $('detail-kind').textContent = '';
  body.replaceChildren(el('h2', { id: 'detail-title', tabindex: -1 }, '研究档案'));
  detailMode();
  body.scrollTop = 0;
  try {
    if (edge) {
      const module = await loadGraph();
      const row = await module.findGraphEdge(edge);
      if (key !== detailKey) return;
      if (!row) throw new RangeError('edge');
      $('detail-kind').textContent = '关系证据';
      body.replaceChildren(...edgeDetail(row, ctx));
    } else {
      const entry = index.byId.get(index.byLowerId.get(id.toLowerCase()));
      if (!entry) throw new RangeError('record');
      $('detail-kind').textContent = tableNames[entry.table];
      body.replaceChildren(...recordDetail(entry, ctx));
    }
  } catch (error) {
    if (key !== detailKey) return;
    body.append(el('p', { role: 'alert' }, error instanceof RangeError ? '找不到此稳定编号。' : '档案载入失败。'));
    if (!(error instanceof RangeError)) body.append(action('重试', () => showDetail(id, edge)));
  }
  $('detail-title')?.focus({ preventScroll: true });
}

function render(focus = false) {
  if (!index) return;
  current = readRoute(location.search);
  const view = current.get('view') || 'overview';
  const key = withoutDetail(current).toString();
  if (viewKey !== key) {
    const controlName = document.activeElement?.closest('[data-control]')?.dataset.control;
    const restore = () => {
      if (!focus && controlName && document.activeElement === document.body) {
        $('results').querySelector(`[data-control="${CSS.escape(controlName)}"] :is(input,select)`)?.focus({ preventScroll: true });
      }
    };
    viewKey = key;
    $('sections').replaceChildren(...views.map(([id, title]) => routeLink(title, id === 'overview' ? {} : { view: id },
      { 'aria-current': view === id ? 'page' : null })));
    $('search').hidden = false;
    $('query').value = current.get('q') || '';
    $('context').replaceChildren(...contextLinks(view));
    showView(view, current, restore);
    restore();
    if (focus && !current.has('id') && !current.has('edge')) $('view-title').focus();
  }
  const selection = JSON.stringify([current.get('id'), current.get('edge'), key]);
  if (selection !== detailKey) {
    detailKey = selection;
    showDetail(current.get('id'), current.get('edge'));
  }
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[data-cii-route], .graph-frame svg a');
  if (!link || !index) return;
  const url = new URL(link.getAttribute('href'), location.href);
  if (url.origin !== location.origin || url.pathname !== path) return;
  event.preventDefault();
  if ((url.searchParams.has('id') || url.searchParams.has('edge')) && !detail.contains(link)) detailTrigger = link;
  openRoute(url.searchParams, { focus: !url.searchParams.has('id') && !url.searchParams.has('edge') });
});

$('search').addEventListener('submit', (event) => {
  event.preventDefault();
  const view = current.get('view') || 'overview';
  const q = $('query').value.trim();
  if (['overview', 'graph'].includes(view) || current.has('doc')) openRoute({ view: 'search', q });
  else setFilter({ q });
});
$('all-search').addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  openRoute({ view: 'search', q: $('query').value.trim() }, { focus: true });
});
$('close-detail').addEventListener('click', closeDetail);
detail.addEventListener('cancel', (event) => { event.preventDefault(); closeDetail(); });
detail.addEventListener('keydown', (event) => {
  if (!compact.matches && event.key === 'Escape') { event.preventDefault(); closeDetail(); }
});
compact.addEventListener('change', () => { if (detail.open) detailMode(); });
window.addEventListener('popstate', () => render());

async function start() {
  $('results').replaceChildren(el('p', { role: 'status' }, '正在载入研究数据…'));
  try {
    const [corpus, manifest] = await Promise.all([fetchData('./data/catalog.json'), fetchData('./data/manifest.json')]);
    index = indexCorpus(corpus.tables, corpus.profiles, manifest);
    $('release').textContent = `CII v${manifest.schema_version}`;
    viewKey = null;
    render();
  } catch {
    $('results').replaceChildren(el('p', { role: 'alert' }, '数据载入失败，请重试或下载原表。'),
      el('div', { class: 'cii-actions' }, action('重新载入', start),
        el('a', { class: 'cii-button', href: './data/organizations.csv', download: '' }, '企业 CSV')));
  }
}
start();
