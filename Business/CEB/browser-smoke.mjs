import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [devtools, origin, evidence] = process.argv.slice(2);
if (!devtools || !origin || !evidence) {
  throw new Error('Usage: node Business/CEB/browser-smoke.mjs <Chrome debug port> <preview origin> <screenshots directory>');
}
const api = 'http://127.0.0.1:' + devtools;
const response = await fetch(api + '/json/new?about:blank', { method: 'PUT' });
assert.ok(response.ok);
const target = await response.json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
const pending = new Map();
const errors = [];
const failed = [];
let command = 0;
socket.addEventListener('message', (event) => {
  const value = JSON.parse(event.data);
  if (value.id) {
    const handler = pending.get(value.id);
    pending.delete(value.id);
    handler?.(value);
  } else if (value.method === 'Runtime.exceptionThrown') {
    errors.push(value.params.exceptionDetails.exception?.description || value.params.exceptionDetails.text);
  } else if (value.method === 'Runtime.consoleAPICalled' && value.params.type === 'error') {
    errors.push(value.params.args.map(({ value, description }) => value ?? description).join(' '));
  } else if (value.method === 'Network.responseReceived' && value.params.response.status >= 400) {
    failed.push([value.params.response.status, value.params.response.url]);
  }
});
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++command;
    const deadline = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 12000);
    pending.set(id, (value) => {
      clearTimeout(deadline);
      if (value.error) reject(new Error(method + ': ' + value.error.message));
      else resolve(value.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function js(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || expression);
  return result.result.value;
}

async function until(expression) {
  for (let i = 0; i < 80; i += 1) {
    if (await js(expression)) return;
    await delay(100);
  }
  throw new Error('Timed out: ' + expression + '\n' + await js('document.body.innerText.slice(0, 1400)'));
}

const quoted = JSON.stringify;
const get = (sel) => `document.querySelector(${quoted(sel)})`;
const click = (sel) => js(`${get(sel)}.click()`);
const text = (sel) => js(`${get(sel)}?.textContent`);
const active = (sel) => js(`document.activeElement === ${get(sel)}`);
const change = (sel, value) => js(`(() => {
  const input = ${get(sel)};
  input.value = ${quoted(value)};
  input.dispatchEvent(new Event('change', { bubbles: true }));
})()`);

async function typeSearch(value) {
  await js(`document.querySelector('#query').value = ${quoted(value)};
    document.querySelector('#search').requestSubmit();`);
}

async function goto(url, ready = 'document.querySelector("#query") && !document.querySelector("#search").hidden') {
  const targetUrl = new URL(url).href;
  await send('Page.navigate', { url: targetUrl });
  await until(`location.href === ${quoted(targetUrl)} && (${ready})`);
}

async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await until(`innerWidth === ${width} && innerHeight === ${height}`);
}

async function noOverflow() {
  assert.ok(await js('document.documentElement.scrollWidth <= innerWidth + 1'));
}

async function screenshot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(join(evidence, name + '.png'), Buffer.from(result.data, 'base64'));
}

async function key(key, code, vk, modifiers = 0) {
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers });
}

const page = origin + '/cii/';
const prefixServer = createServer(async (request, result) => {
  const root = '/example-project/';
  const path = new URL(request.url, origin).pathname;
  if (!path.startsWith(root)) return result.writeHead(404).end();
  const upstream = await fetch(origin + '/' + path.slice(root.length));
  result.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream' });
  result.end(Buffer.from(await upstream.arrayBuffer()));
});

try {
  for (const method of ['Page.enable', 'Runtime.enable', 'Network.enable']) await send(method);
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await viewport(1440, 900);
  await goto(page);
  await noOverflow();
  assert.match(await text('#release'), /v0.3/);
  assert.equal(await text('.stats strong'), '366');
  assert.equal(await js('document.fonts.check("400 16px Inter")'), true);
  await screenshot('1440-overview');

  await typeSearch('Scientific Design');
  await click('[data-record="scientific-design"] h3 a');
  await until('document.querySelector("#detail-title")?.textContent.includes("科学设计公司")');
  assert.equal(await active('#detail-title'), true);
  assert.ok(await js('document.querySelectorAll("#detail-body .claim").length >= 2'));
  await screenshot('1440-evidence');
  await key('Escape', 'Escape', 27);
  assert.equal(await js('document.querySelector("#detail").open'), false);
  assert.equal(await active('[data-record="scientific-design"] h3 a'), true);
  await typeSearch('Alfred Saffer');
  await click('[data-record="alfred-salter"] h3 a');
  assert.match(await text('#detail-body'), /inventor metadata; ch\. 7 pp\. 97–99/);
  assert.match(await text('#detail-body'), /Alfred Saffer/);
  const legacy = await js('location.href');
  await send('Page.reload');
  await until('document.querySelector("#detail-title")?.textContent.includes("萨弗")');
  assert.equal(await js('location.href'), legacy);
  console.log('PASS desktop navigation, exact and bilingual search, multiple locators, focus restoration and refresh');

  await goto(page + '?view=library');
  await typeSearch('US2833816A');
  await click('[data-record="PAT06"] h3 a');
  assert.match(await text('#detail-body'), /优先权日.*US2833816A|US2833816A.*优先权日/s);
  await goto(page + '?view=plants');
  await typeSearch('裕龙');
  await click('[data-record="PL12"] h3 a');
  assert.match(await text('#detail-body'), /1020000/);
  assert.match(await text('#detail-body'), /开车时间待核／未知/);
  assert.match(await text('#detail-body'), /2022-04-08/);
  await click('#detail-body a[href*="id=S95"]');
  assert.match(await text('#detail-body'), /网页发布4月8日；正文4月6日，未见正式签署日/);
  assert.ok(await js('document.querySelector("#detail-body a[target=_blank]").href.startsWith("https://")'));
  await goto(page + '?view=library&id=S73');
  assert.match(await text('#detail-body'), /继承/);
  await goto(page + '?view=cases&id=CS02');
  for (const label of ['史料摘要', '工程问题', '组织与商业', '来源定位', '研究问题', '相关实体']) {
    assert.ok((await text('#detail-body')).includes(label));
  }
  console.log('PASS PTA patent, PL12 dates and capacity basis, S95 source scope, inherited book evidence');

  await viewport(768, 1024);
  await goto(page + '?view=timeline');
  await change('input[name="from"]', '1958');
  await change('input[name="to"]', '1958');
  assert.equal(await js('new URLSearchParams(location.search).get("to")'), '1958');
  await goto(page + '?view=timeline&from=1958&to=1958');
  assert.equal(await text('[data-record="TX01"] .record-date'), '1958年');
  assert.equal(await js('document.querySelectorAll("[data-record=TX01]").length'), 1);
  assert.equal(await js('document.querySelectorAll("[data-record=EV107]").length'), 0);
  await screenshot('768-timeline');
  await click('[data-record="TX01"] h3 a');
  assert.match(await text('#detail-body'), /E012.*E107|E107.*E012/s);
  assert.equal(await js('document.querySelector("#detail").matches(":modal")'), true);
  await goto(page + '?view=timeline&id=TX06');
  assert.match(await text('#detail-body'), /130000000.*announced valuation of 50% JV equity stake/s);
  assert.match(await text('#detail-body'), /not final net proceeds/);
  assert.match(await text('#detail-body'), /E019.*E020|E020.*E019/s);
  await noOverflow();
  console.log('PASS tablet timeline, 1958 precision, TX01 and TX06 grouped narratives');

  await viewport(1440, 900);
  await goto(page + '?view=graph');
  await until('document.querySelector(".graph-frame svg")');
  assert.doesNotMatch(await text('#results'), /\bnull\b/);
  assert.equal(await js('document.querySelectorAll(".edge-line.candidate,.edge-line.navigation,.edge-line.taxonomy").length'), 0);
  await js('[...document.querySelectorAll(".cii-check")].find(e => e.textContent.includes("候选")).querySelector("input").click()');
  await until('document.querySelector(".edge-line.candidate")');
  await js('[...document.querySelectorAll(".cii-check")].find(e => e.textContent.includes("候选")).querySelector("input").click()');
  await until('document.querySelector(".graph-frame") && !document.querySelector(".edge-line.candidate")');
  const shown = await js('document.querySelectorAll(".graph-node").length');
  assert.ok(shown > 1 && shown <= 32);
  await js('document.querySelector(".graph-frame svg").scrollIntoView({block:"center"})');
  await screenshot('1440-graph');
  await click('button[aria-label="放大图谱"]');
  const transform = await js('document.querySelector(".graph-frame svg > g").getAttribute("transform")');
  assert.match(transform, /scale\(1.25\)/);
  await js('document.querySelector(".graph-frame svg").scrollIntoView({block:"center"})');
  const point = await js(`(() => {
    const box = document.querySelector(".graph-node.focal circle").getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x + 30, y: point.y + 12, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x + 30, y: point.y + 12, button: 'left', clickCount: 1 });
  assert.notEqual(await js('document.querySelector(".graph-node.focal").getAttribute("transform")'), 'translate(480 265)');
  await click('table a[href*="edge="]');
  await until('document.querySelector("#detail-kind")?.textContent === "关系证据"');
  assert.match(await text('#detail-body'), /日期口径/);
  await goto(page + '?view=graph&nav=1&focus=PL12');
  await until('document.querySelector(".edge-line.navigation")');
  assert.ok(await js('document.querySelector("[data-node=PL12].focal")'));
  await goto(page + '?view=graph&extent=all&dates=unknown&hops=2');
  await until('document.querySelector(".graph-frame svg")');
  assert.equal(await js('document.querySelectorAll(".graph-node").length'), 32);
  assert.ok((await text('table')).includes('日期未知'));
  console.log('PASS graph loading, candidate toggle, zoom, drag, node limit, relationship evidence and separate navigation');

  await viewport(390, 844);
  await goto(page + '?view=plants&q=裕龙');
  await noOverflow();
  await click('[data-record="PL12"] h3 a');
  assert.equal(await js('document.querySelector("#detail").matches(":modal")'), true);
  await noOverflow();
  await screenshot('390-project-detail');
  await key('Escape', 'Escape', 27);
  assert.equal(await js('document.querySelector("#detail").open'), false);
  await change('[data-bks-theme-control]', 'white');
  assert.equal(await js('document.documentElement.dataset.bksTheme'), 'white');
  await goto(page + '?view=audit&audit=conflicts');
  assert.match(await text('.records'), /来源冲突/);
  await noOverflow();
  await screenshot('390-audit-light');
  await typeSearch('unfindable-CEE-0123');
  assert.match(await text('#results'), /没有符合条件/);
  await goto(page + '?view=organizations');
  assert.equal(await js('document.querySelectorAll(".record").length'), 24);
  await click('.pagination a');
  assert.equal(await js('new URLSearchParams(location.search).get("page")'), '2');
  await noOverflow();
  console.log('PASS mobile full-screen detail, Escape, alternate theme, conflict audit, empty search and no page overflow');

  await new Promise((resolve) => prefixServer.listen(0, '127.0.0.1', resolve));
  const prefixed = `http://127.0.0.1:${prefixServer.address().port}/example-project/cii/`;
  await goto(prefixed + '?view=library&id=S95');
  assert.match(await text('#detail-title'), /Shandong Yulong/);
  const station = await js('document.querySelector(".station-brand").href');
  assert.ok(station.endsWith('/example-project/'));
  await send('Page.reload');
  await until('document.querySelector("#detail-title")?.textContent.includes("Shandong Yulong")');
  await noOverflow();
  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  console.log('PASS GitHub project-subpath simulation, relative assets, deep-link refresh, no application console or HTTP errors');

  await send('Network.setBlockedURLs', { urls: ['*://127.0.0.1:*/cii/data/catalog.json'] });
  await goto(page, 'document.querySelector("#results [role=alert]")');
  assert.match(await text('#results'), /数据载入失败/);
  await send('Network.setBlockedURLs', { urls: [] });
  await click('#results button');
  await until('document.querySelector(".stats")');
  console.log('PASS intentional data load failure displays retry and recovers');
} finally {
  if (prefixServer.listening) prefixServer.close();
  socket.close();
  await fetch(api + '/json/close/' + target.id).catch(() => {});
}
