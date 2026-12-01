export const logFields = ['id', 'work', 'title', 'date', 'type', 'status', 'unit', 'count', 'minutes'];
export const presets = {
  busy: {days: 5, weekly: 125, breakWeeks: 8, breakMinutes: 200, adherence: 80},
  steady: {days: 6, weekly: 210, breakWeeks: 8, breakMinutes: 280, adherence: 85},
  deep: {days: 6, weekly: 300, breakWeeks: 8, breakMinutes: 420, adherence: 90},
};

export function convert(amount, unit, ratio) {
  return unit === 'zh' ? {zh: amount, en: amount / ratio} : {zh: amount * ratio, en: amount};
}

export function countText(text) {
  return {
    han: (text.match(/\p{Unified_Ideograph}|[\uF900-\uFAFF]/gu) || []).length,
    words: (text.match(/[A-Za-z]+(?:[’'-][A-Za-z]+)*/g) || []).length,
  };
}

export function legacyTotals(rows, age, useLength) {
  const totals = new Map();
  for (const row of rows) {
    if (age && age !== row.age_group) continue;
    const current = totals.get(row.code) || {name: row.country, low: 0, central: 0, high: 0};
    for (const level of ['low', 'central', 'high']) {
      current[level] += row.years_to_20 * row[level + '_books_per_year'] *
                        (useLength ? row[level + '_length_factor'] : 1);
    }
    totals.set(row.code, current);
  }
  return [...totals.values()];
}

export function simulate(p, calibration, bookLength) {
  if (p.end <= p.age) throw new Error('终点年龄须大于起始年龄。');
  if (p.phase3 <= p.phase2) throw new Error('阶段三的起始年龄须晚于阶段二。');
  if (!p.days && p.weekly) throw new Error('每周有课外阅读时间时，阅读天数至少为 1。');
  const regularWeeks = 52 - p.breakWeeks;
  const rate = p.adherence / 100;
  const englishShare = p.english / 100;
  const equivalentsPerMinute = (1 - englishShare) * p.zhSpeed / calibration.standardZh +
                               englishShare * p.enSpeed / calibration.standardEn;
  let cumulative = p.already;
  let regularExposure = 0;
  let breakExposure = 0;
  let courseTotal = 0;
  const rows = [];
  for (let age = p.age; age < p.end; age++) {
    const fraction = age === p.age ? (13 - p.month) / 12 : 1;
    const scale = age >= p.phase3 ? p.m3 / 100 : age >= p.phase2 ? p.m2 / 100 : 1;
    const effective = (p.weekly * regularWeeks + p.breakMinutes * p.breakWeeks) * fraction * scale * rate;
    const equivalents = effective * equivalentsPerMinute;
    const courseHours = p.course * regularWeeks * fraction / 60;
    cumulative += equivalents;
    courseTotal += courseHours;
    regularExposure += regularWeeks * fraction * scale * rate;
    breakExposure += p.breakWeeks * fraction * scale * rate;
    rows.push({age, fraction, hours: effective / 60, equivalents,
      books: equivalents * calibration.standardZh / bookLength,
      cumulative, courseHours, courseBooks: courseHours / p.courseHours});
  }
  const minutesNeeded = equivalentsPerMinute ? Math.max(0, p.goal - p.already) / equivalentsPerMinute : Infinity;
  const balance = Math.max(0, minutesNeeded - breakExposure * p.breakMinutes);
  return {rows, cumulative, courseTotal, gap: Math.max(0, p.goal - cumulative),
    minutesPerRegularDay: balance === 0 ? 0 : regularExposure && p.days ? balance / (regularExposure * p.days) : null,
    annual: rows[0].equivalents / rows[0].fraction,
    annualWorks: rows[0].books / rows[0].fraction};
}

export function csvString(fields, rows) {
  const encode = (x) => {
    const value = String(x ?? '');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + [fields, ...rows].map((row) => row.map(encode).join(',')).join('\r\n') + '\r\n';
}

export function parseCSV(input) {
  const chars = input.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false, justClosed = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (chars[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; justClosed = true; }
    } else if (c === ',' || c === '\r' || c === '\n') {
      row.push(field);
      field = '';
      justClosed = false;
      if (c !== ',') {
        if (c === '\r' && chars[i + 1] === '\n') i++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (c === '"' && !field && !justClosed) {
      quoted = true;
    } else if (justClosed || c === '"') {
      throw new Error('CSV 引号格式错误。');
    } else {
      field += c;
    }
  }
  if (quoted) throw new Error('CSV 引号未闭合。');
  if (field || row.length) rows.push([...row, field]);
  const [headers, ...entries] = rows;
  if (!headers || new Set(headers).size !== headers.length ||
      ['title', 'date', 'type', 'status', 'unit'].some((column) => !headers.includes(column))) {
    throw new Error('请使用阅读记录的 CSV 模板。');
  }
  return entries.map((values) => {
    if (values.length !== headers.length) throw new Error('CSV 有数据行列数不符。');
    return Object.fromEntries(headers.map((name, i) => [name, values[i]]));
  });
}

export function normalizeRecord(data, makeId) {
  const record = Object.fromEntries(logFields.map((key) => [key, String(data[key] ?? '').trim()]));
  const date = new Date(record.date + 'T00:00:00Z');
  if (!record.title || record.title.length > 180 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(record.date) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== record.date ||
      !['extra','course'].includes(record.type) || !['done','progress','reread'].includes(record.status) ||
      !['zh','en'].includes(record.unit) || (record.id && !/^[\w-]{1,120}$/.test(record.id)) ||
      (record.work && !/^bks-\d+$/.test(record.work))) throw new Error('作品、日期、类型、进度或语言无效。');
  for (const [field, max] of [['count', 1e8], ['minutes', 1e7]]) {
    if (record[field] === '') record[field] = null;
    else {
      const value = Number(record[field]);
      if (!Number.isFinite(value) || value < 0 || value > max) throw new Error('字数或分钟数超出范围。');
      record[field] = value;
    }
  }
  record.id ||= makeId();
  return record;
}

export function mergeRecords(current, incoming) {
  const byId = new Map(current.map((r) => [r.id, r]));
  const signature = (r) => JSON.stringify(logFields.slice(1).map((field) => r[field]));
  for (const row of incoming) {
    if (!byId.has(row.id)) byId.set(row.id, row);
    else if (signature(byId.get(row.id)) !== signature(row)) throw new Error('备份中有 ID 相同但内容不同的记录。');
  }
  return [...byId.values()];
}

export function summarizeLog(records, calibration) {
  const totals = {extra: {done: new Set(), equivalents: 0, minutes: 0, missing: 0},
                  course: {done: new Set(), equivalents: 0, minutes: 0, missing: 0}};
  for (const row of records) {
    const group = totals[row.type];
    if (row.status === 'done') group.done.add(row.work || row.title.normalize('NFKC').toLowerCase());
    group.equivalents += (row.count || 0) / (row.unit === 'zh' ? calibration.standardZh : calibration.standardEn);
    group.minutes += row.minutes || 0;
    if (row.count === null) group.missing++;
  }
  return totals;
}
