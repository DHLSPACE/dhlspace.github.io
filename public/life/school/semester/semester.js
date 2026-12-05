const section = document.querySelector("[data-semester]");
const sectionKey = section.dataset.semester;
const titleField = section.dataset.title;
const base = "/life/school/semester/";
const catalog = globalThis.semesterRecords;
const rows = catalog[sectionKey];
const list = section.querySelector("[data-results]");
const pages = section.querySelector("[data-pages]");
const count = section.querySelector("[data-count]");
const search = section.querySelector("[data-search]");
const size = section.querySelector("[data-size]");
const fieldsBySection = {
  disciplines: ["收录状态"],
  directions: ["门类"],
  programs: ["方向", "地区", "层次"],
  courses: ["方向", "地区", "获取方式"],
  books: ["方向", "地区", "采用性质"],
  practice: ["方向", "地区", "类型"],
  queue: ["门类", "优先级", "收录状态"],
};
const fields = fieldsBySection[sectionKey];
const filters = [...section.querySelectorAll("[data-filter]")].slice(0, fields.length);
const heading = document.getElementById("section-title");
const linkedFields = { "项目ID": "programs", "课程ID": "courses" };
const params = ["field", "group", "type"];

function element(tag, className = "", value = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
}

function recordLink(target, term, label) {
  const link = element("a", "", label);
  const query = new URLSearchParams({ q: term });
  link.href = base + target + "/?" + query;
  return link;
}

function recordCard(row, open) {
  const wrapper = element("details", "semester-record");
  wrapper.open = open;
  const summary = element("summary");
  summary.append(element("strong", "", row[titleField]));
  const metadata = [row["学校"], row["方向"], row["地区"], row["届别或版本"], row["采用性质"], row["收录状态"]]
    .filter((value) => value && value !== row[titleField]);
  if (metadata.length) summary.append(element("span", "semester-meta", metadata.join(" · ")));
  wrapper.append(summary);
  const info = element("dl");
  for (const [field, value] of Object.entries(row)) {
    if (!value || field === titleField) continue;
    const detail = element("dd");
    if (field === "官方来源" || field === "在线资源") {
      const link = element("a", "", field === "官方来源" ? "打开原始证据 ↗" : "打开公开资源 ↗");
      link.href = value;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      detail.append(link);
    } else if (linkedFields[field]) {
      detail.append(recordLink(linkedFields[field], value, value));
    } else {
      detail.textContent = value;
    }
    info.append(element("dt", "", field), detail);
  }
  wrapper.append(info);
  const related = element("div", "semester-related");
  if (sectionKey === "directions") {
    for (const [key, label] of [["programs", "培养方案"], ["courses", "课程"], ["books", "教材"], ["practice", "实习与实践"]]) {
      related.append(recordLink(key, row["方向"], label));
    }
  }
  if (sectionKey === "programs") {
    if (catalog.courses.some((course) => course["项目ID"] === row.ID)) related.append(recordLink("courses", row.ID, "查看本项目课程"));
    if (catalog.practice.some((practice) => practice["项目ID"] === row.ID)) related.append(recordLink("practice", row.ID, "查看本项目实践"));
  }
  if (sectionKey === "courses" && catalog.books.some((book) => book["课程ID"] === row.ID)) {
    related.append(recordLink("books", row.ID, "查看本课程教材"));
  }
  if (related.childElementCount) wrapper.append(related);
  return wrapper;
}

function urlFor(page) {
  const url = new URL(location.href);
  const values = { q: search.value.trim(), size: size.value === "8" ? "" : size.value, page: page === 1 ? "" : page };
  filters.forEach((select, i) => { values[params[i]] = select.value; });
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  return url;
}

function setUrl(page, replace) {
  const url = urlFor(page);
  if (url.href !== location.href) history[replace ? "replaceState" : "pushState"](null, "", url);
}

function pagination(page, total) {
  pages.replaceChildren();
  if (total <= 1) return;
  const candidates = new Set([1, total]);
  for (let n = Math.max(1, page - 2); n <= Math.min(total, page + 2); n++) candidates.add(n);
  function link(label, target, name = "") {
    if (target < 1 || target > total) return;
    const node = element("a", "", label);
    node.href = urlFor(target);
    node.dataset.page = target;
    if (name) node.setAttribute("aria-label", name);
    if (!name && target === page) node.setAttribute("aria-current", "page");
    pages.append(node);
  }
  link("上一页", page - 1, "上一页");
  let previous = 0;
  for (const n of [...candidates].sort((a, b) => a - b)) {
    if (n > previous + 1) pages.append(element("span", "", "…"));
    link(String(n), n);
    previous = n;
  }
  link("下一页", page + 1, "下一页");
}

function render(requestedPage) {
  const term = search.value.trim().toLocaleLowerCase();
  const words = term.split(/\s+/).filter(Boolean);
  const matches = rows.filter((row) => {
    const searchable = Object.values(row).join(" ").toLocaleLowerCase();
    return words.every((word) => searchable.includes(word)) &&
      fields.every((field, i) => !filters[i].value || row[field] === filters[i].value);
  });
  const pageSize = Number(size.value);
  const total = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(Math.max(1, requestedPage), total);
  const start = (page - 1) * pageSize;
  const visible = matches.slice(start, start + pageSize);
  list.replaceChildren(...visible.map((row) =>
    recordCard(row, matches.length === 1 || row.ID.toLocaleLowerCase() === term)));
  count.textContent = matches.length ? `共 ${matches.length} 条 · 第 ${page} / ${total} 页` : "没有匹配的记录";
  pagination(page, total);
  return page;
}

function restore() {
  const query = new URLSearchParams(location.search);
  search.value = query.get("q") ?? "";
  const requestedSize = query.get("size");
  size.value = ["8", "16", "32"].includes(requestedSize) ? requestedSize : "8";
  filters.forEach((select, i) => {
    const value = query.get(params[i]);
    select.value = [...select.options].some((option) => option.value === value) ? value : "";
  });
  const raw = query.get("page");
  const page = raw && /^\d+$/.test(raw) ? Number(raw) : 1;
  render(page);
}

for (const [i, select] of filters.entries()) {
  const field = fields[i];
  const values = [...new Set(rows.map((row) => row[field]).filter(Boolean))];
  select.parentElement.hidden = false;
  select.previousElementSibling.textContent = field;
  select.append(new Option("全部", ""), ...values.map((value) => new Option(value, value)));
}
section.querySelector(".semester-filters").hidden = false;
search.addEventListener("input", () => setUrl(render(1), true));
for (const control of [...filters, size]) control.addEventListener("change", () => setUrl(render(1), false));
pages.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-page]");
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  setUrl(render(Number(link.dataset.page)), false);
  heading.focus();
  heading.scrollIntoView({ block: "start" });
});
window.addEventListener("popstate", restore);
restore();
