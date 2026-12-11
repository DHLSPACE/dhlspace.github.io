import { safeUrl } from './model.mjs';

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child != null));
  return node;
}

export async function fetchData(url, as = 'json') {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response[as]();
}

export function external(url, text = '打开原始来源') {
  const href = safeUrl(url);
  return href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'text-link' }, text) :
    el('span', { class: 'dim' }, '来源链接待查');
}

export const action = (text, onclick, attrs = {}) => el('button', { type: 'button', onclick, ...attrs }, text);
export const section = (title, ...children) => el('section', { class: 'cii-section' }, el('h3', {}, title), ...children);
export const disclosure = (title, ...children) => el('details', {}, el('summary', {}, title), ...children);
export const control = (label, input) => el('label', { class: 'cii-control', 'data-control': label }, el('span', {}, label), input);

export function select(label, options, value, onchange, attrs = {}) {
  const input = el('select', { onchange: (event) => onchange(event.target.value), ...attrs },
    options.map(([k, text]) => el('option', { value: k }, text)));
  if (options.some(([key]) => key === value)) input.value = value;
  return control(label, input);
}

export function downloadCsv(rows, filename) {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value) => {
    const text = String(value ?? '');
    const neutral = /^[\s\uFEFF]*[=+@-]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + neutral.replaceAll('"', '""') + '"';
  };
  const csv = '\uFEFF' + [keys.map(escape).join(','), ...rows.map((row) => keys.map((key) => escape(row[key])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function inline(text, resolve) {
  const content = [];
  let position = 0;
  for (const match of text.matchAll(/\[([^\]]+)\]\(([^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*/g)) {
    content.push(text.slice(position, match.index));
    const [, linkText, url, bold, code, italic] = match;
    if (linkText) content.push(safeUrl(url) ? external(url, linkText) : (resolve(url, linkText) || linkText));
    else if (bold) content.push(el('strong', {}, bold));
    else if (code) content.push(el('code', {}, code));
    else content.push(el('em', {}, italic));
    position = match.index + match[0].length;
  }
  content.push(text.slice(position));
  return content;
}

export function markdown(source, resolve = () => null) {
  const root = el('div', { class: 'cii-doc' });
  const lines = source.replaceAll('\r', '').split('\n');
  const cells = (line) => line.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.replaceAll('\\|', '|').trim());
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('|') && /^\|[\s:|-]+$/.test(lines[i + 1]?.trim() || '')) {
      const headings = cells(line).map((text) => el('th', { scope: 'col' }, ...inline(text, resolve)));
      const rows = [];
      i += 2;
      for (; lines[i]?.trim().startsWith('|'); i += 1) {
        rows.push(el('tr', {}, cells(lines[i]).map((text) => el('td', {}, ...inline(text, resolve)))));
      }
      i -= 1;
      root.append(el('div', { class: 'table-scroll', tabindex: 0, 'aria-label': '资料表格' },
        el('table', {}, el('thead', {}, el('tr', {}, headings)), el('tbody', {}, rows))));
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    if (heading) {
      root.append(el('h' + Math.min(6, heading[1].length + 2), {}, ...inline(heading[2], resolve)));
      continue;
    }
    const item = line.match(/^(?:[-*]|\d+\.)\s+(.*)/);
    if (!item) {
      root.append(el('p', {}, ...inline(line, resolve)));
      continue;
    }
    const ordered = /^\d+\./.test(line);
    const list = el(ordered ? 'ol' : 'ul', {}, el('li', {}, ...inline(item[1], resolve)));
    const matchNext = ordered ? /^\d+\.\s+(.*)/ : /^[-*]\s+(.*)/;
    while (lines[i + 1]?.trim().match(matchNext)) {
      i += 1;
      list.append(el('li', {}, ...inline(lines[i].trim().match(matchNext)[1], resolve)));
    }
    root.append(list);
  }
  return root;
}

export function lazyDocument(container, url, resolve) {
  const load = async () => {
    container.replaceChildren(el('p', { role: 'status' }, '正在载入资料…'));
    try {
      const contents = await fetchData(url, 'text');
      container.replaceChildren(markdown(contents, resolve));
    } catch {
      container.replaceChildren(el('p', { role: 'alert' }, '资料载入失败。'), action('重试', load));
    }
  };
  load();
}
