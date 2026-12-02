import {convert, countText, csvString, legacyTotals, logFields, mergeRecords, normalizeRecord,
  parseCSV, presets, simulate, summarizeLog} from './model.mjs';
import {readEpub} from './epub.mjs';
import {validateResearch} from './research.mjs';

let publishedRequest;
function publishedData() {
  publishedRequest ??= fetch(new URL('../data/research.json', import.meta.url)).then((response) => {
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  }).catch((error) => {
    publishedRequest = undefined;
    throw error;
  });
  return publishedRequest;
}

export async function init(view) {
  const $ = (id) => view.querySelector("#"+id);
  const page = view.dataset.page;
  const number = (value, digits = 1) => new Intl.NumberFormat('zh-CN', {maximumFractionDigits:digits}).format(value);
  const planKey = 'bks-reading-research:plan:v1';
  const logKey = 'bks-reading-research:log:v1';
  const researchKey = 'bks-reading-research:snapshot:v1';

  function element(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key,value] of Object.entries(props)) {
      if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.flat().filter((value) => value !== undefined && value !== null));
    return node;
  }

  const link = (label, url) => element('a', /^https?:\/\//i.test(url)
    ? {href:url, target:'_blank', rel:'noopener'}
    : {href:url}, label);
  const cells = (...values) => element('tr', {}, values.map((value) => element('td', {}, value)));
  const metric = (value,label) => element('div', {className:'metric'}, element('strong',{},value), element('span',{},label));
  const note = (value, detail) => element('article',{className:'note'},element('strong',{},value),element('span',{},detail));
  const sorted = (values) => [...new Set(values)].sort((a,b) => a.localeCompare(b,'zh-CN'));
  const options = (control, items, label = '') => {
    control.replaceChildren(...(label ? [new Option(label,'')] : []),...items.map(([value,text])=>new Option(text,value)));
  };
  const entries = (values) => values.map((v) => [v,v]);
  const definitions = (pairs) => element('dl', {className:'definitions'}, pairs.flatMap(([label, value]) => [
    element('dt',{},label), element('dd',{},value),
  ]));

  function bars(target, rows, max = Math.max(1,...rows.map((row) => row.value))) {
    const content = element('div', {className:'bars'});
    for (const row of rows) {
      const fill = element('div',{className:row.accent ? 'fill goal':'fill'});
      fill.style.setProperty('--size', Math.min(100, 100 * row.value/max) + '%');
      content.append(element('div',{className:'bar-row'},
        element('span',{},row.label), element('div',{className:'track','aria-hidden':'true'},fill),
        element('span',{},number(row.value,2)+(row.suffix || ''))));
    }
    target.replaceChildren(content);
  }

  function getStored(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content],{type}));
    element('a',{href:url,download:name}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function overview(data) {
    const c = data.calibration.summary;
    $('overview-stats').append(
      metric(data.shelf.total + ' 条', 'Bks 书架条目'),
      metric(number(c.standardZh / 10000) + ' 万字', '一本书架标准本'),
      metric(new Set(data.observations.map((r)=>r.code)).size + ' 个', '有调查数据的国家或地区（含欧盟汇总）'));
    $('overview-takeaways').append(
      note('先把每年 12 本当作试行目标', '如果大三课业忙，可先试 6–8 本；日程稳定时再提高到 12–15 本。选长传记时，另外看标准本和阅读小时。'),
      note('5 本与 12 本都出现在同一项美国调查', 'Pew 的美国 18–29 岁中位数为 5、均值为 12，且含部分读过。大陆数据公开到成人总体，不能给出你的同龄百分位。'),
      note('完成数和阅读量分开看', '读完一本 44 万字的书仍登记 1 部，同时相当于 2 个书架标准本。课程专业书可单独记录。'));
    const assumptions = {age:20,end:21,month:1,goal:12,already:0,english:0,zhSpeed:300,enSpeed:130,
      course:0,courseHours:18,phase2:22,phase3:26,m2:90,m3:105};
    bars($('overview-scenarios'),[['课业忙',presets.busy],['稳定进度',presets.steady],['投入更多时间',presets.deep]]
      .map(([label, settings])=>({label,value:simulate({...assumptions,...settings},c,c.standardZh).annual,suffix:' 本'})));
  }

  function benchmarks(data) {
    const peers = new Set(['18–29','18–34','18–24','18–30','13–19','16–19','15–24','16–29','7–19','12–24','本科']);
    const sources = new Map(data.sources.map((source)=>[source.id,source]));
    $('peer-stats').append(
      note('大陆 · 4.81 纸书＋3.58 电子书','2025 年 18+ 的两个媒介均值。年龄更宽，同作品可重叠。'),
      note('美国 · 中位数 5 本','Pew 2016 年 18–29 岁。Gallup 2021 年 18–34 岁均值为 13，年龄与统计摘要不同。'),
      note('巴西 · 年化 5.00 本','2024 年 18–24 岁。回忆三个月、再年化，包括只读部分和教材。'),
      note('法国 · 均值 21 本','CNL 2025 年 15–24 岁，含漫画，排除工作阅读与读给儿童听。'));
    options($('country'), entries(sorted(data.observations.map((r)=>r.region))), '所有地区');
    options($('unit'), entries(sorted(data.observations.map((r)=>r.unit))), '所有单位');
    $('peers').checked = true;
    function update() {
      const list = data.observations.filter((r) => (!$('country').value || $('country').value === r.region) &&
        (!$('unit').value || $('unit').value === r.unit) && (!$('peers').checked || peers.has(r.age)));
      $('evidence-summary').textContent = `显示 ${list.length} 条 / 共 ${data.observations.length} 条`;
      $('evidence-rows').replaceChildren(...list.map((r)=>cells(
        `${r.region} · ${r.year}`,r.age,r.metric,`${number(r.value,2)} ${r.unit}`,
        element('div',{},r.denominator,element('br'),element('span',{className:'muted'},r.scope)),
        element('div',{},link('原始出处',sources.get(r.source).url),r.crosscheck ?
          element('div',{},link('对照依据',sources.get(r.crosscheck).url)) : null))));
      $('evidence-chart').replaceChildren();
      if ($('unit').value && list.length > 0 && list.length <= 18) {
        const points = list.map((r)=>({label:`${r.region} · ${r.age} · ${r.metric}`,value:r.value,suffix:r.unit==='％'?'%':''}));
        bars($('evidence-chart'), points, $('unit').value==='％' ? 100 : undefined);
      }
    }
    function updateModel() {
      const unit = $('model-unit').value;
      const factor = unit==='bks' ? 90000/data.calibration.summary.standardEn : 1;
      const rows = legacyTotals(data.legacyModel,$('model-age').value,unit!=='raw')
        .map((r)=>({...r,low:r.low*factor,central:r.central*factor,high:r.high*factor}));
      $('model-rows').replaceChildren(...rows.map((r)=>cells(r.name,number(r.low,2),number(r.central,2),number(r.high,2))));
      bars($('model-chart'),rows.map((r)=>({label:r.name,value:r.central})));
    }
    for (const id of ['country','unit','peers']) $(id).addEventListener('change',update);
    for (const id of ['model-age','model-unit']) $(id).addEventListener('change',updateModel);
    update();
    updateModel();
  }

  function people(data) {
    options($('person-field'),entries(sorted(data.people.map((p)=>p.field))),'所有领域');
    options($('person-kind'),entries(sorted(data.people.map((p)=>p.kind))),'所有类型');
    function update() {
      const list = data.people.filter((p)=>(!$('person-field').value || p.field===$('person-field').value) &&
        (!$('person-kind').value || p.kind===$('person-kind').value));
      $('people-list').replaceChildren(...list.map((p)=>element('article',{},
        element('small',{},p.field+' · '+p.kind),
        element('h2',{},p.name,element('br'),element('span',{className:'muted'},p.en)),
        element('p',{className:'quantity'},p.quantity),element('p',{},p.detail),
        element('p',{className:'muted'},p.year),
        element('ul',{},p.links.map(([label,url])=>element('li',{},link(label,url)))),
        p.bks ? link('Bks 相关作品','../../?q='+encodeURIComponent(p.bks)) : null,
        ['Elon Musk','Warren Buffett','Bill Gates','Charlie Munger','Barack Obama','Patrick Collison'].includes(p.en) ?
          element('p',{},link('查看相关书单','../../recommendations/?person='+encodeURIComponent(p.en))) : null)));
      if (!list.length) $('people-list').append(element('p',{className:'muted'},'此筛选下没有匹配记录。'));
    }
    for (const id of ['person-field','person-kind']) $(id).addEventListener('change',update);
    update();
  }

  function conversion(data) {
    const c = data.calibration.summary;
    $('calibration-metrics').append(
      metric(number(c.standardZh/10000) + ' 万字','一个中文标准本'),
      metric(number(c.standardEn/10000) + ' 万词','一个英文等效标准本'),
      metric(c.conversionRatio + ' 字／词',c.n + ' 组配对正文的中位数'));
    const form = $('convert-form');
    function update() {
      if (!form.checkValidity()) return;
      const {amount,unit,zhSpeed,enSpeed} = Object.fromEntries(new FormData(form));
      const converted = convert(+amount,unit,c.conversionRatio);
      const low = unit==='zh' ? +amount/c.ratio.p75 : +amount*c.ratio.p25;
      const high = unit==='zh' ? +amount/c.ratio.p25 : +amount*c.ratio.p75;
      $('converted').replaceChildren(definitions([
        ['中文篇幅',number(converted.zh,0)+' 字'],['英文篇幅',number(converted.en,0)+' 词'],
        ['样本中间 50% 换算',number(low,0)+'–'+number(high,0)+(unit==='zh'?' 英文词':' 汉字')],
        ['标准本',number(converted.zh/c.standardZh,2)+' 本'],
        ['中文／英文时间',number(converted.zh/+zhSpeed/60,2)+'／'+number(converted.en/+enSpeed/60,2)+' 小时'],
      ]));
    }
    function measure() {
      const t = countText($('pace-text').value);
      const minutes = $('pace-min').valueAsNumber;
      $('sample-pace').textContent = minutes > 0 ? `约 ${number(t.han/minutes)} 汉字／分；${number(t.words/minutes)} 英文词／分。` : '请输入有效分钟。';
    }
    $('calibration-rows').replaceChildren(...data.calibration.samples.map((row)=>cells(
      link(row.title,'../../?q='+encodeURIComponent(row.id)),number(row.zhChars,0),number(row.enWords,0),
      number(row.ratio,3),row.scope+' · '+row.basis)));
    form.addEventListener('input',update);
    $('pace-text').addEventListener('input',measure);
    $('pace-min').addEventListener('input',measure);
    epubCounter(form,update);
    update();
  }

  function epubCounter(form,updateConversion) {
    let request = 0;
    $('epub-file').addEventListener('change', async (event)=>{
      const current = ++request;
      const file = event.target.files[0];
      $('epub-result').replaceChildren();
      $('epub-status').textContent = file ? '在本机读取 EPUB…' : '';
      if (!file) return;
      try {
        const {chapters,failures} = await readEpub(file);
        if (request !== current) return;
        const withText = chapters.filter((c)=>c.han || c.words).length;
        if (!withText) throw new Error('未识别到可统计正文。可能是扫描图像、DRM 或不兼容格式。');
        const selected = new Set(chapters.filter((c)=>c.initial));
        const sums = element('div');
        const parts = element('details',{},element('summary',{},`展开并选择正文（${chapters.length} 个文档）`));
        const refresh = () => {
          const totals = [...selected].reduce((a,row)=>({han:a.han+row.han,words:a.words+row.words}),{han:0,words:0});
          const toConvert = (unit,value) => {
            const button = element('button',{type:'button',disabled:!value},unit==='zh'?'用汉字换算':'用英文词换算');
            button.addEventListener('click',()=>{
              form.elements.unit.value = unit;
              form.elements.amount.value = value;
              updateConversion();
              form.scrollIntoView({block:'start'});
            });
            return button;
          };
          sums.replaceChildren(
            element('p',{},`已选 ${selected.size} 个文档 · ${number(totals.han,0)} 个汉字 · ${number(totals.words,0)} 个英文词。`),
            element('div',{className:'actions'},toConvert('zh',totals.han),toConvert('en',totals.words)));
        };
        for (const part of chapters) {
          const input = element('input',{type:'checkbox',checked:part.initial});
          input.addEventListener('change',()=>{
            if (input.checked) selected.add(part);
            else selected.delete(part);
            refresh();
          });
          parts.append(element('label',{className:'checkbox'},input,`${part.title} · ${number(part.han,0)} 字／${number(part.words,0)} 词`));
        }
        $('epub-status').textContent = failures.length ? `有 ${failures.length} 个文档解析失败，以下为部分结果。` : '已读取 EPUB。可展开核对默认选择。';
        const exportCounts = element('button',{type:'button'},'导出分章字数 CSV');
        exportCounts.addEventListener('click',()=>download('bks-epub-counts.csv',
          csvString(['path','title','han','words','included'],
            chapters.map((part)=>[part.name,part.title,part.han,part.words,selected.has(part)])),'text/csv;charset=utf-8'));
        $('epub-result').append(sums,parts,exportCounts);
        if (failures.length) $('epub-result').append(element('details',{},element('summary',{},'解析失败文件'),element('ul',{},failures.map((name)=>element('li',{},name)))));
        refresh();
      } catch (error) {
        if (request === current) $('epub-status').textContent = error.message;
      }
    });
  }

  function planner(data) {
    const form = $('plan-form');
    const calibration = data.calibration.summary;
    const sampleMap = new Map(data.calibration.samples.map((s)=>[s.id,s]));
    options(form.elements.month,Array.from({length:12},(_,i)=>[String(i+1),(i+1)+' 月']));
    options(form.elements.book,[['default','书架标准本'],['p25','偏短 · 样本第 25 百分位'],['p75','偏长 · 样本第 75 百分位'],
      ...data.calibration.samples.map((s)=>[s.id,s.title]),['custom','自定义平均书长']]);
    function fill(values) {
      for (const [key,value] of Object.entries(values || {})) {
        const input = form.elements.namedItem(key);
        if (input) input.value = value;
      }
    }
    function read() {
      const raw = Object.fromEntries(new FormData(form));
      const data = Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,key==='book'?value:Number(value)]));
      const bookLength = data.book==='custom' ? data.customBook : sampleMap.get(data.book)?.zhChars || calibration.zh[data.book] || calibration.standardZh;
      return {data, bookLength};
    }
    fill(getStored(planKey,{}));
    let result;
    function update() {
      result = undefined;
      form.elements.customBook.disabled = form.elements.book.value!=='custom';
      for (const id of ['plan-summary','plan-compare','plan-rows','plan-chart']) $(id).replaceChildren();
      try {
        if (!form.checkValidity()) throw new Error('请填写有效的计划参数。');
        const {data:parameters, bookLength} = read();
        result = simulate(parameters,calibration,bookLength);
        $('plan-status').textContent = '';
        const day = parameters.days ? parameters.weekly / parameters.days : 0;
        const required = result.minutesPerRegularDay === null ? '以这些天数或执行率无法达到' : number(result.minutesPerRegularDay)+' 分钟';
        $('plan-summary').append(definitions([
          ['整年标准本（起始阶段）',number(result.annual,2)+' 本'],
          ['整年作品（按所选书长）',number(result.annualWorks,2)+' 部'],
          ['当前常规阅读日',number(day)+' 分钟'],
          ['终点累计标准本',number(result.cumulative,2)+' 本'],
          ['距离目标还差',number(result.gap,2)+' 标准本'],
          ['达标需每常规阅读日',required],
          ['课内总投入',number(result.courseTotal,1)+' 小时'],
        ]));
        const pace = [
          {label:'我的全年预计作品',value:result.annualWorks},
          {label:'我的全年预计标准本',value:result.annual,accent:true},
          ...data.people.filter((p)=>p.annual).map((p)=>({label:p.name+' · '+p.kind,value:p.annual})),
        ];
        bars($('plan-compare'),pace);
        $('plan-compare').append(element('p',{className:'muted'},'人物数值的书长、是否精读及语言构成未知。对照呈现阅读节奏。'));
        const rows = result.rows;
        bars($('plan-chart'),rows.length<=18 ? rows.map((r)=>({label:r.age+' 岁',value:r.equivalents})) :
          rows.filter((r,i)=>i%Math.ceil(rows.length/15)===0 || r===rows.at(-1)).map((r)=>({label:r.age+' 岁',value:r.equivalents})));
        $('plan-rows').append(...rows.map((r)=>cells(r.age,number(r.fraction,2),number(r.hours),number(r.equivalents,2),
          number(r.books,2),number(r.cumulative,2),number(r.courseHours)+' 小时／'+number(r.courseBooks,2)+' 册')));
      } catch (error) {
        $('plan-status').textContent = error.message;
      }
    }
    form.addEventListener('input',update);
    form.addEventListener('submit',(event)=>event.preventDefault());
    for (const button of form.querySelectorAll('[data-preset]')) button.addEventListener('click',()=>{fill(presets[button.dataset.preset]);update();});
    $('save-plan').addEventListener('click',()=>{
      if (!result) return;
      try {
        localStorage.setItem(planKey,JSON.stringify(Object.fromEntries(new FormData(form))));
        $('plan-status').textContent = '计划已保存。';
      } catch { $('plan-status').textContent = '浏览器未能保存计划。'; }
    });
    $('export-plan').addEventListener('click',()=>{
      if (!result) return;
      const fields = ['age','fraction','hours','equivalents','books','cumulative','courseHours','courseBooks'];
      download('bks-reading-plan.csv',csvString(fields,result.rows.map((r)=>fields.map((key)=>Number(r[key].toFixed(4))))),'text/csv;charset=utf-8');
    });
    update();
  }

  async function importId(row) {
    const fingerprint = JSON.stringify(logFields.slice(1).map((key)=>row[key]));
    const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fingerprint));
    return 'csv-' + Array.from(new Uint8Array(hash), (x)=>x.toString(16).padStart(2,'0')).join('');
  }

  function shelf(data) {
    const bookMap = new Map(data.shelf.works.map((book)=>[book.id,book]));
    const titleFor = (id)=>bookMap.get(id)?.title || '';
    const current = new Date();
    const today = `${current.getFullYear()}-${String(current.getMonth()+1).padStart(2,'0')}-${String(current.getDate()).padStart(2,'0')}`;
    const currentYear = today.slice(0,4);
    const form = $('log-form');
    const save = form.querySelector('button');
    const newId = () => crypto.randomUUID();
    const typeNames = {extra:'课外',course:'课内专业'};
    const statusNames = {done:'读完',progress:'在读',reread:'重读'};
    let logs = getStored(logKey,[]);
    if (!Array.isArray(logs)) logs = [];
    let editing = '';

    $('shelf-stats').append(metric(data.shelf.total,'同步快照馆藏条目'),
      metric(data.shelf.statuses['已读'] || 0,'Bks 已读标记（年度见日志）'),metric(data.shelf.statuses['在读']||0,'Bks 在读标记'));
    options(form.elements.work,data.shelf.works.toSorted((a,b)=>a.title.localeCompare(b.title,'zh-CN')).map((r)=>[r.id,r.title]),'自定义作品');
    form.elements.date.value = today;
    bars($('shelf-categories'),Object.entries(data.shelf.categories).toSorted((a,b)=>b[1]-a[1]).map(([label,value])=>({label,value})));

    function render(year = $('log-year').value || currentYear) {
      const list = [...new Set([currentYear,...logs.map((r)=>r.date.slice(0,4))])].sort().reverse();
      options($('log-year'),entries(list),'所有年份');
      $('log-year').value = !year || list.includes(year) ? year : currentYear;
      const displayed = logs.filter((r)=>!$('log-year').value || r.date.slice(0,4)===$('log-year').value).toSorted((a,b)=>b.date.localeCompare(a.date));
      const totals = summarizeLog(displayed,data.calibration.summary);
      const summaries = Object.entries(totals).map(([key,total])=>note(
        typeNames[key]+' · '+total.done.size+' 部完成',
        `${number(total.equivalents,2)} 标准本 · ${number(total.minutes/60,2)} 小时 · ${total.missing} 条缺字数`));
      $('log-summary').replaceChildren(element('div',{className:'note-grid'},summaries));
      $('log-rows').replaceChildren(...displayed.map((row)=>{
        const edit = element('button',{type:'button'},'编辑');
        const remove = element('button',{type:'button'},'删除');
        edit.addEventListener('click',()=>{
          editing = row.id;
          for (const key of logFields.slice(1)) form.elements[key].value = row[key] ?? '';
          save.textContent = '保存修改';
          form.elements.title.focus();
        });
        remove.addEventListener('click',()=>{
          if (!window.confirm('删除这条本地阅读记录？')) return;
          persist(logs.filter((record)=>record.id!==row.id));
          if (editing === row.id) reset();
        });
        return cells(row.date,row.title,typeNames[row.type],statusNames[row.status],
          row.count === null ? '—' : number(row.count,0)+(row.unit==='zh'?' 字':' 词'),
          row.minutes === null ? '—' : number(row.minutes,1),element('div',{className:'actions'},edit,remove));
      }));
    }
    function reset() {
      editing = '';
      form.reset();
      form.elements.date.value = today;
      save.textContent = '保存记录';
    }
    function persist(next, year) {
      try {
        localStorage.setItem(logKey,JSON.stringify(next));
        logs = next;
        render(year);
        return true;
      } catch {
        $('log-status').textContent = '浏览器未能保存记录。';
        return false;
      }
    }
    $('log-year').addEventListener('change',()=>render($('log-year').value));
    form.elements.work.addEventListener('change',()=>{form.elements.title.value=titleFor(form.elements.work.value);});
    form.addEventListener('submit',(event)=>{
      event.preventDefault();
      try {
        const raw = Object.fromEntries(new FormData(form));
        const row = normalizeRecord({...raw,id:editing,title:raw.title || titleFor(raw.work)},newId);
        const next = editing ? logs.map((old)=>old.id===editing?row:old) : [...logs,row];
        if (persist(next,row.date.slice(0,4))) {
          $('log-status').textContent = '记录已保存。';
          reset();
        }
      } catch (error) { $('log-status').textContent = error.message; }
    });
    const exportRows = (rows) => csvString(logFields,rows.map((r)=>logFields.map((key)=>r[key])));
    $('log-csv').addEventListener('click',()=>download('bks-reading-log.csv',exportRows(logs),'text/csv;charset=utf-8'));
    $('log-json').addEventListener('click',()=>download('bks-reading-log.json',JSON.stringify({schema:1,records:logs},null,2),'application/json'));
    $('log-template').addEventListener('click',()=>download('bks-reading-log-template.csv',exportRows([]),'text/csv;charset=utf-8'));
    $('log-import').addEventListener('change',async (event)=>{
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > 10 * 1024 ** 2) throw new Error('阅读备份需要小于 10 MB。');
        const raw = (await file.text()).replace(/^\uFEFF/,'');
        const parsed = /\.csv$/i.test(file.name) ? {schema:1,records:parseCSV(raw)} : JSON.parse(raw);
        if (parsed.schema!==1 || !Array.isArray(parsed.records) || parsed.records.length>5000) throw new Error('备份格式错误或记录超过 5000 条。');
        const incoming = await Promise.all(parsed.records.map(async (entry,index)=>{
          try {
            const row = normalizeRecord(entry,()=> 'pending');
            if (!entry.id) row.id = await importId(row);
            return row;
          } catch (error) { throw new Error(`第 ${index+1} 条记录有误。 ${error.message}`); }
        }));
        const next = mergeRecords(logs,incoming);
        const added = next.length-logs.length;
        if (persist(next,'')) $('log-status').textContent = `已导入 ${added} 条新记录，重复 ID 自动保留一条。`;
      } catch (error) { $('log-status').textContent = error.message; }
      event.target.value = '';
    });
    render();
  }

  function dataCenter(data, published) {
    let current = data;
    function render() {
      const q = $('source-search').value.toLowerCase().trim();
      $('snapshot-state').textContent = `${current===published?'已发布数据':'浏览器导入数据'} · ${current.updated} · ${current.observations.length} 条调查记录`;
      $('snapshot-reset').disabled = current===published;
      $('source-list').replaceChildren(...current.sources.filter((r)=>Object.values(r).join(' ').toLowerCase().includes(q))
        .map((r)=>element('div',{className:'reference'},element('p',{},link(r.title,r.url)),
          element('p',{className:'muted'},r.type+' · '+r.notes))));
    }
    $('snapshot-import').addEventListener('change',async(event)=>{
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > 2 * 1024 ** 2) throw new Error('研究 JSON 需小于 2 MB。');
        const snapshot = validateResearch(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
        localStorage.setItem(researchKey,JSON.stringify(snapshot));
        document.dispatchEvent(new Event('bks:research-change'));
        current = snapshot;
        $('snapshot-message').textContent = '已导入。切换页面即可使用此研究数据。';
        render();
      } catch (error) { $('snapshot-message').textContent = error.message; }
      event.target.value = '';
    });
    $('snapshot-reset').addEventListener('click',()=>{
      try {
        localStorage.removeItem(researchKey);
        document.dispatchEvent(new Event('bks:research-change'));
        current = published;
        $('snapshot-message').textContent = '已恢复发布版研究数据。';
        render();
      } catch { $('snapshot-message').textContent = '浏览器未能清除导入的数据。'; }
    });
    $('snapshot-export').addEventListener('click',()=>download('bks-research-snapshot.json',
      JSON.stringify(current,null,2)+'\n','application/json'));
    $('source-search').addEventListener('input',render);
    render();
  }

  const views = {overview,benchmarks,people,conversion,planner,shelf,'data-center':dataCenter};
  try {
    const published = await publishedData();
    const imported = getStored(researchKey,null);
    let data = published;
    if (imported) {
      try { data = validateResearch(imported); }
      catch (error) { console.warn('Stored research data could not be loaded',error); }
    }
    views[page](data,published);
  } catch (error) {
    $('load-error').textContent = '此页面数据加载失败。请从网站或本地 HTTP 服务器打开。';
    console.error(error);
  }
}
