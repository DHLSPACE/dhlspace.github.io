import { fields, labelOf } from './labels.mjs';
import { dateOf, referenceKeys, split, stateOf, tableNames } from './model.mjs';
import { action, disclosure, el, external, lazyDocument, section } from './ui.mjs';

const primary = {
  organizations: ['entity_type', 'country_or_origin', 'role_ids', 'founding_year', 'historical_anchor', 'technology_focus', 'identity_scope',
    'current_status', 'current_status_as_of', 'current_status_note', 'current_status_source_ids'],
  people: ['type', 'research_anchor', 'org_ids'],
  technologies: ['sector', 'historical_time_note', 'research_anchor', 'candidate_org_ids', 'candidate_org_ids_note'],
  product_routes: ['technology_id', 'feedstocks', 'intermediates', 'products', 'catalyst_family', 'downstream', 'notes', 'source_locator'],
  plants: ['stage', 'announcement_date', 'license_award_date', 'start_up_date', 'date_basis',
    'capacity', 'capacity_unit', 'capacity_basis', 'site', 'owner_id', 'process_id', 'licensor_id', 'co_licensor_ids',
    'process_designer_id', 'epc_id', 'status_scope', 'notes', 'source_locator'],
  timeline: ['date_or_period', 'date_precision', 'detail', 'entity_ids'],
  transactions: ['event_type', 'buyer_ids', 'seller_ids', 'target_ids', 'announced_date', 'closed_date', 'date_precision',
    'deal_status', 'stake_percent', 'price_amount', 'currency', 'price_basis', 'price_basis_note', 'note', 'source_locator'],
  patents: ['publication_number', 'jurisdiction', 'inventor_ids', 'inventors', 'original_assignee_ids', 'assignee_note',
    'technology_id', 'priority_date', 'priority_date_basis', 'filing_date', 'publication_date', 'legal_status', 'metadata_review', 'research_note'],
  bibliography: ['type', 'author', 'year', 'isbn_or_identifier', 'edition_note', 'priority', 'chinese_translation', 'metadata_review', 'reading_status', 'research_value'],
  research_topics: ['research_value', 'research_query', 'chinese_translation'],
  sources: ['publisher', 'type', 'publication_date', 'publication_date_note', 'retrieved_on', 'review_origin',
    'v03_checked_on', 'v03_review_scope', 'review_scope_type', 'access_note', 'url'],
  relations: ['subject_id', 'relation_type', 'object_id', 'event_date_or_period', 'date_precision', 'date_basis',
    'reference_event_date', 'valid_from', 'valid_to', 'event_semantics', 'identity_note', 'transaction_id', 'note'],
  identity_periods: ['label', 'identity_scope', 'entity_id', 'valid_from', 'valid_to', 'interval_semantics', 'note'],
  technology_families: ['parent_technology_id', 'child_technology_id', 'relationship', 'note'],
  revision_log: ['entity_id', 'field', 'old_value', 'new_value', 'reason'],
  historical_metrics: ['entity_id', 'period', 'metric', 'value', 'unit', 'basis', 'source_locator'],
  research_queue: ['priority', 'target_ids', 'research_query', 'acceptance_evidence'],
  roles: ['business_model', 'moat', 'deliverable'],
  information_products: ['type'],
};

// Reading questions drawn from the supplied case archive and master report.
const caseQuestions = {
  CS01: ['实践学院如何把工厂现场问题纳入工程训练？', '前雇主、工程团队与教育网络分别怎样支持创业？'],
  CS02: ['氧化反应与后续纯化分别解决了哪些工程问题？', '研发、专利权、工程设计、许可与产业经营分别由谁承担？'],
  CS03: ['授权公告所列设计、催化剂与开车支持各覆盖哪些阶段？', '一次性许可和工程服务怎样与后续催化剂业务衔接？'],
  CS04: ['PO/TBA 联产如何受物料、能量整合和现场条件影响？', '联产品市场、销售渠道和资金来源如何影响装置复制？'],
  CS05: ['哪些中试与长周期运行证据能区分杂质积累、堵塞和腐蚀？', '公用工程经济性、浮息债务与合资退出机制如何相互影响？'],
  CS06: ['同一工艺放在不同原料和公用工程条件下，哪些技术经济指标会变化？', '怎样把区位、既有资产与客户需求纳入项目比较？'],
  CS07: ['怎样区分发明、工艺验证、工程放大及装置执行？', 'Sohio 与 Badger 案例中，工程与转授权分别如何分工？'],
  CS08: ['选址或公用工程条件改变时，哪些设计基础需要复核？', '合同如何界定现场交接、变更管理与性能保证？'],
  CS09: ['哪些环节把分子发现转变为可连续运行的工业路线？', '原料供应、客户应用和专利范围各如何影响商业化？'],
  CS10: ['反应平衡、催化剂、材料与压缩机如何共同限定工程放大？', '大学研究与企业的工程商业化分别贡献了什么？'],
  CS11: ['副产物流如何成为可供其他装置使用的原料？', '产品组合、物料互供、共用设施怎样形成范围经济？'],
  CS12: ['比较裂化路线时，催化剂再生与材料投入应如何计入？', '许可费用、客户需求和协同研发如何影响路线竞争？'],
  CS13: ['尼龙与聚乙烯商业化需要哪些过程和设备能力？', '研发、专利、设备与营销资源怎样形成互补？'],
  CS14: ['PO/SM、PO/TBA 与 HPPO 的进料、公用工程及联产品怎样比较？', '过墙供料、联产品市场与资本支出如何影响路线选择？'],
  CS15: ['如何区分 DMTO 中试、进料能力与实际产品规模？', '科研机构、工程设计和产业合作分别负责哪些交付？'],
  CS16: ['如何区分工艺技术经济、市场分析与价格基准的数据方法？', '报告、数据库、价格基准和咨询如何形成不同的产品？'],
  CS17: ['分拆涉及哪些生产平台及由各业务共享的工程资源？', '资产组合、资本配置与客户需求如何重划业务边界？'],
  CS18: ['调查涉及哪些开车审查、机械完整性与变更管理问题？', '企业如何记录并落实过程安全的组织学习？'],
  CS19: ['不同交易的技术资产涉及哪些许可、耗材与软件能力？', '比较交易前，如何对齐披露日期、持股比例及金额口径？'],
};

function ref(id, ctx, showId = true) {
  const entry = ctx.index.byId.get(id);
  return entry ? ctx.recordLink(id, showId && ctx.index.label(id) !== id ? `${id} · ${ctx.index.label(id)}` : ctx.index.label(id)) :
    el('span', { class: 'dim' }, id);
}

function links(ids, ctx) {
  return el('ul', { class: 'refs' }, ids.map((id) => el('li', {}, ref(id, ctx))));
}

function fieldList(record, keys, ctx) {
  return el('dl', { class: 'fields' }, keys.flatMap((key) => {
    const raw = record[key];
    let value = labelOf(raw);
    if (key === 'url') value = external(raw);
    else if (raw && referenceKeys.has(key)) value = links(split(raw), ctx);
    else if (!raw) value = '待核／未知';
    return [el('dt', {}, fields[key] || key), el('dd', { class: raw ? null : 'dim' }, value)];
  }));
}

function evidence(claims, sourceIds, ctx) {
  return section('证据与出处',
    el('p', { class: 'dim' }, '复合锚点只覆盖其定位部分。继承的原书章页保留前版定位，v0.3 未重新校勘原书全文。'),
    ...(claims.length ? claims.map((record) => el('article', { class: 'claim' },
      el('h4', {}, ctx.recordLink(record.id, record.id), ' · ', fields[record.field] || record.field),
      el('p', { class: 'dim' }, labelOf(record.verification), ' · ', labelOf(record.assertion_scope)),
      fieldList(record, ['value', 'source_id', 'source_locator', 'evidence_origin', 'review_note', 'confidence_note'], ctx))) :
      [el('p', { class: 'dim' }, '逐字段证据定位待研究。')]),
    sourceIds.length ? links(sourceIds, ctx) : el('p', { class: 'dim' }, '来源清单待研究。'));
}

function related(entries, ctx) {
  const groups = Map.groupBy(entries, (entry) => entry.table);
  return [...groups].filter(([table]) => table !== 'entity_aliases').map(([table, rows]) =>
    disclosure(`${tableNames[table]} · ${rows.length}`, el('ul', { class: 'refs' }, rows.map((entry) => {
      const r = entry.record;
      return el('li', {}, ref(r.id, ctx), dateOf(r) ? el('small', {}, dateOf(r)) : null,
        stateOf(r) ? el('small', {}, labelOf(stateOf(r))) : null);
    }))));
}

function connected(ctx, id) {
  const entry = ctx.index.byId.get(id);
  const bound = new Set(Object.entries(entry.record).flatMap(([name, value]) =>
    referenceKeys.has(name) ? split(value) : []));
  const seen = new Map();
  for (const item of [...(ctx.index.linked.get(id) || []), ...[...bound].map((key) => ctx.index.byId.get(key))]) {
    if (item && item.id !== id && item.table !== 'sources' && item.table !== 'claims') seen.set(item.id, item);
  }
  return [...seen.values()];
}

function caseBody(r, items, ctx) {
  const records = split(r.entity_ids).map((id) => ctx.index.byId.get(id)).filter(Boolean);
  const eng = records.filter((entry) => ['technologies', 'plants', 'product_routes'].includes(entry.table));
  const org = records.filter((entry) => ['organizations', 'people', 'information_products'].includes(entry.table));
  const jobs = items.filter((entry) => entry.table === 'research_queue' ||
    (entry.table === 'case_studies' && entry.id !== r.id));
  const [engineering, business] = caseQuestions[r.id] || [];
  return [
    section('史料摘要', el('p', {}, r.source_summary || '待研究')),
    section('工程问题', el('p', {}, engineering || '工程问题待补。'), eng.length ? links(eng.map((entry) => entry.id), ctx) : null),
    section('组织与商业', el('p', {}, business || '组织与商业问题待补。'), org.length ? links(org.map((entry) => entry.id), ctx) : null),
    section('案例来源定位', fieldList(r, ['source_locator', 'source_ids'], ctx)),
    section('分析与研究问题', el('p', {}, r.analytical_lesson || '待研究'), jobs.length ? links(jobs.map((entry) => entry.id), ctx) : null),
    section('相关实体', links(split(r.entity_ids), ctx)),
  ];
}

function transactions(items, ctx) {
  const ids = new Set(items.flatMap(({ record, table, id }) =>
    table === 'transactions' ? [id] : split(record.transaction_id)));
  return ids.size ? section(`关联交易 · ${ids.size} 笔`, links([...ids], ctx)) : null;
}

export function recordDetail(entry, ctx) {
  const { record: r, table, id } = entry;
  const relatedItems = connected(ctx, id);
  const claims = (ctx.index.claims.get(id) || []).filter((c) => c.verification !== 'superseded');
  const sourceIds = [...new Set([...split(r.source_ids || r.source_id), ...claims.map((c) => c.source_id)])];
  const keys = primary[table] || [];
  const remainder = Object.keys(r).filter((key) => !['id', 'name_zh', 'name_en', 'title', 'url', 'source_ids', ...keys].includes(key));
  const profile = ctx.index.profiles.has(id) && disclosure('阅读专题档案');
  if (profile) {
    const body = el('div');
    profile.append(body);
    profile.addEventListener('toggle', () => {
      if (profile.open && !body.firstChild) lazyDocument(body, './docs/profiles/' + encodeURIComponent(id) + '.md', ctx.resolveDoc);
    });
  }
  const historical = relatedItems.filter((item) => item.table === 'relations' && item.record.verification === 'sourced_anchor');
  const perspectives = [
    ...relatedItems.filter((item) => item.table === 'relations' && item.record.transaction_id === id),
    ...(ctx.index.timelineNotes.get(id) || []),
  ];
  const main = table === 'case_studies' ? caseBody(r, relatedItems, ctx) :
    [section('档案', fieldList(r, table === 'claims' ? Object.keys(r).filter((key) => key !== 'id') : keys, ctx))];
  const inCore = ['organizations', 'people', 'technologies', 'information_products'].includes(table);
  const inExtended = ['plants', 'patents', 'bibliography', 'sources', 'case_studies',
    'transactions', 'product_routes', 'research_queue'].includes(table);
  return [
    el('h2', { id: 'detail-title', tabindex: -1 }, ctx.index.title(entry)),
    el('div', { class: 'detail-meta' }, id, r.name_zh && r.name_en ? ` · ${r.name_en}` : ''),
    stateOf(r) && el('p', { class: 'detail-state', 'data-state': stateOf(r) }, labelOf(stateOf(r))),
    table === 'research_topics' && el('p', { class: 'dim' }, '题名和版本待辨识，列在研究主题中。'),
    table === 'organizations' && el('p', { class: 'dim' }, '状态取自所列证据日期。法定身份与现时持股需要另行核对。'),
    table === 'people' && el('p', { class: 'dim' }, '候选组织是检索线索。任职等历史叙述见有方向的关系。'),
    table === 'sources' && r.status === 'local_full_text_available' &&
      el('p', { class: 'dim' }, '原书全文未随 v0.3 提供，本版继承旧章页。'),
    el('div', { class: 'cii-actions' }, action('复制深链接', ctx.copyLink),
      inCore || inExtended ? ctx.graphLink(id, inExtended) : null, r.url ? external(r.url) : null),
    ...main,
    profile,
    evidence(claims, sourceIds, ctx),
    perspectives.length ? section('同一交易的各条叙述', links(perspectives.map((item) => item.id), ctx)) : null,
    table === 'transactions' ? null : transactions(relatedItems, ctx),
    historical.length ? section(`图谱近邻 · ${historical.length} 条关系`,
      links([...new Set(historical.flatMap(({ record }) => [record.subject_id, record.object_id]).filter((key) => key !== id))]
        .slice(0, 12), ctx),
      ctx.graphLink(id)) : null,
    relatedItems.length ? section('交叉档案', ...related(relatedItems, ctx)) : null,
    remainder.length && table !== 'claims' ? disclosure('其他原始字段与版本信息', fieldList(r, remainder, ctx)) : null,
  ].filter(Boolean);
}

export function edgeDetail(edge, ctx) {
  const entry = ctx.index.byId.get(edge.id);
  if (entry?.table === 'relations' || entry?.table === 'technology_families') return recordDetail(entry, ctx);
  return [
    el('h2', { id: 'detail-title', tabindex: -1 }, '档案导航关系'),
    el('p', { class: 'dim' }, '由记录的外键生成，用于跳转相关档案。'),
    el('p', {}, ref(edge.source, ctx), ' → ', ref(edge.target, ctx)),
    el('p', {}, fields[edge.type] || edge.type),
    action('复制深链接', ctx.copyLink),
    evidence([], edge.source_ids || [], ctx),
  ];
}
