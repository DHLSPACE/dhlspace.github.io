(() => {
  'use strict';
  const panel = document.getElementById('film-lists');
  const $ = id => panel.querySelector('#' + id);
  const watch = window.flWatch;
  const groups = {'people':'名人片单', 'poll':'机构榜单', 'award':'奖项名单', 'score':'历史评分'};
  const params = new URLSearchParams(location.search);
  const normalized = value => String(value ?? '').normalize('NFKC').toLowerCase();
  let films, lists, metrics, active, category, limit = 40;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function source(text, url) {
    const link = element('a', text);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function button(text, action, pressed) {
    const node = element('button', text);
    node.type = 'button';
    if (pressed != null) node.setAttribute('aria-pressed', String(pressed));
    node.addEventListener('click', action);
    return node;
  }

  function select(list, save = true) {
    active = list;
    category = list.category;
    limit = 40;
    $('list-query').value = '';
    $('list-score').value = '';
    if (save && location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.set('list', list.id);
      history.replaceState(history.state, '', url);
    }
    $('list-categories').replaceChildren(...Object.entries(groups).filter(([id]) => lists.some(list => list.category === id))
      .map(([id, name]) => button(name, () => select(lists.find(list => list.category === id)), id === category)));
    const choices = lists.filter(list => list.category === category);
    $('list-picker').replaceChildren(...choices.map(list =>
      button(list.title + ' · ' + list.entries.length, () => select(list), list === active)));
    $('list-select').replaceChildren(...choices.map(list =>
      new Option(list.title + ' · ' + list.entries.length, list.id, false, list === active)));
    $('list-heading').replaceChildren(
      element('h2', list.title),
      element('p', [list.period, list.description].filter(Boolean).join(' · '), 'muted'),
      source('查看原榜单', list.url)
    );
    $('list-score-label').hidden = list.category !== 'score';
    render();
  }

  function itemRow(entry) {
    const film = films[entry.work];
    const saved = watch.get(film.id);
    const row = element('li');
    const details = element('div');
    const heading = element('div', null, 'fl-entry-info');
    const number = entry.rank != null ? '#' + entry.rank : entry.awardYear || '';
    if (number) heading.append(element('span', number, 'fl-rank'));
    heading.append(element('strong', film.title));
    if (film.year) heading.append(element('span', '(' + film.year + ')', 'muted'));
    if (film.director) heading.append(element('span', film.director, 'muted'));
    details.append(heading);
    const original = film.aliases?.find(alias => /[a-z]/i.test(alias));
    if (original && original !== film.title) details.append(element('div', original, 'muted'));
    const evidence = [];
    if (entry.votes != null) evidence.push(entry.votes + ' 票');
    for (const [id, score] of Object.entries(entry.scores || {})) {
      evidence.push(metrics[id].label + ' ' + score + '/' + metrics[id].max);
    }
    if (evidence.length) details.append(element('div', evidence.join(' · '), 'fl-rank-details'));
    const links = element('div', null, 'fl-rank-details');
    if (entry.link) links.append(source('来源条目', entry.link));
    if (film.id.startsWith('fl-')) {
      const personal = element('a', '收藏片库');
      personal.href = (window.flLists ? '#' : '../#') + film.id;
      if (links.childNodes.length) links.append(' · ');
      links.append(personal);
    }
    if (links.childNodes.length) details.append(links);
    const mark = button(saved ? watch.statuses[saved.status] : '记观影', () => watch.open(film));
    mark.setAttribute('aria-label', (saved ? '编辑 ' : '记录 ') + film.title);
    row.append(details, mark);
    return row;
  }

  function render() {
    const query = normalized($('list-query').value).trim();
    const score = $('list-score').value;
    const results = active.entries.filter(entry => {
      const film = films[entry.work];
      return normalized([film.title, film.year, film.director, ...(film.aliases || [])].join(' ')).includes(query);
    });
    if (score) results.sort((a, b) => (b.scores?.[score] ?? -1) - (a.scores?.[score] ?? -1));
    const shown = results.slice(0, limit);
    $('list-count').textContent = results.length ? '显示 ' + shown.length + ' / ' + results.length + ' 部' : '这个榜单没有匹配的作品。';
    $('list-more').hidden = results.length <= limit;
    $('list-results').replaceChildren(...shown.map(itemRow));
  }

  async function load() {
    let data = window.flLists;
    if (!data) {
      const response = await fetch('data/lists.json');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      data = await response.json();
    }
    ({films, lists, metrics} = data);
    watch.register(Object.values(films));
    $('list-score').replaceChildren(new Option('原始样本顺序', ''),
      ...Object.entries(metrics).map(([id, metric]) => new Option(metric.label, id)));
    $('list-filters').hidden = false;
    $('list-select').parentElement.hidden = false;
    $('list-select').addEventListener('change', event => select(lists.find(list => list.id === event.target.value)));
    $('list-query').addEventListener('input', () => { limit = 40; render(); });
    $('list-score').addEventListener('change', () => { limit = 40; render(); });
    $('list-more').addEventListener('click', () => { limit += 80; render(); });
    watch.onChange(render);
    select(lists.find(list => list.id === params.get('list')) || lists[0], false);
  }
  load().catch(error => {
    $('list-count').textContent = '无法读取影视榜单。可以重新加载或下载 CSV。';
    console.error(error);
  });
})();
