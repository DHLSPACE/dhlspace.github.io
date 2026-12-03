(() => {
  'use strict';
  const storageKey = 'fl-watch-records-v1';
  const schema = 'fl-watch-v1';
  const statuses = {
    want: '想看', watching: '在看', watched: '已看', paused: '搁置', dropped: '弃看',
  };
  const columns = ['id', 'title', 'year', 'status', 'watchedOn', 'score', 'progress', 'note', 'updatedAt'];
  const validId = /^(fl|list|own)-[a-z0-9-]{4,100}$/;
  const statusOf = value => Object.hasOwn(statuses, value) ? value :
    Object.keys(statuses).find(key => statuses[key] === value);
  const keyOf = text => text.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const catalog = new Map();
  let records = new Map();
  let temporary = false;
  let loadError = '';
  const listeners = new Set();
  const message = document.getElementById('watch-message');

  function text(value, max) {
    if (value == null) return '';
    if (typeof value !== 'string' || value.length > max) throw new Error('文字字段格式错误或超出长度。');
    return value.trim();
  }

  function record(row) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('记录行格式无效。');
    const status = statusOf(row.status);
    const title = text(row.title, 400);
    const watchedOn = text(row.watchedOn, 10);
    const year = row.year == null || row.year === '' ? null : Number(row.year);
    const score = row.score == null || row.score === '' ? null : Number(row.score);
    if (typeof row.id !== 'string' || !validId.test(row.id) || !status || !title) throw new Error('片目 ID、片名或观看状态无效。');
    if (year !== null && (!Number.isInteger(year) || year < 1800 || year > 2200)) throw new Error('年份必须是 1800–2200 的整数。');
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 10)) throw new Error('评分必须在 0–10 之间。');
    if (watchedOn && (!/^\d{4}-\d{2}-\d{2}$/.test(watchedOn) || !Number.isFinite(Date.parse(watchedOn)) ||
        new Date(watchedOn).toISOString().slice(0, 10) !== watchedOn)) throw new Error('观看日期无效。');
    const updatedAt = row.updatedAt ? new Date(row.updatedAt) : new Date();
    if (!Number.isFinite(updatedAt.getTime())) throw new Error('更新时间无效。');
    return {id: row.id, title, year, status, watchedOn, score, progress: text(row.progress, 180),
      note: text(row.note, 4000), updatedAt: updatedAt.toISOString()};
  }

  function decode(raw) {
    const data = JSON.parse(raw);
    if (data?.schema !== schema || !Array.isArray(data.records)) throw new Error('不是 FL 观看记录 JSON。');
    return new Map(data.records.map(row => {
      const item = record(row);
      return [item.id, item];
    }));
  }

  function read() {
    if (temporary) return records;
    let raw;
    try { raw = localStorage.getItem(storageKey); }
    catch { temporary = true; return records; }
    return raw ? decode(raw) : new Map();
  }

  function tell(value = '') {
    if (message) message.textContent = value || loadError ||
      (temporary ? '目前只能临时保存，关闭前可导出备份。' : '');
  }

  try { records = read(); }
  catch { loadError = '浏览器里的观看记录无法读取。导入备份后会恢复可编辑状态。'; }
  tell();

  function update(next) {
    if (!temporary) {
      try { localStorage.setItem(storageKey, JSON.stringify({schema, records: [...next.values()]})); }
      catch (error) {
        if (error.name === 'SecurityError') temporary = true;
        else throw new Error('浏览器无法保存。可先导出已有记录，再清理存储空间。');
      }
    }
    loadError = '';
    records = next;
    tell();
    for (const listener of listeners) listener();
  }

  addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    try {
      records = read();
      loadError = '';
      for (const listener of listeners) listener();
    } catch { tell('另一页面写入了无法读取的记录。'); }
  });

  function ownId() {
    return 'own-' + [...crypto.getRandomValues(new Uint8Array(12))]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function register(items) {
    for (const item of items) catalog.set(item.id, item);
  }

  function findWork(title, year, existing) {
    if (!year) return undefined;
    const key = keyOf(title);
    const matched = new Set();
    for (const item of catalog.values()) {
      if (Number(item.year) === Number(year) &&
          [item.title, ...(item.aliases || [])].some(alias => keyOf(alias) === key)) matched.add(item.id);
    }
    for (const item of existing.values()) {
      if (Number(item.year) === Number(year) && keyOf(item.title) === key) matched.add(item.id);
    }
    return matched.size === 1 ? matched.values().next().value : undefined;
  }

  function csvRows(input) {
    const rows = [];
    let row = [], cell = '', quoted = false, closed = false;
    for (let i = 0; i < input.length; i++) {
      const char = input[i];
      if (quoted) {
        if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
        else if (char === '"') { quoted = false; closed = true; }
        else cell += char;
      } else if (char === ',' || char === '\n' || char === '\r') {
        row.push(cell); cell = ''; closed = false;
        if (char !== ',') {
          if (char === '\r' && input[i + 1] === '\n') i++;
          if (row.some(Boolean)) rows.push(row);
          row = [];
        }
      } else if (char === '"' && !cell && !closed) quoted = true;
      else if (char === '"' || closed) throw new Error('CSV 的引号或分隔符不正确。');
      else cell += char;
    }
    if (quoted) throw new Error('CSV 有未闭合的引号。');
    if (cell || row.length) rows.push([...row, cell]);
    return rows;
  }

  const escapeCell = value => {
    const str = String(value ?? '');
    return '"' + (/^['=+\-@\t\r\n]/.test(str) ? "'" : '') + str.replaceAll('"', '""') + '"';
  };
  const unescapeCell = value => value.replace(/^'(?=['=+\-@\t\r\n])/, '');

  function fromCsv(raw) {
    const [header, ...body] = csvRows(raw);
    if (!header?.includes('title')) throw new Error('CSV 需要 title（片名）这一列。');
    const withIds = header.includes('id');
    return body.map((cells, index) => {
      if (cells.length !== header.length) throw new Error('CSV 第 ' + (index + 2) + ' 行列数不一致。');
      const values = Object.fromEntries(header.map((name, i) => [name, withIds ? unescapeCell(cells[i]) : cells[i]]));
      if (withIds && (!values.id || !values.status)) throw new Error('CSV 第 ' + (index + 2) + ' 行缺少 ID 或状态。');
      return values;
    });
  }

  async function importFile(file, preferImported) {
    if (file.size > 8 * 1024 * 1024) throw new Error('单个备份文件需小于 8 MB。');
    const raw = (await file.text()).replace(/^\uFEFF/, '');
    const json = !file.name.toLowerCase().endsWith('.csv');
    const incoming = json ? [...decode(raw).values()] : fromCsv(raw);
    const next = loadError ? new Map() : read();
    let added = 0, changed = 0, skipped = 0;
    for (const value of incoming) {
      const id = value.id || findWork(value.title, value.year, next) || ownId();
      const item = record({...value, id, status: value.status || 'want'});
      if (!next.has(id)) { next.set(id, item); added++; }
      else if (preferImported) { next.set(id, item); changed++; }
      else skipped++;
    }
    update(next);
    return '已新增 ' + added + ' 条、更新 ' + changed + ' 条、保留本机 ' + skipped + ' 条。';
  }

  function backup(type) {
    const values = [...records.values()];
    const name = 'fl-watch-' + new Date().toISOString().slice(0, 10);
    const json = type === 'json';
    const content = json ? JSON.stringify({schema, records: values}, null, 2) + '\n' :
      '\uFEFF' + [columns.join(','), ...values.map(row => columns.map(column => escapeCell(row[column])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([content], {type: json ? 'application/json' : 'text/csv;charset=utf-8'}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name + '.' + type;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'fl-dialog';
  dialog.setAttribute('aria-labelledby', 'watch-editor-heading');
  dialog.innerHTML = `<form class="fl-editor">
    <h2 id="watch-editor-heading">观看记录</h2>
    <label>片名<input name="title" maxlength="400" required></label>
    <div class="fl-editor-grid">
      <label>上映年份<input name="year" type="number" min="1800" max="2200"></label>
      <label>观看状态<select name="status">${Object.entries(statuses).map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('')}</select></label>
      <label>观看日期<input name="watchedOn" type="date"></label>
      <label>我的评分 / 10<input name="score" type="number" min="0" max="10" step="any" inputmode="decimal"></label>
    </div>
    <label>进度<input name="progress" maxlength="180" placeholder="例如 S02E03"></label>
    <label>短评<textarea name="note" rows="3" maxlength="4000"></textarea></label>
    <p class="muted" role="status" data-editor-message></p>
    <div class="fl-actions"><button type="submit" class="fl-primary">保存</button><button type="button" data-cancel>取消</button><button type="button" data-remove hidden>删除记录</button></div>
  </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const feedback = dialog.querySelector('[data-editor-message]');
  const remove = dialog.querySelector('[data-remove]');
  let selected;

  function open(item) {
    selected = item;
    const saved = item ? records.get(item.id) : null;
    const base = saved || item || {};
    form.reset();
    for (const name of columns.slice(1, -1)) form.elements.namedItem(name).value = base[name] ?? '';
    form.elements.status.value = saved?.status || 'want';
    form.elements.title.readOnly = Boolean(item && !item.id.startsWith('own-'));
    form.elements.year.readOnly = form.elements.title.readOnly;
    remove.hidden = !saved;
    feedback.textContent = '';
    dialog.showModal();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      if (loadError) throw new Error(loadError);
      const value = Object.fromEntries(new FormData(form));
      const item = record({...value, id: selected?.id || ownId()});
      const next = read();
      next.set(item.id, item);
      update(next);
      dialog.close();
      tell(temporary ? '已暂存。关闭页面前可导出备份。' : '已保存「' + item.title + '」。');
    } catch (error) { feedback.textContent = error.message; }
  });
  dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
  remove.addEventListener('click', () => {
    if (!confirm('删除这部作品的本地观看记录？')) return;
    try {
      const next = read();
      next.delete(selected.id);
      update(next);
      dialog.close();
      tell('已删除观看记录。');
    } catch (error) { feedback.textContent = error.message; }
  });

  window.flWatch = {
    statuses, register, open, backup, importFile, tell,
    get: id => records.get(id),
    all: () => [...records.values()],
    onChange: listener => listeners.add(listener),
  };
})();
