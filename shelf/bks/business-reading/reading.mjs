import {groups, readingRoutes} from './books-data.mjs';

const normalize = (text) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const sections = groups.map(({area, label, books}) => ({
  area,
  label,
  books: books.map(([original, title, author, focus, starred = false, englishISBN = '', chineseISBN = '']) => ({
    area, topic: label, original, title, author, focus, starred, englishISBN, chineseISBN,
    search: [original, title, author, area, label, focus, englishISBN, chineseISBN].map(normalize).join(' '),
  })),
}));
const books = sections.flatMap((section) => section.books);
const byOriginal = new Map(books.map((book) => [book.original, book]));

function bookRow(template, book) {
  const row = template.content.firstElementChild.cloneNode(true);
  const title = row.querySelector('[data-title]');
  title.textContent = book.title || book.original;
  if (!book.title) title.lang = 'en';
  row.querySelector('[data-star]').hidden = !book.starred;
  const original = row.querySelector('[data-original]');
  original.textContent = book.original;
  original.hidden = !book.title;
  row.querySelector('[data-author]').textContent = book.author;
  row.querySelector('[data-focus]').textContent = book.focus;
  row.querySelector('[data-editions]').hidden = !book.englishISBN && !book.chineseISBN;
  row.querySelector('[data-isbn-en]').textContent = book.englishISBN;
  row.querySelector('[data-isbn-zh]').textContent = book.chineseISBN;
  return row;
}

function bookGroup(template, {label, books}) {
  const section = document.createElement('section');
  section.className = 'reading-group';
  const heading = document.createElement('h2');
  const count = document.createElement('small');
  count.textContent = `${books.length} 部`;
  heading.append(label, ' ', count);
  const list = document.createElement('ul');
  list.append(...books.map((book) => bookRow(template, book)));
  section.append(heading, list);
  return section;
}

function exportCSV(books) {
  const rows = [['领域', '专题', '中文书名', '英文书名', '作者', '阅读方向', '正文标星', '英文 ISBN 线索', '中文 ISBN 线索']];
  for (const book of books) {
    rows.push([book.area, book.topic, book.title, book.original, book.author, book.focus,
      book.starred ? '★' : '', book.englishISBN, book.chineseISBN]);
  }
  const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv, '\r\n'], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Bks-商业参考书单.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function init(view) {
  const form = view.querySelector('.reading-controls');
  const search = view.querySelector('#reading-search');
  const topic = view.querySelector('#reading-topic');
  const priority = view.querySelector('#reading-priority');
  const count = view.querySelector('#reading-count');
  const results = view.querySelector('#reading-results');
  const exportButton = view.querySelector('#reading-export');
  const template = view.querySelector('#reading-book');
  const pathList = view.querySelector('#reading-paths');
  const areas = new Map();
  let route = null;
  let visible = [];

  for (const {area, label} of sections) {
    if (!areas.has(area)) {
      const options = document.createElement('optgroup');
      options.label = area;
      areas.set(area, options);
      topic.append(options);
    }
    areas.get(area).append(new Option(label, label));
  }

  const pathButtons = readingRoutes.map(({label, titles}, index) => {
    const step = {label, books: titles.map((title) => byOriginal.get(title))};
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('strong');
    name.textContent = `${index + 1}. ${label}`;
    const description = document.createElement('span');
    description.textContent = step.books.map((book) => book.title || book.original).join(' · ');
    button.append(name, description);
    item.append(button);
    pathList.append(item);
    button.addEventListener('click', () => {
      form.reset();
      route = route === step ? null : step;
      render();
      if (route) {
        count.focus({preventScroll: true});
        count.scrollIntoView({block: 'start'});
      }
    });
    return {button, step};
  });

  function render() {
    const terms = search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
    const matches = (book) => (!topic.value || book.topic === topic.value)
      && (!priority.checked || book.starred) && terms.every((term) => book.search.includes(term));
    const filteredSections = (route ? [route] : sections)
      .map(({label, books}) => ({label, books: books.filter(matches)}))
      .filter(({books}) => books.length);
    visible = filteredSections.flatMap((section) => section.books);
    count.textContent = `${route ? `${route.label} · ` : ''}显示 ${visible.length} / ${books.length} 部参考书目`;
    results.replaceChildren(...filteredSections.map((section) => bookGroup(template, section)));
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.textContent = '没有匹配的书目。';
      results.append(empty);
    }
    exportButton.disabled = !visible.length;
    for (const {button, step} of pathButtons) button.setAttribute('aria-pressed', String(route === step));
  }

  form.addEventListener('input', render);
  form.addEventListener('submit', (event) => event.preventDefault());
  view.querySelector('#reading-reset').addEventListener('click', () => {
    form.reset();
    route = null;
    render();
  });
  exportButton.addEventListener('click', () => exportCSV(visible));
  render();
}
