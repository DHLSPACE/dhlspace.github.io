(() => {
  const key = 'bks-theme-v1';
  const colors = { black: '#090909', white: '#ffffff', gray: '#262626', gradient: '#101010' };
  const choices = [...Object.keys(colors), 'system'];
  const system = window.matchMedia('(prefers-color-scheme: light)');
  let mode = 'black';
  try {
    const saved = localStorage.getItem(key);
    if (choices.includes(saved)) mode = saved;
  } catch {}
  function apply() {
    const theme = mode === 'system' ? (system.matches ? 'white' : 'black') : mode;
    document.documentElement.dataset.bksTheme = theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', colors[theme]);
    document.querySelectorAll('[data-bks-theme-control]').forEach((control) => {control.value = mode;});
  }
  apply();
  system.addEventListener?.('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelectorAll('[data-bks-theme-control]').forEach((control) =>
      control.addEventListener('change', () => {
        mode = choices.includes(control.value) ? control.value : 'black';
        try {localStorage.setItem(key, mode);} catch {}
        apply();
      }));
  });
})();
