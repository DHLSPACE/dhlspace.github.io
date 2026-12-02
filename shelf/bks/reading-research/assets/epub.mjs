import {countText} from './model.mjs';

const MAX_INPUT = 120 * 1024 ** 2;
const MAX_DOCUMENT = 12 * 1024 ** 2;
const MAX_TEXT_TOTAL = 80 * 1024 ** 2;
const UTF8 = new TextDecoder('utf-8', {fatal: true});

function entryReader(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const u16 = (i) => view.getUint16(i, true);
  const u32 = (i) => view.getUint32(i, true);
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  if (end < Math.max(0, bytes.length - 65557) || u16(end + 4) || u16(end + 6)) throw new Error('EPUB 压缩目录不可读取。');
  const entries = new Map();
  let pos = u32(end + 16);
  const count = u16(end + 10);
  if (count > 25000 || pos >= end) throw new Error('EPUB 的文件数量或压缩目录异常。');
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw new Error('EPUB 压缩目录已损坏。');
    const nameLength = u16(pos + 28);
    const name = UTF8.decode(bytes.subarray(pos + 46, pos + 46 + nameLength));
    if (entries.has(name)) throw new Error('EPUB 含相同路径的重复文件。');
    entries.set(name, {flags: u16(pos + 8), method: u16(pos + 10), compressed: u32(pos + 20), size: u32(pos + 24), offset: u32(pos + 42)});
    pos += 46 + nameLength + u16(pos + 30) + u16(pos + 32);
  }
  return async (name) => {
    const file = entries.get(name);
    if (!file || file.offset + 30 > end || u32(file.offset) !== 0x04034b50) throw new Error('EPUB 内找不到 ' + name);
    if (file.flags & 1) throw new Error('此 EPUB 文档已加密。');
    if (file.size > MAX_DOCUMENT) throw new Error('单个 EPUB 文档超过 12 MB。');
    const start = file.offset + 30 + u16(file.offset + 26) + u16(file.offset + 28);
    if (start + file.compressed > end) throw new Error('EPUB 压缩长度异常。');
    const data = bytes.subarray(start, start + file.compressed);
    if (file.method === 0) return data;
    if (file.method !== 8) throw new Error('EPUB 使用了不支持的压缩方法。');
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const expanded = new Uint8Array(file.size);
    let offset = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (offset + value.length > file.size) {
        await reader.cancel();
        throw new Error('EPUB 解压后大小与目录不一致。');
      }
      expanded.set(value, offset);
      offset += value.length;
    }
    if (offset !== file.size) throw new Error('EPUB 文档没有完整解压。');
    return expanded;
  };
}

const xmlNamed = {nbsp: '&#160;', ndash: '&#8211;', mdash: '&#8212;', hellip: '&#8230;', lsquo: '&#8216;',
  rsquo: '&#8217;', ldquo: '&#8220;', rdquo: '&#8221;', middot: '&#183;', copy: '&#169;', shy: '&#173;'};

function xml(bytes, name) {
  const text = bytes[0] === 255 && bytes[1] === 254 ? new TextDecoder('utf-16le').decode(bytes)
    : bytes[0] === 254 && bytes[1] === 255 ? new TextDecoder('utf-16be').decode(bytes) : UTF8.decode(bytes);
  const normalized = text.replace(/&(\w+);/g, (all, entity) => xmlNamed[entity] || all);
  const doc = new DOMParser().parseFromString(normalized, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('无法解析 ' + name);
  return doc;
}

const elements = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const skip = new Set(['script','style','nav','head','svg','math','rt','rp','noscript']);
const blocks = new Set(['p','section','article','div','br','li','td','h1','h2','h3','h4','blockquote']);
function visible(node) {
  if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue;
  if (node.nodeType !== 1 || skip.has(node.localName.toLowerCase()) ||
      node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return '';
  const text = [...node.childNodes].map(visible).join('');
  return blocks.has(node.localName.toLowerCase()) ? ' ' + text + ' ' : text;
}

export async function readEpub(file) {
  if (file.size > MAX_INPUT) throw new Error('请选择 120 MB 以内的 EPUB。');
  const read = entryReader(await file.arrayBuffer());
  const container = xml(await read('META-INF/container.xml'), 'container.xml');
  const opfName = elements(container, 'rootfile')[0]?.getAttribute('full-path');
  if (!opfName) throw new Error('EPUB 容器缺少书籍清单。');
  const opf = xml(await read(opfName), opfName);
  const manifest = new Map(elements(opf, 'item').map((node) => [node.getAttribute('id'),node]));
  const chapters = [];
  const failures = [];
  const seen = new Set();
  let totalBytes = 0;
  for (const spine of elements(opf, 'itemref')) {
    const item = manifest.get(spine.getAttribute('idref'));
    if (!item || !['application/xhtml+xml','text/html'].includes(item.getAttribute('media-type'))) continue;
    const reference = new URL(item.getAttribute('href'), 'https://epub.invalid/' + opfName);
    if (reference.origin !== 'https://epub.invalid') continue;
    const name = decodeURIComponent(reference.pathname.slice(1));
    if (seen.has(name)) continue;
    seen.add(name);
    let document;
    try {
      const bytes = await read(name);
      totalBytes += bytes.length;
      if (totalBytes > MAX_TEXT_TOTAL) throw new RangeError('EPUB 文本文档合计超过 80 MB。');
      document = xml(bytes, name);
    } catch (error) {
      if (error instanceof RangeError) throw error;
      failures.push(name);
      continue;
    }
    const body = elements(document, 'body')[0];
    if (!body) continue;
    const title = (['h1','h2','h3'].map((tag) => elements(body, tag)[0]?.textContent).find(Boolean) ||
                   elements(document, 'title')[0]?.textContent || name.split('/').at(-1)).trim().slice(0, 140);
    const roles = [body, ...elements(body,'section').slice(0,3)].map((node) =>
      node.getAttribute('epub:type') || node.getAttribute('role') || '').join(' ');
    const excluded = /\b(?:toc|nav|index|copyright|colophon|bibliography|endnotes|footnotes|titlepage|cover|frontmatter|backmatter|glossary)\b/i;
    const initial = spine.getAttribute('linear') !== 'no' && !/\bnav\b/.test(item.getAttribute('properties') || '') &&
      !excluded.test([roles,title,name.split('/').at(-1).replaceAll('_','-')].join(' ')) &&
      !/^(?:目录|目錄|版权|版權|参考文献|參考文獻|参考书目|參考書目|索引|注释|註釋)/.test(title);
    const counts = countText(visible(body));
    chapters.push({name, title, initial: initial && Boolean(counts.han || counts.words), ...counts});
  }
  return {chapters, failures};
}
