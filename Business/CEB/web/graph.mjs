import { fields, labelOf } from './labels.mjs';
import { edgeDate, graphNeighborhood, matchesYears, normalize } from './model.mjs';
import { action, control, disclosure, el, fetchData, select } from './ui.mjs';

const ns = 'http://www.w3.org/2000/svg';
const center = { x: 480, y: 265 };
const graphTypes = {
  ownership: '产权与交易', employment: '任职与求学', research: '研发与专利',
  license: '许可与工程', commercial: '装置与商业化', history: '其他历史关系',
  candidate: '候选／冲突', navigation: '档案导航', taxonomy: '技术分类',
};
const nodeTypes = { organization: '组织', person: '人物', technology: '技术', information_product: '情报产品', other: '其他档案' };
const cache = new Map();

function svg(tag, attrs, ...children) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function getData(extended) {
  const key = extended ? 'graph_extended' : 'graph';
  if (!cache.has(key)) {
    cache.set(key, fetchData('./data/' + key + '.json').catch((error) => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

export async function findGraphEdge(id) {
  const graph = await getData(id.startsWith('nav:') || id.startsWith('TF'));
  return [...graph.edges, ...graph.candidate_edges].find((edge) => edge.id === id);
}

export function edgeCategory(edge) {
  if (edge.edge_kind === 'record_navigation') return 'navigation';
  if (edge.edge_kind === 'taxonomy') return 'taxonomy';
  if (edge.verification !== 'sourced_anchor') return 'candidate';
  if (/acqui|merg|divest|bought|sold|own|transfer|stake|joint_venture|split|spin|venture/.test(edge.type)) return 'ownership';
  if (/worked|studied|served|appoint|teach|led|succeed/.test(edge.type)) return 'employment';
  if (/invent|develop|patent|research|discover/.test(edge.type)) return 'research';
  if (/licen|design|engineer|construct|contract/.test(edge.type)) return 'license';
  if (/operat|start|commercial|suppl|produc|build|plant/.test(edge.type)) return 'commercial';
  return 'history';
}

function edgeLabel(edge) {
  return fields[edge.type] || labelOf(edge.type);
}

function draw(nodes, edges, focus, ctx) {
  const graphic = svg('svg', { viewBox: '0 0 960 530', tabindex: 0, 'aria-label': '交互关系图。方向键平移，加减号缩放，Home 复位。' });
  const defs = svg('defs', {});
  for (const type of Object.keys(graphTypes)) {
    defs.append(svg('marker', { id: 'arrow-' + type, markerWidth: 9, markerHeight: 9, refX: 8, refY: 4,
      orient: 'auto', markerUnits: 'userSpaceOnUse' },
    svg('path', { class: 'edge-arrow ' + type, d: 'M 0 0 L 8 4 L 0 8 Z' })));
  }
  const paths = svg('g', {});
  const dots = svg('g', {});
  const layer = svg('g', {}, paths, dots);
  graphic.append(defs, layer);

  let scale = 1;
  let offset = { x: 0, y: 0 };
  const transform = () => layer.setAttribute('transform', `translate(${offset.x} ${offset.y}) scale(${scale})`);
  const zoom = (factor) => {
    const next = Math.max(0.45, Math.min(4, scale * factor));
    offset = { x: center.x - (center.x - offset.x) * next / scale, y: center.y - (center.y - offset.y) * next / scale };
    scale = next;
    transform();
  };
  const reset = () => { scale = 1; offset = { x: 0, y: 0 }; transform(); };
  const coords = new Map([[focus, { ...center }]]);
  const surrounding = nodes.filter((node) => node.id !== focus);
  surrounding.forEach((node, index) => {
    const bands = surrounding.length > 21 && index >= 14;
    const innerCount = surrounding.length > 21 ? 14 : surrounding.length;
    const angle = (bands ? (index - innerCount) / (surrounding.length - innerCount) : index / innerCount) * Math.PI * 2;
    const rx = bands ? 395 : (surrounding.length > 21 ? 240 : 345);
    const ry = bands ? 218 : (surrounding.length > 21 ? 133 : 174);
    coords.set(node.id, { x: center.x + Math.cos(angle) * rx, y: center.y + Math.sin(angle) * ry });
  });
  const segments = [];
  const pairs = new Map();
  for (const edge of edges) {
    const pair = [edge.source, edge.target].sort().join('\0');
    const list = pairs.get(pair) || [];
    list.push(edge);
    pairs.set(pair, list);
  }
  for (const list of pairs.values()) {
    list.forEach((edge, index) => {
      const type = edgeCategory(edge);
      const link = svg('a', { href: ctx.edgeHref(edge.id), 'aria-label': `${edgeLabel(edge)} ${edge.id}` });
      link.append(svg('title', {}, `${ctx.index.label(edge.source)} → ${ctx.index.label(edge.target)} · ${edgeLabel(edge)}`));
      const hit = svg('path', { class: 'edge-hit' });
      const line = svg('path', { class: 'edge-line ' + type, 'marker-end': `url(#arrow-${type})` });
      link.append(hit, line);
      paths.append(link);
      segments.push({ hit, line, edge, bow: (index - (list.length - 1) / 2) * (edge.source < edge.target ? 24 : -24) });
    });
  }
  const rendered = new Map();
  for (const node of nodes) {
    const type = nodeTypes[node.type] ? node.type : 'other';
    const name = node.label_zh || node.label;
    const link = svg('a', { href: ctx.recordHref(node.id), 'data-node': node.id,
      'aria-label': `${name} · ${node.id}`, class: `graph-node ${type}${node.id === focus ? ' focal' : ''}` });
    link.append(svg('title', {}, `${name} · ${node.label} · ${node.id}`),
      svg('circle', { r: 9 }), svg('text', { x: 0, y: 24, 'text-anchor': 'middle' },
        name.length > 27 ? name.slice(0, 25) + '…' : name));
    dots.append(link);
    rendered.set(node.id, link);
  }
  function position() {
    for (const [id, node] of rendered) {
      const p = coords.get(id);
      node.setAttribute('transform', `translate(${p.x} ${p.y})`);
    }
    for (const { hit, line, edge, bow } of segments) {
      const a = coords.get(edge.source);
      const b = coords.get(edge.target);
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const dx = (b.x - a.x) / length;
      const dy = (b.y - a.y) / length;
      const d = edge.source === edge.target ?
        `M ${a.x - 7} ${a.y - 6} C ${a.x - 50} ${a.y - 58} ${a.x + 50} ${a.y - 58} ${a.x + 7} ${a.y - 6}` :
        `M ${a.x + dx * 9} ${a.y + dy * 9} Q ${(a.x + b.x) / 2 - dy * bow} ${(a.y + b.y) / 2 + dx * bow} ${b.x - dx * 11} ${b.y - dy * 11}`;
      hit.setAttribute('d', d);
      line.setAttribute('d', d);
    }
  }
  position();
  let drag;
  let dragged = false;
  graphic.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('a:not([data-node])')) return;
    const id = event.target.closest('[data-node]')?.dataset.node;
    drag = { x: event.clientX, y: event.clientY, id, pointer: event.pointerId };
    dragged = false;
  });
  graphic.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (!dragged && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
    if (!dragged) graphic.setPointerCapture(event.pointerId);
    dragged = true;
    const unit = graphic.getScreenCTM()?.a || 1;
    const dx = (event.clientX - drag.x) / unit;
    const dy = (event.clientY - drag.y) / unit;
    if (drag.id) {
      const p = coords.get(drag.id);
      p.x += dx / scale;
      p.y += dy / scale;
      position();
    } else {
      offset.x += dx;
      offset.y += dy;
      transform();
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  for (const event of ['pointerup', 'pointercancel', 'pointerleave']) {
    graphic.addEventListener(event, () => { drag = null; });
  }
  graphic.addEventListener('click', (event) => {
    if (dragged && event.detail) { event.preventDefault(); event.stopPropagation(); }
    dragged = false;
  }, true);
  graphic.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.18 : 1 / 1.18);
  }, { passive: false });
  graphic.addEventListener('keydown', (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const moves = { ArrowLeft: [35, 0], ArrowRight: [-35, 0], ArrowUp: [0, 35], ArrowDown: [0, -35] };
    if (moves[event.key]) {
      const [dx, dy] = moves[event.key];
      offset.x += dx;
      offset.y += dy;
      transform();
    } else if (event.key === '+' || event.key === '=') zoom(1.25);
    else if (event.key === '-') zoom(0.8);
    else if (event.key === 'Home') reset();
    else return;
    event.preventDefault();
  });
  return el('div', { class: 'graph-frame' },
    el('div', { class: 'graph-toolbar' },
      action('＋', () => zoom(1.25), { 'aria-label': '放大图谱' }),
      action('−', () => zoom(0.8), { 'aria-label': '缩小图谱' }),
      action('复位', reset)), graphic);
}

function edgeTable(edges, params, ctx) {
  const groups = Map.groupBy(edges, (edge) => edge.transaction_id || edge.id);
  const size = 20;
  const pages = Math.max(1, Math.ceil(groups.size / size));
  const page = Math.min(pages, Math.max(1, parseInt(params.get('ep'), 10) || 1));
  const rows = [...groups].slice((page - 1) * size, page * size).map(([key, set]) => {
    const list = el('ul', { class: 'refs' }, set.map((edge) => el('li', {}, ctx.edgeLink(edge.id,
      `${ctx.index.label(edge.source)} → ${ctx.index.label(edge.target)} · ${edgeLabel(edge)}`),
    el('small', {}, edge.date || '日期未知', ' · ', graphTypes[edgeCategory(edge)]))));
    return el('tr', {}, el('td', {}, set[0].transaction_id ? ctx.recordLink(key, key) : key), el('td', {}, list));
  });
  return el('section', { class: 'cii-section' },
    el('h3', {}, `关系表 · ${edges.length} 条关系 · ${groups.size} 个分组`),
    rows.length ? el('div', { class: 'table-scroll', tabindex: 0, 'aria-label': '图谱关系表' },
      el('table', {}, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, '编号'), el('th', { scope: 'col' }, '方向、类型与原始日期'))), el('tbody', {}, rows))) :
      el('p', {}, '当前筛选没有关系。'),
    ctx.pagination(page, pages, 'ep'));
}

export function renderGraph(container, params, ctx, restoreFocus) {
  const extended = params.has('nav') || params.has('tax');
  const load = async () => {
    container.replaceChildren(el('p', { role: 'status' }, '正在载入关系图谱…'));
    try {
      const data = await getData(extended);
      if (!container.isConnected) return;
      const byId = new Map(data.nodes.map((node) => [node.id, node]));
      const focus = byId.has(params.get('focus')) ? params.get('focus') : 'scientific-design';
      const change = (keys) => ctx.change({ ep: '', ...keys });
      const toggle = (key, title) => el('label', { class: 'cii-check' }, el('input', {
        type: 'checkbox', checked: params.has(key),
        onchange: (event) => change({ [key]: event.target.checked ? '1' : '' }),
      }), title);
      const focusSearch = el('input', { type: 'search', placeholder: '名称、别名或 ID', list: 'graph-choices', 'aria-label': '聚焦实体' });
      const options = el('datalist', { id: 'graph-choices' });
      function choices() {
        const q = normalize(focusSearch.value);
        const matches = data.nodes.filter((n) => normalize([n.id, n.label, n.label_zh,
          ...(ctx.index.aliases.get(n.id) || [])].join(' ')).includes(q));
        options.replaceChildren(...matches.slice(0, 18).map((n) => el('option', { value: n.id, label: n.label_zh || n.label })));
        return matches;
      }
      focusSearch.addEventListener('input', choices);
      const focusStatus = el('span', { role: 'status' });
      const form = el('form', { class: 'cii-search', onsubmit: (event) => {
        event.preventDefault();
        const id = focusSearch.value.trim();
        const hit = byId.get(id) || choices()[0];
        if (hit && id) change({ focus: hit.id, extent: '', gp: '' });
        else focusStatus.textContent = '没有找到可聚焦的档案。';
      } }, focusSearch, el('button', { type: 'submit' }, '聚焦'));
      const all = [...data.edges, ...(params.has('candidate') ? data.candidate_edges : [])];
      const filters = Object.fromEntries(params);
      const category = (edge) => {
        const type = edgeCategory(edge);
        if (type === 'navigation' && !params.has('nav')) return false;
        if (type === 'taxonomy' && !params.has('tax')) return false;
        return (!filters.edgeKind || filters.edgeKind === type) &&
          (!filters.rel || filters.rel === edge.type) &&
          matchesYears(edgeDate(edge), filters);
      };
      const hops = params.get('hops') === '2' ? 2 : 1;
      const area = params.get('extent') === 'all' ? { ids: data.nodes.map((n) => n.id), edges: all.filter(category) } :
        graphNeighborhood(all, focus, hops, category);
      const size = 32;
      const pages = Math.max(1, Math.ceil(area.ids.length / size));
      const page = Math.max(1, Math.min(pages, parseInt(params.get('gp'), 10) || 1));
      const shown = new Set(area.ids.slice((page - 1) * size, page * size));
      const visualEdges = area.edges.filter((edge) => shown.has(edge.source) && shown.has(edge.target));
      const kinds = [...new Set(all.filter((edge) => !['navigation', 'taxonomy'].includes(edgeCategory(edge)) ||
          (edgeCategory(edge) === 'navigation' ? params.has('nav') : params.has('tax'))).map((edge) => edge.type))].sort();
      const extent = el('div', { class: 'cii-filters graph-extent' },
        select('范围', [['', '当前实体附近'], ['all', '探索全部档案']], filters.extent || '', (v) => change({ extent: v, gp: '' })),
        select('跳数', [['', '一跳'], ['2', '两跳']], filters.hops || '', (v) => change({ hops: v, gp: '' })));
      const panels = disclosure('关系与时间筛选', el('div', { class: 'cii-filters' },
        select('关系类别', [['', '各类关系'], ...Object.entries(graphTypes)], filters.edgeKind || '', (v) => change({ edgeKind: v, gp: '' })),
        select('关系谓词', [['', '任意谓词'], ...kinds.map((type) => [type, fields[type] || labelOf(type)])], filters.rel || '',
          (v) => change({ rel: v, gp: '' })),
        ...ctx.dateControls(params, (v) => change({ ...v, gp: '' }))));
      panels.open = ['edgeKind', 'rel', 'from', 'to', 'dates'].some((key) => params.has(key));
      const legend = disclosure('图例与操作',
        el('p', {}, '节点按档案类型着色。拖动节点改变位置，拖动空白平移。点节点或线查看证据。'),
        el('div', { class: 'graph-legend' }, Object.entries(nodeTypes).map(([type, name]) =>
          el('span', { class: 'node-key ' + type }, name))),
        el('div', { class: 'graph-legend' }, Object.entries(graphTypes).map(([type, name]) =>
          el('span', { class: 'edge-key ' + type }, name))));
      container.replaceChildren(...[
        el('p', { class: 'dim' }, '历史研究视角。股权、任职与品牌归属应结合记录日期和有效期阅读。'),
        form, focusStatus, extent, panels,
        el('div', { class: 'cii-actions' }, toggle('candidate', '候选与冲突'), toggle('nav', '档案导航'), toggle('tax', '技术分类'),
          ctx.routeLink('清除图谱筛选', { view: 'graph' })),
        el('p', { class: 'dim' }, `${filters.extent === 'all' ? '全部档案' : ctx.index.label(focus)} · 当前绘制 ${shown.size}/${area.ids.length} 节点、${visualEdges.length} 条连线`),
        draw([...shown].map((id) => byId.get(id)), visualEdges, focus, ctx),
        legend,
        ctx.pagination(page, pages, 'gp'),
        edgeTable(area.edges, params, ctx),
      ].filter(Boolean));
      restoreFocus?.();
    } catch {
      container.replaceChildren(el('p', { role: 'alert' }, '图谱载入失败。'), action('重试图谱', load));
    }
  };
  load();
}
