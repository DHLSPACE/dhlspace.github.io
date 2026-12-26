const index = document.querySelector('.folder-index');
const search = index.querySelector('input');
const control = index.querySelector('.folder-tools button');
const empty = index.querySelector('p');
const branches = [...index.querySelectorAll('details')];
const entries = [...index.querySelectorAll('li')].map(item => {
  const link = item.querySelector(':scope > a');
  const caption = item.querySelector(':scope > details > summary') || link;
  return {item, text: (caption.textContent + ' ' + (link?.pathname || '')).toLowerCase()};
});
let saved;
function sync() {
  control.textContent = branches.every(d => d.open) ? '全部收起' : '全部展开';
}
function filter() {
  const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length && !saved) saved = branches.map(d => d.open);
  for (const {item} of entries) item.hidden = !!words.length;
  control.hidden = !!words.length;
  if (!words.length) {
    if (saved) branches.forEach((d,i) => d.open = saved[i]);
    saved = null;
  } else {
    for (const {item,text} of entries) {
      if (!words.every(w => text.includes(w))) continue;
      item.hidden = false;
      for (const child of item.querySelectorAll('li')) child.hidden = false;
      for (let d = item.parentElement.closest('details'); d; d = d.parentElement.closest('details')) {
        d.parentElement.hidden = false;
        d.open = true;
      }
    }
  }
  empty.hidden = entries.some(({item}) => !item.hidden);
}
control.hidden = search.hidden = false;
control.onclick = () => {
  const open = !branches.every(d => d.open);
  branches.forEach(d => d.open = open);
  sync();
};
index.addEventListener('toggle',sync,true);
empty.querySelector('button').onclick = () => { search.value = ''; filter(); search.focus(); };
search.addEventListener('input',filter);
filter();
