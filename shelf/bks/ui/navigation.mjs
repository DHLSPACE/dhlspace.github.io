const shell = document.querySelector('[data-bks-shell]');
const primary = shell.querySelector('.bks-primary-tabs');
const secondary = [...shell.querySelectorAll('[data-bks-tabs]')];
const tabs = [...shell.querySelectorAll('.bks-tabs a')];
const paths = new Set(tabs.map((link) => link.pathname));
const stylesheet = document.querySelector('[data-bks-style]');
const styles = new Map([[stylesheet.href, Promise.resolve(stylesheet)]]);
const views = new Map();

const pathOf = (url) => url.pathname.replace(/index\.html$/, '');
const keyOf = (url) => pathOf(url) + url.search;
const controller = (view, url) => view.dataset.bksModule
  ? import(new URL(view.dataset.bksModule, url).href)
  : Promise.resolve(null);

let activeURL = new URL(location.href);
let active = {view: document.querySelector('#bks-content'), style: stylesheet, title: document.title, scroll: scrollY};
let revision = 0;
remember(activeURL, active);
initialize(active.view, activeURL);

function remember(url, page) {
  // Retain recently used forms and filters, including across browser Back.
  const key = keyOf(url);
  views.delete(key);
  views.set(key, page);
  if (views.size > 14) views.delete(views.keys().next().value);
}

function initialize(view, url, module = controller(view, url)) {
  module.then((app) => app?.init(view, url)).catch(console.error);
}

function loadStyle(href) {
  if (!styles.has(href)) {
    const ready = new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.media = 'not all';
      link.addEventListener('load', () => resolve(link), {once: true});
      link.addEventListener('error', () => {
        link.remove();
        reject(new Error('Could not load ' + href));
      }, {once: true});
      document.head.insertBefore(link, stylesheet);
    }).catch((error) => {
      styles.delete(href);
      throw error;
    });
    styles.set(href, ready);
  }
  return styles.get(href);
}

async function loadPage(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const view = page.querySelector('#bks-content');
  const css = page.querySelector('[data-bks-style]')?.getAttribute('href');
  if (!view || !css) throw new Error('Missing Bks page content');
  const [style, app] = await Promise.all([loadStyle(new URL(css, url).href), controller(view, url)]);
  return {view, style, title: page.title, scroll: 0, app};
}

function selectTabs(url) {
  const path = pathOf(url);
  for (const link of tabs) {
    if (link.pathname === path) link.setAttribute('aria-current', 'page');
    else if (link.parentElement === primary && link !== primary.firstElementChild && path.startsWith(link.pathname)) {
      link.setAttribute('aria-current', 'location');
    } else link.removeAttribute('aria-current');
  }
  for (const nav of secondary) {
    nav.hidden = !path.startsWith(nav.firstElementChild.pathname);
    const selected = nav.querySelector('[aria-current]');
    if (nav.hidden || !selected) continue;
    const tab = selected.getBoundingClientRect();
    const rail = nav.getBoundingClientRect();
    nav.scrollLeft += tab.left < rail.left ? tab.left - rail.left : Math.max(0, tab.right - rail.right);
  }
}

function position(url, fallback = 0) {
  const id = url.hash.slice(1);
  let target;
  try { target = id && document.getElementById(decodeURIComponent(id)); }
  catch { target = document.getElementById(id); }
  if (target) target.scrollIntoView();
  else scrollTo(0, fallback);
}

async function show(url, traversing = false, fromShell = false) {
  const request = ++revision;
  const key = keyOf(url);
  if (key === keyOf(activeURL)) {
    active.view.removeAttribute('aria-busy');
    if (traversing) position(url, active.scroll);
    else {
      if (location.href !== url.href) history.pushState(null, '', url);
      scrollTo(0, 0);
    }
    activeURL = url;
    return;
  }
  active.view.setAttribute('aria-busy', 'true');
  try {
    const page = views.get(key) ?? await loadPage(url);
    if (request !== revision) return;
    active.scroll = scrollY;
    active.view.removeAttribute('aria-busy');
    if (!traversing) history.pushState(null, '', url);
    if (page.style !== active.style) {
      active.style.media = 'not all';
      page.style.media = 'all';
    }
    active.view.replaceWith(page.view);
    active = page;
    activeURL = url;
    remember(url, page);
    document.title = page.title;
    selectTabs(url);
    if ('app' in page) {
      initialize(page.view, url, Promise.resolve(page.app));
      delete page.app;
    }
    if (!traversing && !fromShell) {
      const title = page.view.querySelector('h1') ?? page.view;
      title.setAttribute('tabindex', '-1');
      title.focus({preventScroll: true});
    }
    position(url, traversing ? page.scroll : 0);
    page.view.dispatchEvent(new CustomEvent('bks:activate', {detail: url}));
  } catch {
    if (request === revision) {
      if (traversing) location.reload();
      else location.assign(url);
    }
  }
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const link = event.target.closest('a[href]');
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
  const url = new URL(link.getAttribute('href'), activeURL);
  if (url.origin !== location.origin || !paths.has(pathOf(url))) return;
  if (keyOf(url) === keyOf(activeURL) && (url.hash || activeURL.hash) && keyOf(url) === keyOf(new URL(location.href))) {
    if (!activeURL.hash) active.scroll = scrollY;
    return;
  }
  event.preventDefault();
  show(url, false, shell.contains(link));
});

history.scrollRestoration = 'manual';
addEventListener('popstate', () => show(new URL(location.href), true));
addEventListener('hashchange', () => {
  const url = new URL(location.href);
  if (keyOf(url) === keyOf(activeURL)) activeURL = url;
});
document.addEventListener('bks:research-change', () => {
  for (const [key, page] of views) {
    if (page !== active && page.view.dataset.page) views.delete(key);
  }
});
const updateHeaderHeight = () => document.documentElement.style.setProperty('--bks-header-height', shell.offsetHeight + 'px');
new ResizeObserver(updateHeaderHeight).observe(shell);
updateHeaderHeight();
selectTabs(activeURL);
