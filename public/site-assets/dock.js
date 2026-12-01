const dock = document.querySelector('.station-dock');
const topControl = dock.querySelector('[data-edge="top"]');
const bottomControl = dock.querySelector('[data-edge="bottom"]');
const viewport = document.scrollingElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function limits() {
  return Math.max(0, viewport.scrollHeight - viewport.clientHeight);
}

function update() {
  const bottom = limits();
  const longPage = bottom > Math.max(480, viewport.clientHeight * 1.25);
  for (const button of [topControl, bottomControl]) button.hidden = !longPage;
  topControl.setAttribute('aria-disabled', String(viewport.scrollTop <= 4));
  bottomControl.setAttribute('aria-disabled', String(viewport.scrollTop >= bottom - 4));
}

for (const button of [topControl, bottomControl]) {
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    window.scrollTo({
      top: button.dataset.edge === 'top' ? 0 : limits(),
      behavior: reducedMotion.matches ? 'instant' : 'smooth',
    });
  });
}

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    update();
  });
}

window.addEventListener('scroll', schedule, { passive: true });
window.addEventListener('resize', schedule);
new ResizeObserver(schedule).observe(document.body);
update();
