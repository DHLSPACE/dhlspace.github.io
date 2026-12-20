(() => {
  const boxes = [...document.querySelectorAll('#check input')];
  if (!boxes.length) return;
  const key = 'cedc.2027.review.v1';
  const button = document.querySelector('#check button');
  const fallback = () => document.querySelector('#notice').textContent = '浏览器存储不可用，请在关闭页面前导出清单。';
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    boxes.forEach(box => box.checked = saved.includes(box.value));
  } catch { fallback(); }
  function refresh() {
    const done = boxes.filter(box => box.checked).map(box => box.value);
    document.querySelector('progress').value = done.length;
    document.querySelector('output').textContent = done.length + ' / ' + boxes.length;
    try { localStorage.setItem(key, JSON.stringify(done)); } catch { fallback(); }
  }
  boxes.forEach(box => box.addEventListener('change',refresh));
  refresh();
  button.hidden = false;
  button.onclick = () => {
    const lines = boxes.map(box => '- [' + (box.checked ? 'x' : ' ') + '] ' + box.parentElement.textContent);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['# CEDC 2027 · 备赛清单\n\n' + lines.join('\n')],{type:'text/markdown;charset=utf-8'}));
    link.download = 'cedc-2027-progress.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  };
})();
