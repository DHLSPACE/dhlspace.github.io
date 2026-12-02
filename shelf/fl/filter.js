(() => {
  const byId = id => document.getElementById(id);
  const rows = [...document.querySelectorAll('.row')];
  const fields = ['q', 'source', 'domain', 'format'];
  const params = new URLSearchParams(location.search);
  const buttons = [...document.querySelectorAll('[data-platform]')];
  let platform = buttons.some(b => b.dataset.platform === params.get('platform')) ? params.get('platform') : '';
  let limit = 40;
  const key = s => s.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const texts = rows.map(row => key(row.textContent + ' ' + row.dataset.alias));
  for (const field of fields) byId(field).value = params.get(field) || '';
  function render(save = true) {
    const query = key(byId('q').value);
    let total = 0;
    rows.forEach((row, index) => {
      const contains = (field, value) => !value || row.dataset[field].split('|').includes(value);
      const match = contains('p', platform) && contains('source', byId('source').value) &&
        contains('domain', byId('domain').value) && contains('format', byId('format').value) && texts[index].includes(query);
      if (match) total++;
      row.hidden = !match || total > limit;
    });
    byId('count').textContent = '找到 ' + total + ' 部 · 已显示 ' + Math.min(limit,total) + ' 部';
    byId('more').hidden = total <= limit;
    byId('empty').hidden = total !== 0;
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.platform === platform)));
    if(save && location.protocol !== 'file:'){
      const url = new URL(location.href);
      for (const field of fields) {
        const v=byId(field).value;
        if(v) url.searchParams.set(field,v); else url.searchParams.delete(field);
      }
      if(platform) url.searchParams.set('platform', platform); else url.searchParams.delete('platform');
      url.hash='';
      history.replaceState(null,'',url);
    }
  }
  for(const f of fields) byId(f).addEventListener(f==='q'?'input':'change',()=>{limit=40;render()});
  buttons.forEach(b=>b.addEventListener('click',()=>{platform=b.dataset.platform;limit=40;render()}));
  byId('clear').addEventListener('click',()=>{fields.forEach(f=>byId(f).value='');platform='';limit=40;render()});
  byId('more').addEventListener('click',()=>{limit+=80;render(false)});
  function deepLink(){
    const row=byId(location.hash.slice(1));
    if(row?.classList.contains('row')){row.hidden=false;row.open=true;row.scrollIntoView();}
  }
  render(false); deepLink(); window.addEventListener('hashchange',deepLink);
})();
