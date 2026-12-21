// The site and offline builders insert the same validated catalog here.
const studyNetwork = /* cross-study-data */ null;

export function connectStudies(view, url, section, id) {
  const {nodes, links} = studyNetwork;
  const names = ["文明史与思想史","心理学与人类心智","物理学与数学"];
  const paths = ["civilizations","psychology","physics-math"];
  const types = {B:"书目",H:"人物",T:"时间线",X:"交叉学科",R:"阅读路线",C:"概念",P:"论文与史料"};
  const pm = view.querySelector(".pm");
  const nav = pm.querySelector("nav");
  const params = url.searchParams;
  const browsing = params.has("cross") && !id;
  pm.classList.toggle("study-browsing",browsing);
  pm.classList.toggle("study-reading", Boolean(id));
  const local = url.protocol === "file:";
  const esc = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const href = (n, query="") => (local ? "../"+names[n]+"/专题阅读.html" : "../"+paths[n]+"/") + query;
  function target(key) {
    const [n,code] = key.split(":");
    return href(n, (code.startsWith("bks-")?"?book=":"?id=")+encodeURIComponent(code));
  }
  function card(key,caption) {
    const [kind,title] = nodes[key];
    return `<a class="study-card" href="${target(key)}"><small>${names[key[0]]} · ${types[kind]}</small>
      <strong>${esc(title)}</strong>${caption?"<span>"+esc(caption)+"</span>":""}</a>`;
  }
  const switcher=names.map((name,i)=>i===section && !browsing?`<b aria-current="page">${name}</b>`:
    `<a href="${href(i)}">${name}</a>`).join("");
  pm.querySelector("header").insertAdjacentHTML("afterbegin",'<div class="study-switch">'+switcher+'</div>');
  nav.insertAdjacentHTML("beforeend",'<a class="study-tab" href="?cross=1">跨专题对读 ↗</a>');
  const key=section+":"+id;
  if (id && nodes[key]) {
    const matched=links.filter(([a,b])=>a===key || b===key).map(([a,b,why])=>[a===key?b:a,why]);
    const sectionEl=document.createElement("section");
    sectionEl.className="study-related";
    let html='<div class="study-head"><h3>跨专题对读</h3><a href="?cross=1">全部关联 ↗</a></div>';
    const primary=matched.filter(([,why])=>why.startsWith("同一"));
    if(primary.length) html+='<div class="study-grid">'+primary.map(([k,why])=>card(k,why)).join("")+'</div>';
    const rest=matched.filter(([,why])=>!why.startsWith("同一"));
    if(rest.length) {
      const cards=rest.map(([k,why])=>card(k,why));
      html+='<div class="study-grid">'+cards.slice(0,4).join("")+'</div>';
      if(cards.length>4) html+='<details><summary>再看 '+(cards.length-4)+' 条关联</summary><div class="study-grid">'+cards.slice(4).join("")+'</div></details>';
    }
    sectionEl.innerHTML=html;
    const detail=pm.querySelector("#pm-detail");
    const body=document.createElement("div");
    body.className="study-body";
    body.append(...detail.childNodes);
    detail.classList.add("study-split");
    detail.append(body,sectionEl);
  }
  if (!browsing) return false;
  pm.querySelector("header h1").textContent="跨专题对读";
  nav.hidden=true;
  nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
  nav.querySelector(".study-tab").setAttribute("aria-current","page");
  pm.querySelector("#pm-list").hidden=true;
  const area=document.createElement("section");
  area.className="study-index";
  area.innerHTML=`<p>选择任一条目查看详情。主题对读按研究问题选配，关联事件可能发生在不同年代。</p>
    <div class="pm-tools"><input type="search" aria-label="检索关联" placeholder="搜书名、人物或主题，如牛顿">
    <select aria-label="选择专题"><option value="">全部专题</option>${names.map((n,i)=>`<option value="${i}">${n}</option>`).join("")}</select>
    <select aria-label="资料类型"><option value="">全部类型</option>${Object.entries(types).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></div>
    <div class="study-filters">${["全部","同一部书","同一人物","主题对读"].map((v,i)=>`<button type="button" aria-pressed="${!i}">${v}</button>`).join("")}</div>
    <p role="status"></p><div class="study-pairs"></div><button class="study-more" type="button">显示更多</button>`;
  pm.append(area);
  const [topic,kind]=area.querySelectorAll("select");
  const q=area.querySelector("input"),more=area.querySelector(".study-more");
  const buttons=area.querySelectorAll(".study-filters button");
  const valid=(select,value)=>[...select.options].some(o=>o.value===value);
  if(valid(topic,params.get("topic"))) topic.value=params.get("topic");
  if(valid(kind,params.get("kind"))) kind.value=params.get("kind");
  q.value=params.get("find") || "";
  let mode=Number(params.get("mode")) || 0,limit=16;
  if(!buttons[mode]) mode=0;
  buttons.forEach((el,j)=>el.setAttribute("aria-pressed",String(mode===j)));
  function render() {
    const term=q.value.trim().toLowerCase();
    if(!local){
      const state=new URL(location.href);
      for(const [name,value] of Object.entries({topic:topic.value,kind:kind.value,mode,find:q.value})){
        if(value) state.searchParams.set(name,value);
        else state.searchParams.delete(name);
      }
      history.replaceState(history.state,"",state);
    }
    const results=links.filter(([a,b,why])=>{
      const category=why==="同一部书"?1:why==="同一人物"?2:3;
      return (!mode || mode===category) && [a,b].some(k=>(!topic.value||k[0]===topic.value) && (!kind.value||nodes[k][0]===kind.value))
        && [why,nodes[a][1],nodes[b][1]].some(v=>v.toLowerCase().includes(term));
    });
    area.querySelector('[role="status"]').textContent=results.length?results.length+" 组关联":"没有匹配项，请更换关键词或筛选条件。";
    area.querySelector(".study-pairs").innerHTML=results.slice(0,limit).map(([a,b,why])=>
      '<article><h3>'+esc(why)+'</h3><div class="study-grid">'+card(a)+card(b)+'</div></article>').join("");
    more.hidden=results.length<=limit;
  }
  buttons.forEach((btn,i)=>btn.onclick=()=>{
    mode=i;
    buttons.forEach((el,j)=>el.setAttribute("aria-pressed",String(i===j)));
    limit=16;
    render();
  });
  q.oninput=topic.onchange=kind.onchange=()=>{limit=16;render()};
  more.onclick=()=>{limit+=16;render()};
  render();
  return true;
}
