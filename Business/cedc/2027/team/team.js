(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const gallery = [...document.querySelectorAll('.emblem')];
  const diagrams = [...document.querySelectorAll('.drawing')];
  const modal = byId('viewer');
  const image = byId('large');
  const canvas = image.parentElement;
  let items = [], index = 0, scale = 1;
  function switcher(id, field, change) {
    const host = byId(id);
    const buttons = [...host.querySelectorAll('button')];
    const select = value => {
      buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset[field] === value)));
      change(value);
    };
    buttons.forEach(b => b.addEventListener('click', () => select(b.dataset[field])));
    host.hidden = false;
    return select;
  }
  const tower = switcher('tower-mode', 'show', mode => {
    diagrams.forEach(a => a.parentElement.hidden = a.dataset.art !== mode);
  });
  const filter = switcher('logo-filter', 'filter', set => {
    gallery.forEach(a => a.hidden = set !== 'all' && set !== a.dataset.set);
  });
  const hash = () => {
    const target = location.hash.slice(1);
    if (target === 'exploded' || target === 'overview') {
      tower(target);
      byId('tower').scrollIntoView();
    }
  };
  tower('overview');
  filter('all');
  hash();
  addEventListener('hashchange', hash);
  if (!modal.showModal) return;
  function zoom(to) {
    const x = (canvas.scrollLeft + canvas.clientWidth / 2) / scale;
    const y = (canvas.scrollTop + canvas.clientHeight / 2) / scale;
    scale = Math.max(1, Math.min(4, to));
    image.style.width = image.style.height = scale * 100 + '%';
    canvas.scrollLeft = x * scale - canvas.clientWidth / 2;
    canvas.scrollTop = y * scale - canvas.clientHeight / 2;
    byId('zoom').textContent = scale * 100 + '%';
    byId('zoomout').disabled = scale === 1;
    byId('zoomin').disabled = scale === 4;
  }
  function show(which) {
    index = (items.length + which) % items.length;
    const item = items[index];
    if (items === diagrams) tower(item.dataset.art);
    image.alt = item.querySelector('img').alt;
    image.src = byId('download').href = item.href;
    byId('caption').textContent = (index + 1) + ' / ' + items.length + '　' +
      (items === diagrams ? (index === 0 ? '全塔流程' : '填料段拆解') : item.dataset.art + '　' + image.alt);
    canvas.classList.toggle('light', item.dataset.set === 'line');
    zoom(1);
  }
  for (const link of [...gallery, ...diagrams]) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      items = gallery.includes(link) ? gallery.filter(item => !item.hidden) : diagrams;
      show(items.indexOf(link));
      modal.showModal();
    });
  }
  byId('prev').onclick = () => show(index - 1);
  byId('next').onclick = () => show(index + 1);
  byId('zoomout').onclick = () => zoom(scale - 0.5);
  byId('zoomin').onclick = () => zoom(scale + 0.5);
  byId('zoom').onclick = () => zoom(1);
  byId('dismiss').onclick = () => modal.close();
  modal.addEventListener('keydown', e => {
    if (e.target === canvas && scale > 1) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      show(index + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  modal.addEventListener('close', () => items[index]?.focus({preventScroll:true}));
})();
