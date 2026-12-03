export async function init(view, url) {
  'use strict';
  const $ = (id) => view.querySelector("#"+id);
  const pageSize = 24;
  const storageKey = 'bks-recommendation-saved-v1';
  const labels = {firsthand:'原始出处'};
  const directRelations = new Set(['recommended','read','archive-read','planned','mentioned','series-praise']);
  const personNames = {'Elon Musk':'马斯克','Warren Buffett':'巴菲特','Bill Gates':'比尔·盖茨',
    'Charlie Munger':'芒格','Patrick Collison':'科里森','Sam Altman':'奥尔特曼',
    'Naval Ravikant':'纳瓦尔','Barack Obama':'奥巴马','Ray Dalio':'瑞·达利欧',
    'Charles Darwin':'查尔斯·达尔文','Steve Jobs':'史蒂夫·乔布斯','Jensen Huang':'黄仁勋'};
  let dataset;
  let indexed = [];
  let current = [];
  let page = 0;
  let seed = false;
  let savedOnly = false;
  const saved = loadSaved();
  const nf = new Intl.NumberFormat('zh-CN');

  function loadSaved() {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(value)) return new Set(value.filter((id)=>typeof id === 'string'));
    } catch {}
    return new Set();
  }

  function el(tag, properties = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key,value] of Object.entries(properties)) {
      if (key in node) node[key] = value;
      else node.setAttribute(key,value);
    }
    node.append(...children.flat().filter((x)=>x!==undefined && x!==null));
    return node;
  }

  function external(label, value) {
    try {
      const url = new URL(value);
      if (['http:','https:'].includes(url.protocol) && !url.username) {
        return el('a',{href:url.href,target:'_blank',rel:'noopener noreferrer'},label);
      }
    } catch {}
    return null;
  }

  const canonical = (s) => String(s || '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

  function searchTerms(query) {
    const digits = query.normalize('NFKC').replace(/[\s\-‐‑–—]/g,'');
    if (/^\d{9,13}x?$/.test(digits.toLowerCase())) return [digits.toLowerCase()];
    return canonical(query).split(/\s+/).filter(Boolean);
  }

  function indexRecord(row) {
    const editions = Object.values(row.editions || {});
    const fields=[row.titleEn,row.titleZh,row.authorEn,row.authorZh,row.person,row.personZh,personNames[row.person],
      row.bks,row.id,...(row.aliases || []),...editions.flatMap((e)=>[e.isbn,e.input])].map(canonical);
    const relations = new Set(row.evidence.map((s)=>s.relation).filter(Boolean));
    const direct = row.evidence.some((s)=>s.source==='firsthand' || directRelations.has(s.relation));
    return {row,text:fields.join(' '),compact:fields.map((x)=>x.replaceAll(' ','')).join(' '),
      sources:new Set(row.evidence.map((s)=>s.source)), relations, direct,
      linked:direct || row.evidence.some((s)=>s.original && s.source!=='github'),
      verified:editions.some((e)=>['出处已核','目录相符'].includes(e.status)),
      conflict:editions.some((e)=>e.status==='书目冲突' || e.inputConflict),
      hasZh:Boolean(row.editions.zh?.isbn || /[简繁]中/.test(row.translation))};
  }

  function filtered(record, terms) {
    const r = record.row;
    if (seed && !r.seed || savedOnly && !saved.has(r.id) || $('person').value && r.person!==$('person').value ||
        $('source').value && !record.sources.has($('source').value) ||
        terms.some((word)=>!record.text.includes(word) && !record.compact.includes(word))) return false;
    const proof = $('proof').value;
    if (proof==='firsthand' && !record.direct ||
        proof==='linked' && !record.linked ||
        proof==='series' && r.kind!=='series' ||
        proof==='lead' && (record.linked || record.relations.size || r.kind==='series') ||
        proof.startsWith('relation:') && !record.relations.has(proof.slice(9))) return false;
    const version = $('version').value;
    return !version || (version==='zh' && record.hasZh) || (version==='verified' && record.verified) ||
      (version==='conflict' && record.conflict) || (version==='bks' && r.bks);
  }

  function editionLine(edition,label) {
    if (!edition) return null;
    const contents = [];
    if (edition.isbn) contents.push(el('span',{},edition.isbn+' · '+edition.status));
    else contents.push(el('span',{},edition.status));
    if (edition.input && edition.input!==edition.isbn) contents.push(el('span',{},'原表 '+edition.input));
    if (edition.note) contents.push(el('span',{},edition.note));
    if (edition.url) contents.push(external('版本出处',edition.url));
    if (edition.inputUrl) contents.push(external('原书号核对',edition.inputUrl));
    return el('div',{className:'edition'},el('strong',{},label),
      el('div',{},contents.flatMap((node,i)=>i?[el('br'),node]:[node])));
  }

  function citation(item) {
    const label = labels[item.source] || item.source;
    return el('li',{},external(label,item.url), ' · '+item.label+(item.date?' · '+item.date:''),
      item.locator ? el('div',{className:'caption'},item.locator + (item.publication?' · 出版年 '+item.publication:'')) : null,
      item.listedAuthor ? el('div',{className:'caption'},'原出处作者标法 '+item.listedAuthor) : null,
      item.note ? el('div',{className:'caption'},item.note) : null,
      item.original ? el('div',{},external(item.source==='github'?'原始入口':'出处链接',item.original)) : null);
  }

  function buttonFor(row) {
    const button = el('button',{type:'button'});
    const update = () => {
      button.setAttribute('aria-pressed',String(saved.has(row.id)));
      button.textContent=saved.has(row.id)?'已收藏':'收藏';
    };
    update();
    button.addEventListener('click',()=>{
      if (saved.has(row.id)) saved.delete(row.id);
      else saved.add(row.id);
      try {
        localStorage.setItem(storageKey,JSON.stringify([...saved]));
        $('save-message').textContent=(saved.has(row.id)?'已收藏 ':'已取消收藏 ')+(row.titleZh || row.titleEn);
      } catch {
        $('save-message').textContent='此浏览器仅能在当前打开时记录收藏，可导出当前结果。';
      }
      update();
      if (savedOnly) render();
    });
    return button;
  }

  function card(row) {
    const fragments = [
      el('div',{className:'tags'},el('span',{className:'tag'},personNames[row.person] || row.person),
        row.seed ? el('span',{className:'tag'},'66 条 · '+row.seed) : row.kind==='series' ? el('span',{className:'tag'},'系列') : null),
      el('h2',{},row.titleZh || row.titleEn),
      row.titleZh ? el('p',{className:'original',lang:'en'},row.titleEn) : null,
      el('p',{className:'byline'},[row.authorZh,row.authorEn].filter(Boolean).join(' · ')),
      row.translation ? el('p',{className:'caption'},row.translation) : null,
    ];
    const proof = el('details',{},el('summary',{},'出处与版本'),editionLine(row.editions.en,'英文 ISBN'),
      editionLine(row.editions.zh,'中文 ISBN'),el('ul',{className:'proofs'},row.evidence.map(citation)));
    const actions = [buttonFor(row)];
    if (window.BKS_OFFLINE && row.seed) actions.push(el('a',{className:'button',href:'./03-个人笔记/'+row.id+'.md'},'个人笔记'));
    if (row.bks) actions.push(el('a',{className:'button',
      href:(window.BKS_OFFLINE?'https://162383.xyz/shelf/bks/':'../')+'?q='+encodeURIComponent(row.bks)},'查看 Bks 馆藏'));
    fragments.push(el('div',{className:'card-footer'},el('div',{className:'actions'},actions),proof));
    return el('article',{className:'card'},fragments);
  }

  function render({restart = false} = {}) {
    if (restart) page=0;
    const terms=searchTerms($('query').value);
    const matches=indexed.filter((entry)=>filtered(entry,terms));
    if ($('person').value && !seed) {
      matches.sort((a,b)=>Number(b.relations.size > 0) - Number(a.relations.size > 0));
    }
    current=matches.map((entry)=>entry.row);
    const count=Math.ceil(current.length/pageSize);
    page=Math.max(0,Math.min(page,count-1));
    const start=page*pageSize;
    $('cards').replaceChildren(...current.slice(start,start+pageSize).map(card));
    if (!count) $('cards').append(el('p',{className:'caption'},'没有匹配条目。可以减少关键词或清除筛选。'));
    $('result-count').textContent='找到 '+nf.format(current.length)+' 条'+(seed?' · 原始 66 条范围':'');
    $('page-count').textContent=count?('第 '+(page+1)+' / '+count+' 页'):'';
    $('prev').disabled=page===0;
    $('next').disabled=page+1>=count;
    $('musk66').setAttribute('aria-pressed',String(seed));
  }

  function select(ctrl, entries, placeholder) {
    ctrl.replaceChildren(new Option(placeholder,''),...entries.map(([value,title])=>new Option(title,value)));
  }

  function exportCurrent(type) {
    const editionFields = { '':'isbn', Status:'status', Original:'input', Url:'url', OriginalUrl:'inputUrl', Note:'note' };
    const languages = ['En','Zh'];
    const fields = ['id','person','titleZh','titleEn','authorZh','authorEn','kind','translation',
      ...languages.flatMap((lang)=>Object.keys(editionFields).map((suffix)=>'isbn'+lang+suffix)),
      'bks','sources','sourceUrls','evidenceTypes','evidenceLocations'];
    const csvValue = (value) => {
      const text=String(value ?? '');
      return '"' + (/^[=+\-@\t\r]/.test(text)?"'"+text:text).replaceAll('"','""') + '"';
    };
    const rows = current.map((r)=>{
      const values = {...r};
      for (const lang of languages) {
        const edition = r.editions[lang.toLowerCase()];
        for (const [suffix, field] of Object.entries(editionFields)) values['isbn'+lang+suffix] = edition?.[field];
      }
      values.sources=[...new Set(r.evidence.map((e)=>e.source))].join(' | ');
      values.sourceUrls=[...new Set(r.evidence.flatMap((e)=>[e.url,e.original]).filter(Boolean))].join(' | ');
      values.evidenceTypes=[...new Set(r.evidence.filter((e)=>e.relation).map((e)=>e.label))].join(' | ');
      values.evidenceLocations=[...new Set(r.evidence.map((e)=>e.locator).filter(Boolean))].join(' | ');
      return values;
    });
    const content = type==='csv' ?
      '\uFEFF'+[fields,...rows.map((r)=>fields.map((f)=>r[f]))].map((r)=>r.map(csvValue).join(',')).join('\r\n')+'\r\n' :
      JSON.stringify({schema:1,updated:dataset.updated,records:current,sources:dataset.sources},null,2)+'\n';
    download(content,'bks-recommendations.'+type,type==='csv'?'text/csv;charset=utf-8':'application/json');
  }

  function download(content,filename,type = 'application/json') {
    const objectURL=URL.createObjectURL(new Blob([content],{type}));
    const output=el('a',{href:objectURL,download:filename});
    document.body.append(output);
    output.click();
    output.remove();
    setTimeout(()=>URL.revokeObjectURL(objectURL),3000);
  }

  async function restoreSaved(event) {
    const file=event.target.files[0];
    if (!file) return;
    const status=$('backup-status');
    try {
      if (file.size>1024*1024) throw new Error('Invalid size');
      const backup=JSON.parse(await file.text());
      if (backup.format!=='bks-favorites-v1' || !Array.isArray(backup.ids) ||
          !backup.ids.every((id)=>typeof id==='string' && /^[a-z0-9-]{1,60}$/.test(id))) throw new Error('Invalid format');
      for (const id of backup.ids) saved.add(id);
      try {
        localStorage.setItem(storageKey,JSON.stringify([...saved]));
        status.textContent='已合并收藏。';
      } catch {
        status.textContent='已导入本次会话，可随时导出备份。';
      }
      render({restart:true});
    } catch {
      status.textContent='无法读取收藏备份。请选择本书单导出的收藏 JSON。';
    } finally {
      event.target.value='';
    }
  }

  async function start() {
    dataset=window.BKS_RECOMMENDATIONS;
    if (!dataset) {
      const response=await fetch(new URL('./data/catalog.json', url));
      if (!response.ok) throw new Error('HTTP '+response.status);
      dataset=await response.json();
    }
    const names=[...new Set(dataset.records.map((r)=>r.person))].sort((a,b)=>a.localeCompare(b,'en'));
    const usedSources=new Set(dataset.records.flatMap((r)=>r.evidence.map((s)=>s.source)));
    for (const source of dataset.sources) labels[source.id] ??= source.name;
    indexed=dataset.records.map(indexRecord);
    $('catalog-stat').append(el('strong',{},nf.format(dataset.records.length)),
      el('span',{},'人物—作品关联 · '+nf.format(names.length)+' 个人物或来源主体'));
    select($('person'),names.map((p)=>[p,personNames[p]?personNames[p]+' · '+p:p]),'所有人物');
    select($('source'),Object.entries(labels).filter(([id])=>usedSources.has(id)),'所有来源');
    const query=url.searchParams;
    const requested=query.get('person');
    if (requested && names.includes(requested)) $('person').value=requested;
    const proof = query.get('proof');
    if ([...$('proof').options].some((option)=>option.value===proof)) $('proof').value=proof;
    if (query.has('q')) $('query').value=query.get('q');
    seed=query.get('view')==='musk66';
    $('query').addEventListener('input',()=>render({restart:true}));
    $('clear').addEventListener('click',()=>{$('query').value='';$('query').focus();render({restart:true});});
    for(const id of ['person','source','proof','version']) $(id).addEventListener('change',()=>{
      if(id==='person') seed=false;
      render({restart:true});
    });
    $('musk66').addEventListener('click',()=>{
      seed=!seed;
      if(seed) {
        $('person').value='Elon Musk';
        $('query').value='';
        for(const id of ['source','proof','version']) $(id).value='';
        savedOnly=false;
        $('saved-filter').setAttribute('aria-pressed','false');
      }
      render({restart:true});
    });
    $('saved-filter').addEventListener('click',()=>{
      savedOnly=!savedOnly;
      $('saved-filter').setAttribute('aria-pressed',String(savedOnly));
      render({restart:true});
    });
    $('reset').addEventListener('click',()=>{
      for(const id of ['query','person','source','proof','version']) $(id).value='';
      seed=savedOnly=false;
      $('saved-filter').setAttribute('aria-pressed','false');
      render({restart:true});
    });
    for (const [id,direction] of [['prev',-1],['next',1]]) $(id).addEventListener('click',()=>{
      page+=direction;
      render();
      $('result-count').scrollIntoView({block:'start'});
    });
    for (const type of ['csv','json']) $(type).addEventListener('click',()=>exportCurrent(type));
    $('save-backup').addEventListener('click',()=>download(JSON.stringify({format:'bks-favorites-v1',ids:[...saved]},null,2),'bks-favorites.json'));
    $('open-backup').addEventListener('click',()=>$('load-backup').click());
    $('load-backup').addEventListener('change',restoreSaved);
    render();
  }

  await start().catch((error)=>{
    $('result-count').textContent='书单数据暂时不可读。';
    console.error(error);
  });
}
