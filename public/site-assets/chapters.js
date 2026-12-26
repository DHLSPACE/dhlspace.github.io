// Progressive enhancement. The original HTML remains readable without scripts.
const sections = [...document.querySelectorAll('section')];
const records = document.querySelector('#results article[data-year], details[data-topic]');
const form = records && document.querySelector('form');
const groups = [];
for (const section of sections) {
  const heading = section.querySelector(':scope > h2, :scope > .wrap > h2');
  if (!heading || heading.querySelector('a,button,input')) continue;
  const parent = heading.parentNode;
  const box = document.createElement('details');
  box.className = 'chapter-fold';
  const summary = document.createElement('summary');
  parent.insertBefore(box,heading);
  box.append(summary);
  summary.append(heading);
  while(box.nextSibling) box.append(box.nextSibling);
  section.classList.add('fold-section');
  groups.push(box);
}
if (groups.length) {
  const tools = document.createElement('div');
  tools.className = 'fold-tools';
  const all = document.createElement('button');
  all.type = 'button';
  tools.append(all);
  groups[0].closest('section').before(tools);
  const available = () => groups.filter(box=>!box.closest('section').hidden);
  function refresh() {
    const visible = available();
    tools.hidden = !visible.length;
    all.textContent = visible.every(box=>box.open) ? '全部收起' : '全部展开';
  }
  function showMatches() {
    if (!form) return;
    const filtering = [...form.querySelectorAll('input,select')].some(field=>field.value.trim());
    for (const box of groups) box.open = filtering && !box.closest('section').hidden;
    refresh();
  }
  function reveal(target) {
    if (!target) return;
    const group = target.closest('.chapter-fold') || target.closest('section')?.querySelector('.chapter-fold');
    if (!group) return;
    group.open = true;
    for (let node = target; node; node=node.parentElement) {
      if (node.tagName==='DETAILS') node.open=true;
    }
    refresh();
  }
  function locate() {
    if (!location.hash) return;
    let id;
    try { id=decodeURIComponent(location.hash.slice(1)); } catch { return; }
    const target=document.getElementById(id);
    if (!target) return;
    reveal(target);
    target.scrollIntoView({behavior:'instant'});
  }
  all.onclick=()=>{
    const visible=available();
    const open=!visible.every(box=>box.open);
    for (const box of visible) box.open=open;
    refresh();
  };
  document.addEventListener('toggle',refresh,true);
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href^="#"]');
    if (link?.hash) reveal(document.getElementById(link.hash.slice(1)));
    const topic=event.target.closest('aside button[value]');
    if(topic?.value) reveal(document.getElementById('part-'+topic.value));
  },true);
  window.addEventListener('hashchange',locate);
  if (form) {
    form.addEventListener('input',showMatches);
    form.addEventListener('change',showMatches);
    form.addEventListener('reset',()=>setTimeout(showMatches,0));
    window.addEventListener('popstate',()=>{showMatches();locate()});
    showMatches();
  }
  let printed;
  window.addEventListener('beforeprint',()=>{
    printed=groups.map(box=>box.open);
    for(const box of groups)box.open=true;
  });
  window.addEventListener('afterprint',()=>{
    if(printed)groups.forEach((box,i)=>box.open=printed[i]);
    printed=null;
  });
  refresh();
  locate();
}
