import { DATA } from "./data.mjs";
import { connectStudies } from "../ui/cross-study.mjs";

const labels = {R:"阅读路线", B:"书目", H:"人物", T:"时间线", X:"交叉学科"};
const all = DATA.items;
const items = new Map(all.map(x => [x.id,x]));
const shelf = new Map(all.filter(x => x.shelf).map(x => [x.shelf,x]));
const categories = new Set([...shelf.values()].map(x => x.topic));
const esc = s => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const norm = s => s.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
const reverse = new Map();
for (const x of all) {
  for (const id of [...x.refs,...x.people || [],...x.extra || []]) {
    if (!reverse.has(id)) reverse.set(id,[]);
    reverse.get(id).push(x);
  }
  x.topics = new Set([x.topic,...x.refs.map(id => items.get(id).topic)].filter(Boolean));
  x.search = norm([x.id,x.title,x.en,x.meta,x.shelf,...x.topics,...Object.values(x.fields),
    ...(x.extra || []).map(id => DATA.external[id])].join(" "));
}
function ref(x) {
  const text = x.type==="B" ? x.title+" · "+x.meta : x.title;
  return `<a href="?id=${x.id}">${esc(text)}</a>`;
}
function group(label,records) {
  return records.length ? `<h3>${label}</h3><div class="pm-links">${records.map(ref).join("")}</div>` : "";
}
function shelfLink(home,id,text) {
  return `<a href="${home}?book=${id}">${esc(text)} ↗</a>`;
}
function detail(x,home) {
  let html = `<a href="?type=${x.type}">← ${labels[x.type]}</a>
    <h2>${esc(x.title)}</h2><p>${esc(x.en)}</p><small>${x.id}</small>`;
  if (x.shelf) html+='<div class="pm-links">'+shelfLink(home,x.shelf,"打开书架详情")+'</div>';
  html+='<dl>'+Object.entries(x.fields).filter(([,v])=>v).map(([k,v])=>
    '<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl>';
  if (/^https:\/\//.test(x.url)) html+=`<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">查看资料或检索线索 ↗</a>`;
  const books=x.refs.map(id=>items.get(id));
  if (x.sequence) {
    html+='<h3>建议阅读顺序 · '+x.sequence.length+' 步</h3><ol>'+x.sequence.map(id=>{
      const book=items.get(id);
      return book ? '<li>'+ref(book)+'<small>'+esc(book.fields.阅读提示)+'</small></li>' :
        '<li>'+shelfLink(home,id,DATA.external[id])+'<small>已有藏书 · 对读</small></li>';
    }).join("")+'</ol>';
  } else if (x.type==="X") {
    html+='<h3>建议阅读顺序 · '+books.length+' 步</h3><ol>'+books.map(book=>{
      const tip=book.fields.阅读提示;
      return '<li>'+ref(book)+'<small>'+esc(tip)+'</small></li>';
    }).join("")+'</ol>';
  } else {
    html+=group("关联书目",books);
  }
  if (!x.sequence && x.extra?.length) html+='<h3>跨专题书架</h3><div class="pm-links">'+x.extra.map(id=>shelfLink(home,id,DATA.external[id])).join("")+'</div>';
  if (x.people) html+=group("相关人物",x.people.map(id=>items.get(id)));
  const linked=reverse.get(x.id) || [];
  for (const [type,label] of Object.entries(labels)) {
    html+=group(label,linked.filter(r=>r.type===type));
  }
  if (x.type==="B") {
    const same=all.filter(r=>r.type!=="B" && r.topics.has(x.topic) && !linked.includes(r));
    html+='<h3>'+esc(x.topic)+'</h3>';
    if (same.length) {
      html+='<small>同一分题下还可以浏览</small>';
      for (const [type,label] of Object.entries(labels)) {
        html+=group(label,same.filter(r=>r.type===type).slice(0,3));
      }
    }
    html+=`<a href="?type=B&cat=${encodeURIComponent(x.topic)}">全部同题书目</a>`;
  }
  return html;
}

export function init(view,url) {
  const $=s=>view.querySelector(".pm "+s);
  const params=url.searchParams;
  const book=params.get("book");
  const x=items.get(params.get("id")) || shelf.get(book);
  const external=Object.hasOwn(DATA.external,book);
  const type=x?.type || (external?"X":Object.hasOwn(labels,params.get("type"))?params.get("type"):"R");
  const home=url.protocol==="file:" ? "../../打开个人藏书.html" : "../";
  $("#pm-home").href=home+"?tab=to-be-listed&cat=文明史与思想史";
  $("nav").innerHTML=Object.entries(labels).map(([key,label])=>
    `<a href="?type=${key}" ${type===key?'aria-current="page"':''}>${label} ${all.filter(v=>v.type===key).length}</a>`).join("");
  if (x || external) {
    $("#pm-list").hidden=true;
    $("#pm-detail").hidden=false;
    $("#pm-detail").innerHTML=x ? detail(x,home) :
      "<h2>"+esc(DATA.external[book])+"</h2>"+shelfLink(home,book,"返回书架详情")+group("相关资料",reverse.get(book));
    connectStudies(view,url,0,x?.id || book);
    return;
  }
  if (connectStudies(view,url,0,null)) return;
  const q=$("input"),cat=$("select"),more=$("button");
  for (const name of categories) cat.add(new Option(name,name));
  if (categories.has(params.get("cat"))) cat.value=params.get("cat");
  let limit=30;
  function render() {
    const query=norm(q.value);
    const matches=all.filter(r=>(query?r.search.includes(query):r.type===type) && (!cat.value || r.topics.has(cat.value)));
    $("#pm-count").textContent=(query?"跨栏目检索":labels[type])+" · "+matches.length+
      (type==="R"&&!query?" 条路线，合计 "+matches.reduce((n,r)=>n+r.sequence.length,0)+" 步":" 条");
    $("#pm-results").innerHTML=matches.slice(0,limit).map(r=>{
      const label=query?labels[r.type]:r.sequence?"路线 "+r.id.slice(2):r.badge||r.id;
      const subtitle=r.topic || r.fields.主线 || (r.sequence?.length || r.refs.length)+" 部书";
      return `<a class="pm-row" href="?id=${r.id}"><div>${esc(label)}<small>${esc(subtitle)}</small></div>
        <div><strong>${esc(r.title)}</strong>${esc(r.en)}<small>${esc(r.meta)}</small></div></a>`;
    }).join("") || "<p>没有匹配项，请更换关键词或分题。</p>";
    more.hidden=matches.length<=limit;
  }
  q.oninput=cat.onchange=()=>{limit=30;render()};
  more.onclick=()=>{limit+=30;render()};
  render();
}
