(() => {
  const log = document.getElementById('watch');
  const watch = window.flWatch;
  const $ = id => log.querySelector('#' + id);
  const workRows = new Set([...document.querySelectorAll('.row[id]')].map(row => row.id));
  let limit = 40;

  function label(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function render() {
    const all = watch.all().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const query = $('watch-query').value.trim().toLowerCase();
    const filter = $('watch-filter').value;
    const counts = new Map(Object.keys(watch.statuses).map(status => [status, 0]));
    for (const item of all) counts.set(item.status, counts.get(item.status) + 1);
    $('watch-totals').textContent = [...counts].map(([status, count]) => watch.statuses[status] + ' ' + count).join(' · ');
    const shown = all.filter(item => (!filter || item.status === filter) &&
      [item.title, item.progress, item.note].some(value => value.toLowerCase().includes(query)));
    $('watch-count').textContent = shown.length ? '找到 ' + shown.length + ' 条观看记录' :
      (all.length ? '没有符合筛选的记录。' : '还没有观看记录。可以从片库或榜单添加，也可以手动添加。');
    $('watch-more').hidden = shown.length <= limit;
    const nodes = shown.slice(0, limit).map(item => {
      const row = document.createElement('li');
      const details = document.createElement('div');
      const exists = workRows.has(item.id);
      const title = label(exists ? 'a' : 'strong', item.title + (item.year ? ' (' + item.year + ')' : ''));
      if (exists) title.href = '#' + item.id;
      const meta = [watch.statuses[item.status], item.watchedOn, item.progress,
        item.score === null ? '' : item.score + ' / 10'].filter(Boolean).join(' · ');
      details.append(title, label('div', meta, 'muted'));
      if (item.note) details.append(label('p', item.note, 'fl-watch-note'));
      const button = label('button', '编辑');
      button.type = 'button';
      button.setAttribute('aria-label', '编辑 ' + item.title);
      button.addEventListener('click', () => watch.open(item));
      row.append(details, button);
      return row;
    });
    $('watch-rows').replaceChildren(...nodes);
  }

  $('watch-query').addEventListener('input', () => { limit = 40; render(); });
  $('watch-filter').addEventListener('change', () => { limit = 40; render(); });
  $('watch-add').addEventListener('click', () => watch.open());
  $('watch-more').addEventListener('click', () => { limit += 80; render(); });
  $('watch-json').addEventListener('click', () => watch.backup('json'));
  $('watch-csv').addEventListener('click', () => watch.backup('csv'));
  $('watch-import').addEventListener('click', () => $('watch-file').click());
  $('watch-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      watch.tell(await watch.importFile(file, $('watch-replace').checked));
    } catch (error) {
      watch.tell('导入失败。' + error.message);
    } finally {
      event.target.value = '';
    }
  });
  watch.onChange(render);
  render();
})();
