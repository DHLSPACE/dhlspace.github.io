import { DATA } from "./data.mjs";
import { connectStudies } from "../ui/cross-study.mjs";

const labels = {R:"阅读路线", B:"书目", P:"论文与史料", H:"人物", C:"概念", T:"时间线", X:"交叉学科"};
const cats = new Map(DATA.categories.map(c => [c.id, c.name_zh]));
const items = new Map();
const byShelf = new Map();
const esc = s => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const date = y => Number(y)<0 ? "公元前"+(-y)+"年" : y+"年";
function add(r, title, en, meta) {
  const x = {...r,title,en,meta,type:r.id[3],links:new Map()};
  items.set(x.id,x);
  return x;
}
for (const r of DATA.books) {
  byShelf.set(r.shelf_id,r.id);
  add(r,r.title_zh,r.title_en,r.authors);
}
for (const r of DATA.papers) add(r,r.title_zh,r.title_en,r.authors);
for (const r of DATA.people) add(r,r.name_zh,r.name_en,r.contribution);
for (const r of DATA.concepts) add(r,r.concept_zh,r.concept_en,r.formula);
for (const r of DATA.timeline) {
  const ref=items.get(r.related_id);
  add(r,r.zh || ref.title,r.event,ref?.authors || r.kind);
}
for (const r of DATA.interdisciplinary) add(r,r.title,r.en,r.note);
for (const step of DATA.routes) {
  const id=step.route_id;
  if (!items.has(id)) add({id,steps:[]},step.route_zh,step.route_en,step.task);
  items.get(id).steps.push(step);
}
function connect(a,b,label) {
  items.get(a).links.set(b,label);
  items.get(b).links.set(a,label);
}
for (const r of DATA.relations) connect(r.from_id,r.to_id,r.relation==="reading_link"?"补充对读":"原表关联");
for (const r of DATA.timeline) if (r.related_id) connect(r.id,r.related_id,"时间线关联");
for (const [a,b] of DATA.suggestions) connect(a,b,"延伸阅读");
for (const x of items.values()) {
  if (x.type==="T" && x.related_id?.startsWith("PM-P")) {
    for (const id of items.get(x.related_id).links.keys())
      if (id.startsWith("PM-B")) connect(x.id,id,"延伸阅读");
  }
}
const norm = s => s.toLowerCase().normalize("NFKC").replace(/\s+/g,"");
for (const x of items.values()) {
  x.topics=(x.steps || x.type==="X") ? [...new Set([...x.links.keys()].map(id=>items.get(id).category_id))] : [x.category_id];
  x.search=norm([x.id,x.title,x.en,x.meta,x.year,x.work_year,x.lifespan,x.authors,x.doi,x.arxiv,x.title_original,
    x.reading_value,x.application,x.context,x.shelf_id,x.formula,...x.topics.map(c=>cats.get(c)),
    ...x.steps?.map(s=>s.title+" "+s.task) || []].join(" "));
}
const all=[...items.values()];
function ref(id) {
  const x=items.get(id);
  return `<a href="?id=${id}">${esc(x.title)}${x.type==="B"?" · "+esc(x.authors):""}</a>`;
}
function links(ids) {
  if (!ids.length) return "";
  return '<div class="pm-links">'+ids.map(ref).join("")+'</div>';
}
function detail(x,home) {
  const fields=[
    ["分题",x.topics.map(c=>cats.get(c)).join(" / ")],["作者",x.authors],["原题",x.title_original],
    ["原作年份",x.work_year],["年份",x.year && date(x.year)],["文献类型",x.document_type],["刊物或出处",x.venue],
    ["DOI",x.doi],["arXiv",x.arxiv],["阅读价值",x.reading_value],["题名说明",x.title_note],
    ["年代",x.lifespan],["活动地区",x.context],["主要贡献",x.contribution],
    ["历史背景",x.history],["预备知识",x.prerequisites],["推导练习",x.derivation_task],
    ["适用条件",x.assumptions],["应用",x.application],["难度",x.level],["阅读优先级",x.priority],
    ["说明",x.note],["核验情况",x.verification],["全文",x.access_status]
  ].filter(([,v])=>v);
  let html=`<a href="?type=${x.type}">← ${labels[x.type]}</a>
    <h2>${esc(x.title)}</h2><p>${esc(x.en)}</p><small>${x.id}</small>`;
  if (x.shelf_id) html+=`<div class="pm-links"><a href="${home}?book=${x.shelf_id}">打开书架详情 ↗</a></div>`;
  if (x.formula) html+='<p class="formula">'+esc(x.formula)+'</p>';
  if (x.steps) {
    html+='<h3>按顺序阅读 · '+x.steps.length+' 步</h3><ol>'+x.steps.map(s=>
      '<li>'+s.book_ids.split(";").map(ref).join(" / ")+'<small>'+esc(s.task)+'</small></li>').join("")+'</ol>';
  }
  html+='<dl>'+fields.map(([key,v])=>'<dt>'+key+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl>';
  for (const [name,href] of [["出版记录",x.source_url],["文献入口",x.locator_url],["检索原文",x.lookup_url]]) {
    if (/^https?:\/\//.test(href)) html+=`<a target="_blank" rel="noopener noreferrer" href="${esc(href)}">${name} ↗</a>　`;
  }
  if (x.type==="H") html+="<p>人物关联书目供了解其工作，可能由其他作者撰写。</p>";
  for (const [key,label] of Object.entries(labels)) {
    if (x.steps && key==="B") continue;
    const ids=[...x.links.keys()].filter(id=>items.get(id).type===key);
    if (ids.length > 0) html+="<h3>"+label+"</h3>"+links(ids.filter(id=>x.links.get(id)!=="延伸阅读"))+
      (ids.some(id=>x.links.get(id)==="延伸阅读") ? "<small>延伸阅读 · 按主题补充，非直接引文</small>"+links(ids.filter(id=>x.links.get(id)==="延伸阅读")):"");
  }
  if (x.category_id) {
    const topic = x.category_id;
    const related = {HIST:"CLASS",MATHH:"MATH"}[topic] || topic;
    const sections = Object.keys(labels).filter(k=>k!=="R" && k!==x.type).map(k=>{
      const group=all.filter(y=>y.type===k && y.category_id===(k==="B"?topic:related));
      if (!group.length) return "";
      const cat=group[0].category_id;
      return `<a href="?type=${k}&cat=${cat}">${labels[k]} · ${group.length}</a>`;
    });
    html+="<h3>按分题继续浏览</h3><small>"+esc(cats.get(related))+"</small><div class='pm-links'>"+sections.join("")+"</div>";
    html+=`<a href="?type=B&cat=${topic}">查看「${esc(cats.get(topic))}」全部书目</a>`;
  }
  return html;
}

export function init(view,url) {
  const $=s=>view.querySelector(".pm "+s);
  const params=url.searchParams;
  const x=items.get(params.get("id") || byShelf.get(params.get("book")));
  const type=x?.type || (Object.hasOwn(labels,params.get("type")) ? params.get("type") : "R");
  const home=url.protocol==="file:" ? "../../打开个人藏书.html" : "../";
  $("#pm-home").href=home+"?tab=to-be-listed&cat=物理学与数学";
  $("nav").innerHTML=Object.entries(labels).map(([key,label])=>
    `<a href="?type=${key}" ${type===key?'aria-current="page"':''}>${label} ${all.filter(v=>v.type===key).length}</a>`).join("");
  if (x) {
    $("#pm-list").hidden=true;
    $("#pm-detail").hidden=false;
    $("#pm-detail").innerHTML=detail(x,home);
    connectStudies(view,url,2,x.id);
    return;
  }
  if (connectStudies(view,url,2,null)) return;
  const q=$("input"),cat=$("select"),more=$("button");
  for (const [id,name] of cats) cat.add(new Option(name,id));
  if (cats.has(params.get("cat"))) cat.value=params.get("cat");
  let limit=30;
  function render() {
    const query=norm(q.value);
    const matches=all.filter(r=>(!query ? r.type===type : r.search.includes(query)) && (!cat.value || r.topics.includes(cat.value)));
    $("#pm-count").textContent=(query?"跨栏目检索":labels[type])+" · "+matches.length+(type==="R"&&!query?" 条路线，合计 "+matches.reduce((n,r)=>n+r.steps.length,0)+" 步":" 条")+
      (type==="B"&&!query?" · 含已入藏与待入藏作品":"");
    $("#pm-results").innerHTML=matches.slice(0,limit).map(r=>{
      const label=query?labels[r.type]:r.steps?r.steps.length+" 步":r.year?date(r.year):r.lifespan||r.work_year||r.id;
      return `<a class="pm-row" href="?id=${r.id}"><div><time>${esc(label)}</time><small>${esc(cats.get(r.category_id)||r.id)}</small></div>
        <div><strong>${esc(r.title)}</strong>${esc(r.en)}<small>${esc(r.meta)}</small></div></a>`;
    }).join("") || "<p>没有匹配项，请更换关键词或分题。</p>";
    more.hidden=matches.length<=limit;
  }
  q.oninput=cat.onchange=()=>{limit=30;render()};
  more.onclick=()=>{limit+=30;render()};
  render();
}
