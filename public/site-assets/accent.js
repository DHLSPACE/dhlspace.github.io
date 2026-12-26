// Run in the head so a saved accent is applied before the first paint.
(() => {
  const key = 'station-accent-v1';
  const choices = new Map([
    ['blue', '雾蓝'], ['teal', '松石'], ['amber', '琥珀'],
    ['coral', '珊瑚'], ['silver', '银灰'], ['violet', '紫藤'],
  ]);
  const root = document.documentElement;
  let picker;
  function apply(value) {
    const accent = choices.has(value) ? value : 'blue';
    root.dataset.accent = accent;
    if (!picker) return;
    picker.querySelector('summary').setAttribute('aria-label', '强调色，当前为' + choices.get(accent));
    for (const button of picker.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.accent === accent));
    }
  }
  function restore() {
    try { apply(localStorage.getItem(key)); } catch { apply(root.dataset.accent); }
  }
  restore();
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) restore();
  });
  document.addEventListener('DOMContentLoaded', () => {
    picker = document.querySelector('.accent-picker');
    if (!picker) return;
    const trigger = picker.querySelector('summary');
    const list = picker.querySelector('[role=group]');
    function close() {
      picker.open = false;
      trigger.focus({preventScroll:true});
    }
    for (const [id, label] of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.accent = id;
      button.textContent = label;
      button.addEventListener('click', () => {
        apply(id);
        try { localStorage.setItem(key, id); } catch {}
        close();
      });
      list.append(button);
    }
    apply(root.dataset.accent);
    picker.hidden = false;
    picker.addEventListener('keydown', event => {
      if (event.key === 'Escape' && picker.open) close();
    });
    function dismiss(event) {
      if (picker.open && !picker.contains(event.target)) picker.open = false;
    }
    document.addEventListener('click', dismiss);
    document.addEventListener('focusin', dismiss);
  });
})();
