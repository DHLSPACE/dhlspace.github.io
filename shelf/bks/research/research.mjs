import {
  statuses, labels, lists, split, keyFor, groupFor, itemTitle, priorities, relationLabel, matches,
  safeUrl, verification, readRoute, timelineOrder, resourceSection, indexCatalog, otherEnd,
  readProgress, storeProgress,
} from './model.mjs';

const dataUrl = new URL('./catalog.json', import.meta.url);
const pages = new WeakMap();
const PAGE_SIZE = 30;
const fallback = '未提供';
const storage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
};
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const text = (value) => escape(value === '' || value == null ? fallback : value);
const detailLink = (id, label = id) => `<a href="#${escape(id)}">${escape(label)}</a>`;
const sectionLink = (section, params = {}) => {
  const query = new URLSearchParams(params).toString();
  return `#${section}${query ? '?' + escape(query) : ''}`;
};
const options = (entries, current) => entries.map(([value, label]) =>
  `<option value="${escape(value)}"${String(value) === current ? ' selected' : ''}>${escape(label)}</option>`).join('');
const values = (items) => [...new Set(items.filter(Boolean))].map((value) => [value, value]);
const filter = (name, label, entries, current = '') =>
  `<label>${escape(label)}<select name="${name}">${options([['', '全部'], ...entries], current)}</select></label>`;
const external = (url, label) => {
  const href = safeUrl(url);
  return href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>` : '';
};
const actionLinks = (links) => links.some(Boolean) ? `<div class="ce-actions">${links.filter(Boolean).join('')}</div>` : '';
const facts = (rows) => `<dl class="ce-facts">${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
const statusFor = (id, original) => {
  const value = readProgress(storage, id).status;
  return statuses.includes(value) ? value : original || statuses[0];
};
const statusSelect = (id, original) => `<label class="ce-status">阅读状态<select data-status="${escape(id)}">${options(values(statuses), statusFor(id, original))}</select></label>`;
const empty = (message = '没有符合筛选条件的条目。') => `<p class="ce-empty" role="status">${message}</p>`;

let catalogPromise;
function loadCatalog() {
  if (!catalogPromise) catalogPromise = fetch(dataUrl).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }).then((catalog) => {
    if (catalog.format !== 1) throw new Error('不支持的数据版本');
    return catalog;
  }).catch((error) => {
    catalogPromise = undefined;
    throw error;
  });
  return catalogPromise;
}

function showOverview({catalog, index}) {
  const {tables} = catalog;
  const core = tables.papers.filter((row) => row.core_order != null).sort((a, b) => a.core_order - b.core_order);
  const counts = [['papers', '学术文献', tables.papers.length], ['books', '推荐书目', tables.books.length],
    ['resources', '学术资源', tables.resources.length], ['timeline', '历史节点', tables.timeline.length],
    ['elements', '工业元素', tables.elements.length], ['graph', '主题关联', tables.relations.length]];
  const categoryList = (type, dataset) => {
    const totals = new Map();
    for (const row of tables[dataset]) totals.set(row.category_id, (totals.get(row.category_id) ?? 0) + 1);
    return `<div class="ce-panel"><h3>${type === 'paper' ? '论文主类' : '书目主类'}</h3><ul class="ce-counts">${tables.categories
      .filter((row) => row.entity_type === type).map((row) => `<li><a href="${sectionLink(dataset, {category: row.id})}">
        <span>${escape(row.name_zh)}</span><span>${totals.get(row.id) ?? 0}</span></a></li>`).join('')}</ul></div>`;
  };
  const latest = catalog.imports.at(-1);
  return `<div class="ce-metrics">${counts.map(([screen, title, count]) => `<a href="#${screen}"><strong>${count}</strong><span>${title}</span></a>`).join('')}</div>
  <div class="ce-overview-columns">
    <section class="ce-panel ce-core"><div class="ce-heading"><h2>核心阅读 · ${core.length} 篇</h2><a href="#plans/L03">按路线阅读</a></div>
      <ol>${core.map((row) => `<li><span class="ce-id">${row.id}</span>${detailLink(row.id, row.title)}</li>`).join('')}</ol></section>
    <div class="ce-overview-aside">
      <section class="ce-panel"><h2>前沿专题</h2><ul class="ce-counts">${['C11', 'C12', 'C13'].map((id) => {
        const category = index.entities.get(id)?.row;
        return category ? `<li><a href="${sectionLink('papers', {category: id})}">${escape(category.name_zh)} <span aria-hidden="true">→</span></a></li>` : '';
      }).join('')}</ul></section>
      <section class="ce-panel"><h2>核验待办</h2><ul class="ce-counts">${['papers', 'books', 'resources'].map((section) => {
        const pending = tables[section].filter((row) => verification(row) !== '已核验').length;
        return `<li><a href="${sectionLink(section, {verification: '待处理'})}"><span>${labels[section]}</span><span>${pending}</span></a></li>`;
      }).join('')}</ul><p>论文缺作者 ${tables.papers.filter((row) => !row.authors).length} 条，缺年份 ${tables.papers.filter((row) => row.year == null).length} 条。</p>
      <a href="#sources">来源与核验说明</a></section>
    </div>
  </div>
  <section><div class="ce-heading"><h2>研究分类</h2><span>每条记录按一个主类统计</span></div>
    <div class="ce-overview-columns">${categoryList('paper', 'papers')}${categoryList('book', 'books')}</div></section>
  <p class="ce-muted ce-meta">初版 ${escape(catalog.seed_summary.version)} · 最近导入 ${escape(latest.date)}</p>`;
}

function filtersFor(state, section) {
  const {tables} = state.catalog;
  const rows = section === 'resources' ? [...tables.resources, ...tables.search_queries] : tables[section];
  const current = state.filters[section];
  const label = {papers: '搜索论文、作者、ID、DOI', books: '搜索中英文题名、作者、ID、ISBN',
    resources: '搜索资源或检索词', timeline: '搜索日期、事件、人物', elements: '搜索元素、符号、用途'}[section];
  const bibliography = section === 'papers' || section === 'books';
  const categories = bibliography ? tables.categories.filter((row) => row.entity_type === (section === 'papers' ? 'paper' : 'book'))
    .map((row) => [row.id, row.name_zh]) : values(rows.map(groupFor));
  const tags = section === 'papers' ? values(rows.flatMap((row) => split(row.marks)))
    : section === 'books' ? values(rows.flatMap((row) => split(row.additional_categories))) : [];
  const years = section === 'papers' ? values(rows.map((row) => String(row.year ?? fallback)).sort((a, b) => b.localeCompare(a))) : [];
  return `<div class="ce-filters"><label class="ce-search">${label}<input type="search" name="q" value="${escape(current.q ?? '')}" autocomplete="off"></label>
    ${filter('category', bibliography ? '主类' : section === 'elements' ? '应用分类' : '主题／类别', categories, current.category)}
    ${years.length ? filter('year', '年份', years, current.year) : ''}
    ${bibliography ? filter('priority', '优先级', Object.entries(priorities), current.priority) : ''}
    ${tags.length ? filter('tag', '标签', tags, current.tag) : ''}
    ${bibliography || section === 'resources' ? filter('verification', '核验', values(['待处理', '待核验', '未提供', '已核验']), current.verification) : ''}
    ${bibliography ? filter('status', '阅读状态', values(statuses), current.status) : ''}
    ${section === 'books' ? filter('booklink', '书架关联', values(['关联线索', '原编号待关联', '专题推荐']), current.booklink) : ''}
    ${section === 'papers' ? `<label>显示方式<select name="layout">${options([['table', '表格'], ['cards', '卡片']], current.layout ?? 'table')}</select></label>` : ''}
    <button type="button" data-reset-filters>重置筛选</button>
  </div>`;
}

const bookLinkState = (catalog, row) => catalog.shelf_links[row.id]?.length ? '关联线索'
  : row.existing_book_id ? '原编号待关联' : '专题推荐';

function resultsFor(state, section) {
  const {catalog} = state;
  const {tables} = catalog;
  const current = state.filters[section];
  const rows = section === 'resources' ? [...tables.resources, ...tables.search_queries] : tables[section];
  const results = rows.filter((row) => {
    const tagList = split(row.marks ?? row.additional_categories);
    const match = (name, value) => !current[name] || current[name] === value;
    const fields = [row.id, itemTitle(row), row.title_zh_reference, row.authors, row.doi, row.isbn_en_raw,
      groupFor(row), row.category_en, row.reading_value, row.notes, row.description, row.symbol,
      row.industrial_applications, row.date_raw, row.people_institutions, row.existing_book_id, ...tagList];
    const verified = verification(row);
    return matches(current.q ?? '', fields) && match('category', row.category_id ?? groupFor(row))
      && match('year', String(row.year ?? fallback)) && match('priority', row.priority)
      && (!current.tag || tagList.includes(current.tag)) && match('status', statusFor(row.id, row.reading_status))
      && (current.verification === '待处理' ? verified !== '已核验' : match('verification', verified))
      && (section !== 'resources' || match('resource', resourceSection(row)))
      && (section !== 'books' || match('booklink', bookLinkState(catalog, row)));
  });
  if (section === 'timeline') results.sort(timelineOrder);
  const groups = section === 'resources' ? ['全部', '期刊', '法规与标准', '数据库、报告与工具', '检索词'] : [];
  const resourceNav = groups.length ? `<div class="ce-segments" aria-label="资源分栏">${groups.map((group, i) =>
    `<button type="button" data-resource="${i ? group : ''}" aria-pressed="${(current.resource ?? '') === (i ? group : '')}">${group}</button>`).join('')}</div>` : '';
  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const page = Math.min(current.page ?? 1, pageCount);
  const visible = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const title = section === 'timeline' ? '科学与工业历史时间线' : section === 'elements' ? '工业元素档案' : labels[section];
  const resultsTarget = state.body.querySelector('.ce-results');
  resultsTarget.innerHTML = `${resourceNav}<p class="ce-meta" role="status">${title} · ${results.length} / ${rows.length} 条</p>
    ${visible.length ? resultLayout(state, section, visible, current.layout) : empty()}
    ${pageCount > 1 ? `<div class="ce-page-nav" aria-label="结果分页">
      <button type="button" data-page-no="${page - 1}" ${page === 1 ? 'disabled' : ''}>上一页</button>
      <span>${page} / ${pageCount}</span><button type="button" data-page-no="${page + 1}" ${page === pageCount ? 'disabled' : ''}>下一页</button>
    </div>` : ''}`;
}

function resultLayout(state, section, rows, layout) {
  if (section === 'papers' && layout !== 'cards') {
    return `<div class="ce-table-wrap" tabindex="0" role="region" aria-label="论文表格，可横向滚动"><table>
      <thead><tr><th scope="col">编号 · 论文</th><th scope="col">主类</th><th scope="col">年份</th><th scope="col">优先级</th><th scope="col">阅读 / 核验</th></tr></thead><tbody>
      ${rows.map((row) => `<tr><td><span class="ce-id">${row.id}</span> ${detailLink(row.id, row.title)}<small>${text(row.authors)}</small></td>
      <td>${text(row.category_zh)}</td><td>${text(row.year)}</td><td>${text(row.priority)}</td>
      <td>${escape(statusFor(row.id, row.reading_status))}<small>${verification(row)}</small></td></tr>`).join('')}</tbody></table></div>`;
  }
  if (section === 'timeline') {
    return `<ol class="ce-timeline">${rows.map((row) => `<li><span class="ce-date">${text(row.date_raw)}</span><article>
      <p class="ce-meta">${row.id} · ${text(row.category)}</p><h3>${detailLink(row.id, row.event)}</h3>
      ${row.people_institutions ? `<p>${escape(row.people_institutions)}</p>` : ''}<p>${text(row.description)}</p>
      ${actionLinks(split(row.related_ids).map((id) => detailLink(id)))}</article></li>`).join('')}</ol>`;
  }
  return `<div class="ce-cards">${rows.map((row) => `<article class="ce-card">
    <p class="ce-meta"><span class="ce-id">${row.id}</span> · ${text(groupFor(row))}${section === 'books' ? ` · ${bookLinkState(state.catalog, row)}` : ''}</p>
    <h3>${detailLink(row.id, section === 'elements' ? `${row.symbol} · ${row.name_zh}` : itemTitle(row))}</h3>
    ${row.title_zh_reference ? `<p>${escape(row.title_zh_reference)}</p>` : ''}
    ${row.authors ? `<p>${escape(row.authors)}</p>` : ''}
    ${(row.industrial_applications || row.description) ? `<p>${escape(row.industrial_applications || row.description)}</p>` : ''}
    ${row.reading_status !== undefined ? `<p class="ce-meta">${escape(statusFor(row.id, row.reading_status))} · ${verification(row)}</p>` : ''}
    ${section === 'resources' && row.verification ? `<p class="ce-meta">${verification(row)}</p>` : ''}
  </article>`).join('')}</div>`;
}

function showPlans(state, id) {
  const ordered = [...state.index.plans].sort(([a], [b]) => a.localeCompare(b, 'en', {numeric: true}));
  if (!ordered.length) return empty('没有阅读路线。');
  const plan = state.index.plans.has(id) ? id : ordered[0][0];
  const steps = state.index.plans.get(plan);
  const done = steps.filter((row) => statusFor(keyFor('reading_plans', row), row.reading_status) === '已读').length;
  return `<div class="ce-heading"><h2>阅读路线</h2><span>进度保存在当前浏览器，各路线分别记录。</span></div>
    <div class="ce-plan-nav">${ordered.map(([key, rows]) => `<a href="#plans/${key}" ${plan === key ? 'aria-current="true"' : ''}>
      <span class="ce-id">${key}</span><span>${escape(rows[0].plan_name)}</span></a>`).join('')}</div>
    <div class="ce-heading"><h3>${escape(steps[0].plan_name)}</h3><span data-plan-progress>已读 ${done} / ${steps.length} 步</span></div>
    <progress aria-label="路线完成进度" value="${done}" max="${steps.length}"></progress>
    <ol class="ce-steps">${steps.map((row) => `<li value="${row.step}"><span class="ce-id">${String(row.step).padStart(2, '0')}</span><div><h4>${detailLink(row.resource_id, `${row.resource_id} · ${itemTitle(state.index.entities.get(row.resource_id).row)}`)}</h4>
      <p>${text(row.reason)}</p></div>${statusSelect(keyFor('reading_plans', row), row.reading_status)}</li>`).join('')}</ol>`;
}

function showGraph(state, requestedId) {
  const {entities, edges} = state.index;
  const root = edges.has(requestedId) ? requestedId : state.graph.id ?? (edges.has('P01') ? 'P01' : edges.keys().next().value);
  if (!root) return empty('还没有可绘制的主题关联。');
  state.graph.id = root;
  const node = entities.get(root).row;
  const edgeTypes = values(state.catalog.tables.relations.map((row) => row.relation_type)).map(([value]) => [value, relationLabel(value)]);
  const topics = values([...edges.keys()].map((id) => groupFor(entities.get(id).row)));
  const filtered = edges.get(root).filter((edge) => {
    const topic = groupFor(entities.get(otherEnd(edge, root)).row);
    return (!state.graph.type || edge.relation_type === state.graph.type)
      && (!state.graph.topic || topic === state.graph.topic || groupFor(node) === state.graph.topic);
  });
  const neighbors = [...new Set(filtered.map((edge) => otherEnd(edge, root)))];
  const height = Math.max(220, neighbors.length * 61 + 25);
  const title = (id) => itemTitle(entities.get(id).row);
  return `<div class="ce-heading"><h2>跨学科主题图谱</h2><span>点击相邻节点可继续探索</span></div>
    <p class="ce-muted">边来自编辑整理的主题关联与题名匹配候选。本数据包未收录已核验的学术引用。</p>
    <div class="ce-filters ce-graph-filters">
      <label class="ce-search">中心节点<select name="graph-node">${options([...edges.keys()].sort((a, b) => a.localeCompare(b, 'en', {numeric: true})).map((id) => [id, `${id} · ${title(id)}`]), root)}</select></label>
      ${filter('graph-type', '关系类型', edgeTypes, state.graph.type)}${filter('graph-topic', '主题', topics, state.graph.topic)}
    </div><p class="ce-meta" role="status">${root} · ${filtered.length} 条边 / ${neighbors.length} 个相邻节点</p>
    ${neighbors.length ? `<div class="ce-network-scroll"><div class="ce-network" style="--network-height:${height}px">
      <canvas aria-hidden="true" width="1000" height="${height}"></canvas>
      <div class="ce-node ce-root">${detailLink(root, `${root} · ${title(root)}`)}</div>
      ${neighbors.map((id, i) => `<a class="ce-node ce-neighbor" style="top:${(i + 0.5) / neighbors.length * 100}%" href="#graph/${id}"><span class="ce-id">${id}</span><span>${escape(title(id))}</span></a>`).join('')}
    </div></div><ul class="ce-edges">${filtered.map((edge) => `<li>
      <span class="ce-id">${edge.id}</span> ${detailLink(edge.from_id)} → ${detailLink(edge.to_id)}
      <strong>${escape(relationLabel(edge.relation_type))}</strong><p>${text(edge.reason)}</p><small>${text(edge.provenance)}</small>
    </li>`).join('')}</ul>` : empty('中心节点没有符合筛选条件的关联。')}`;
}

function drawEdges(view, count) {
  const canvas = view.querySelector('.ce-network canvas');
  if (!canvas) return;
  const context = canvas.getContext('2d');
  const {width, height} = canvas;
  context.strokeStyle = getComputedStyle(canvas).getPropertyValue('--ce-network-line').trim();
  context.lineWidth = 1.6;
  context.beginPath();
  for (let i = 0; i < count; i++) {
    context.moveTo(width * 0.43, height / 2);
    const targetY = (i + .5) * height / count;
    context.bezierCurveTo(width * .54, height / 2, width * .48, targetY, width * .58, targetY);
  }
  context.stroke();
}

function showSources({catalog}) {
  const seed = catalog.seed_summary;
  return `<div class="ce-heading"><h2>数据来源与核验</h2><a href="${escape(dataUrl.href)}" download>下载结构化 JSON</a></div>
    <div class="ce-overview-columns"><section class="ce-panel"><h3>初始数据包</h3>
    <p>${escape(catalog.imports[0].source)} · ${escape(seed.as_of)} · v${escape(seed.version)}</p>
    <p>${escape(seed.provenance)}</p><p>原基础书库 ${seed.source_counts.base_csv_rows} 条，原扩展书库 ${seed.source_counts.expansion_csv_rows} 条。原表用于编号审计与关联。</p>
    <p>推荐出现记录 ${catalog.tables.book_occurrences.length} 条。书目主类按首次推荐计入一次，附加类可筛选。</p></section>
    <section class="ce-panel"><h3>如何阅读核验状态</h3><ul>
      <li>题名、作者、DOI、年份和法规适用版本沿用原始转录。待核验条目应查原文或出版方。</li>
      <li>ISBN 校验位只反映格式，中文书名是检索参考。外部链接是访问或检索入口。</li>
      <li>元素档案按工业应用分类。优先级是编辑建议，阅读进度与笔记由你在本浏览器维护。</li>
    </ul></section></div>
    <h3>导入记录</h3><ul class="ce-imports">${[...catalog.imports].reverse().map((batch) => `<li>
      <strong>${escape(batch.date)} · ${escape(batch.source)}</strong><p>${[
        ...Object.entries(batch.records).map(([table, keys]) => `新增${labels[table]} ${keys.length}`),
        ...Object.entries(batch.revisions ?? {}).map(([table, keys]) => `修订${labels[table]} ${keys.length}`),
      ].join(' · ')}</p>
      <code>SHA-256 ${escape(batch.sha256)}</code></li>`).join('')}</ul>`;
}

function entityFields(state, table, row) {
  const data = state.catalog;
  if (table === 'papers') return [
    ['作者', text(row.authors)], ['年份', text(row.year)], ['主类', text(row.category_zh)],
    ['优先级', text(priorities[row.priority])], ['文献类型（原标注）', text(row.document_type)],
    ['DOI', text(row.doi)], ['访问状态', text(row.access_status)], ['核心顺序', text(row.core_order)],
    ['标签', text(row.marks)], ['阅读价值', text(row.reading_value)], ['整理备注', text(row.notes)],
  ];
  if (table === 'books') {
    const matches = data.shelf_links[row.id] ?? [];
    const supplied = row.existing_book_id ? `${detailLink(row.existing_book_id)}（${data.shelf_titles[row.existing_book_id] ? '书架已识别' : '书架编号待关联'}）` : '';
    const candidates = matches.map((book) => `<a href="../?q=${encodeURIComponent(book.title)}">${escape(book.id)} · ${escape(book.title)}</a>（${escape(book.evidence.join('、'))}）`);
    return [['中文检索参考名', text(row.title_zh_reference)], ['作者', text(row.authors)], ['年份／版本', text(row.year_raw)],
      ['主类', text(row.category_zh)], ['附加类', text(row.additional_categories)], ['优先级', text(priorities[row.priority])],
      ['英文 ISBN（原值）', text(row.isbn_en_raw)], ['ISBN 状态', text(row.isbn_checksum)], ['中文版本', text(row.chinese_edition_status)],
      ['阅读价值', text(row.reading_value)], ['书架关联', [supplied, ...candidates].filter(Boolean).join('<br>') || '专题推荐'],
      ['推荐轨迹', split(row.occurrence_ids).map((id) => detailLink(id)).join(' · ') || fallback], ['整理备注', text(row.notes)]];
  }
  if (table === 'resources') return [['中文参考名', text(row.title_zh_reference)], ['类别', text(row.category)], ['简介', text(row.description)]];
  if (table === 'timeline') return [['日期原值', text(row.date_raw)], ['主题', text(row.category)], ['人物与机构', text(row.people_institutions)],
    ['事件说明', text(row.description)], ['配套条目', split(row.related_ids).map((id) => detailLink(id)).join(' · ') || fallback]];
  if (table === 'elements') return [['元素符号', text(row.symbol)], ['应用分类', text(row.group)], ['工业应用', text(row.industrial_applications)], ['备注', text(row.notes)]];
  if (table === 'shelf') return [['关联状态', data.shelf_titles[row.id] ? `<a href="../?q=${encodeURIComponent(row.title)}">在个人藏书中查找</a>` : '原始书库快照编号，当前 Bks 书架待关联']];
  if (table === 'book_occurrences') return [['书目主索引', detailLink(row.book_id)], ['推荐轮次', text(row.round)], ['当时分类', text(row.category)],
    ['中文参考名', text(row.title_zh_reference)], ['作者', text(row.authors)], ['年份／版本', text(row.year_raw)],
    ['ISBN 原值', text(row.isbn_raw)], ['原推荐阅读价值', text(row.reading_value)], ['优先级来源', text(row.priority_origin)]];
  if (table === 'relations') return [['关联条目', `${detailLink(row.from_id)} → ${detailLink(row.to_id)}`],
    ['关系类型', text(relationLabel(row.relation_type))], ['说明', text(row.reason)], ['关系来源', text(row.provenance)]];
  if (table === 'categories') return [['中英文主类', `${text(row.name_zh)} · ${text(row.name_en)}`],
    ['范围', text(row.scope)], ['分类规则', text(row.classification_rule)]];
  if (table === 'search_queries') return [['检索主题', text(row.category)], ['检索词', text(row.query)]];
  return [['路线', `<a href="#plans/${row.id}">${text(row.title)}</a>`]];
}

function showDetail(state, id) {
  const entity = state.index.entities.get(id);
  const {dialog} = state;
  const detail = dialog.querySelector('.ce-detail');
  if (!entity) {
    detail.innerHTML = `<header><h2 id="ce-detail-title">未找到条目</h2><button type="button" data-close autofocus>关闭</button></header><p>${escape(id)} 未收录在知识库中。</p>`;
  } else {
    const {table, row} = entity;
    const batch = state.index.provenance.get(`${table}/${id}`);
    const revised = state.index.revisions.get(`${table}/${id}`);
    const links = [external(row.url, row.doi ? 'DOI 入口' : '访问来源'), external(row.alternate_url, '备用入口'),
      external(row.source_url, '推荐来源'), external(row.worldcat_search, 'WorldCat 检索'), external(row.search_url, '检索入口'),
      external(row.google_scholar, 'Google Scholar'), external(row.semantic_scholar, 'Semantic Scholar')];
    const edges = state.index.edges.get(id) ?? [];
    const related = edges.length ? `<section class="ce-detail-related"><div class="ce-heading"><h3>主题关联</h3><a href="#graph/${id}">在图谱中查看</a></div><ul>
      ${edges.map((edge) => {
        const other = otherEnd(edge, id);
        return `<li>${detailLink(other, `${other} · ${itemTitle(state.index.entities.get(other).row)}`)}<span>${escape(relationLabel(edge.relation_type))}</span></li>`;
      }).join('')}</ul></section>` : '';
    const original = row.reading_status ?? row.status;
    const reading = original !== undefined ? `<section class="ce-personal"><h3>我的阅读记录</h3>${statusSelect(id, original)}
      <label>笔记<textarea data-note="${id}" rows="3" placeholder="记录结论、局限或待查资料">${escape(readProgress(storage, id).note)}</textarea></label>
      <button type="button" data-save-note>保存笔记</button><p data-feedback role="status"></p></section>` : '';
    detail.innerHTML = `<header><div><p class="ce-meta">${id} · ${labels[table]}</p><h2 id="ce-detail-title">${text(itemTitle(row))}</h2></div>
      <button type="button" data-close autofocus>关闭</button></header>
      ${actionLinks(links)}${facts(entityFields(state, table, row))}
      <section class="ce-provenance"><h3>出处与核验</h3><p>${batch ? `${escape(batch.source)} · ${escape(batch.date)}` : '原书库关联／编辑整理'}</p>
      ${revised ? `<p>最近修订 ${escape(revised.source)} · ${escape(revised.date)}</p>` : ''}
      ${row.source_round ? `<p>推荐轮次 ${escape(row.source_round)}</p>` : ''}
      <p>${verification(row)} · ${text(row.verification)}</p></section>${related}${reading}`;
  }
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('[data-close]').focus();
  dialog.scrollTop = 0;
}

function refresh(state, hash = location.hash) {
  if (state.lastHash === hash) return;
  state.lastHash = hash;
  if (hash === '#bks-content' && state.screen !== null) return;
  const route = readRoute(hash, state.index.entities);
  if (route.screen === 'detail') {
    if (state.screen === null) render(state, {screen: 'overview'});
    showDetail(state, route.id);
    return;
  }
  const sectionHash = hash || '#overview';
  if (state.dialog.open) {
    state.dialog.close();
    if (state.lastSectionHash === sectionHash) return;
  }
  state.lastSectionHash = sectionHash;
  render(state, route);
}

function render(state, {screen, id, params}) {
  state.screen = screen;
  state.planId = id;
  for (const tab of state.tabs) {
    if (tab.hash === `#${screen}`) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (lists.includes(screen)) {
    state.filters[screen] ??= {};
    if (params?.size) {
      state.filters[screen] = Object.fromEntries(['q', 'category', 'year', 'priority', 'tag', 'verification', 'status', 'booklink']
        .filter((key) => params.has(key)).map((key) => [key, params.get(key)]));
    }
    state.body.innerHTML = `${screen === 'elements' ? '<p class="ce-muted">按工业用途分类，可用元素符号、中文名或应用检索。</p>' : ''}
      ${filtersFor(state, screen)}<div class="ce-results"></div>`;
    resultsFor(state, screen);
  } else if (screen === 'graph') {
    state.body.innerHTML = showGraph(state, id);
    drawEdges(state.body, state.body.querySelectorAll('.ce-neighbor').length);
  } else {
    state.body.innerHTML = {overview: showOverview, plans: showPlans, sources: showSources}[screen](state, id);
  }
}

function setup(state) {
  const {view, dialog, body} = state;
  const close = () => {
    dialog.close();
    const hash = state.lastSectionHash;
    const oldURL = location.href;
    history.replaceState(null, '', hash);
    state.lastHash = hash;
    dispatchEvent(new HashChangeEvent('hashchange', {oldURL, newURL: location.href}));
    if (state.trigger?.isConnected) state.trigger.focus({preventScroll: true});
    else view.querySelector(`[href="#${state.screen}"]`)?.focus({preventScroll: true});
  };
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  view.addEventListener('bks:activate', (event) => refresh(state, event.detail.hash));
  view.addEventListener('click', (event) => {
    const target = event.target;
    if (target === dialog || target.closest('[data-close]')) close();
    const anchor = target.closest('a[href^="#"]');
    if (anchor && readRoute(anchor.hash, state.index.entities).screen === 'detail' && !dialog.open) state.trigger = anchor;
    if (target.closest('[data-reset-filters]')) {
      state.filters[state.screen] = {};
      if (location.hash.includes('?')) {
        history.replaceState(null, '', `#${state.screen}`);
        state.lastSectionHash = state.lastHash = location.hash;
      }
      render(state, {screen: state.screen});
      body.querySelector('input[type="search"]').focus();
    }
    const resource = target.closest('[data-resource]');
    if (resource) {
      const current = state.filters.resources;
      Object.assign(current, {resource: resource.dataset.resource, category: '', page: 1});
      render(state, {screen: 'resources'});
      body.querySelector(`[data-resource="${resource.dataset.resource}"]`).focus();
    }
    const page = target.closest('[data-page-no]');
    if (page) {
      state.filters[state.screen].page = Number(page.dataset.pageNo);
      resultsFor(state, state.screen);
      body.querySelector('.ce-results').scrollIntoView({block: 'start'});
      body.querySelector('.ce-page-nav button:not(:disabled)')?.focus({preventScroll: true});
    }
    if (target.closest('[data-save-note]')) {
      const note = dialog.querySelector('[data-note]');
      const feedback = dialog.querySelector('[data-feedback]');
      try {
        storeProgress(storage, note.dataset.note, {note: note.value});
        feedback.textContent = '笔记已保存。';
      } catch {
        feedback.textContent = '当前浏览器无法保存笔记。';
      }
    }
  });
  body.addEventListener('input', (event) => {
    if (event.target.name !== 'q') return;
    Object.assign(state.filters[state.screen], {q: event.target.value, page: 1});
    resultsFor(state, state.screen);
  });
  view.addEventListener('change', (event) => {
    const field = event.target;
    if (field.dataset.status) {
      try {
        storeProgress(storage, field.dataset.status, {status: field.value});
        if (state.screen === 'plans') {
          const steps = body.querySelectorAll('[data-status]');
          const done = [...steps].filter((select) => select.value === '已读').length;
          body.querySelector('progress').value = done;
          body.querySelector('[data-plan-progress]').textContent = `已读 ${done} / ${steps.length} 步`;
        }
        if (lists.includes(state.screen)) resultsFor(state, state.screen);
      } catch {
        const feedback = dialog.open ? dialog.querySelector('[data-feedback]') : body.querySelector('[data-plan-progress]');
        feedback.textContent = '当前浏览器无法保存阅读状态。';
      }
    } else if (field.name === 'graph-node') {
      location.hash = `graph/${field.value}`;
    } else if (field.name === 'graph-type' || field.name === 'graph-topic') {
      state.graph[field.name.slice(6)] = field.value;
      render(state, {screen: 'graph', id: state.graph.id});
      body.querySelector(`[name="${field.name}"]`).focus();
    } else if (field.name !== 'q' && field.name && lists.includes(state.screen)) {
      Object.assign(state.filters[state.screen], {[field.name]: field.value, page: 1});
      resultsFor(state, state.screen);
    }
  });
}

export function init(view, url) {
  const body = view.querySelector('.ce-view');
  const dialog = view.querySelector('.ce-dialog');
  const start = () => {
    body.setAttribute('aria-busy', 'true');
    body.innerHTML = '<p role="status">正在加载研究数据…</p>';
    loadCatalog().then((catalog) => {
      const state = {catalog, index: indexCatalog(catalog), view, body, dialog, tabs: [...view.querySelectorAll('.ce-tabs a')],
        filters: {}, graph: {}, screen: null, lastSectionHash: '#overview'};
      pages.set(view, state);
      setup(state);
      refresh(state, view.isConnected ? location.hash : url.hash);
    }).catch(() => {
      body.innerHTML = '<p role="alert">研究数据加载失败。</p><button type="button">重试</button>';
      body.querySelector('button').addEventListener('click', start, {once: true});
    }).finally(() => body.removeAttribute('aria-busy'));
  };
  start();
}

addEventListener('hashchange', () => {
  const state = pages.get(document.querySelector('#bks-content'));
  if (state) refresh(state);
});

new MutationObserver(() => {
  const state = pages.get(document.querySelector('#bks-content'));
  if (state?.screen === 'graph') drawEdges(state.body, state.body.querySelectorAll('.ce-neighbor').length);
}).observe(document.documentElement, {attributes: true, attributeFilter: ['data-bks-theme']});
