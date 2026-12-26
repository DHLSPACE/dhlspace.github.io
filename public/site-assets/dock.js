// All managed pages use the same two controls, including dynamically filtered lists.
const dock = document.querySelector('.station-dock');
const viewport = document.scrollingElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const topButton = dock.querySelector('[data-edge="top"]');
const bottomButton = dock.querySelector('[data-edge="bottom"]');
const limit = () => Math.max(0, viewport.scrollHeight - viewport.clientHeight);
let pending;
function update() {
  pending = false;
  const range = limit();
  const long = range > Math.max(360, viewport.clientHeight * .8);
  dock.hidden = !long;
  topButton.disabled = viewport.scrollTop <= 4;
  bottomButton.disabled = viewport.scrollTop >= range - 4;
}
function queue() {
  if (!pending) pending = requestAnimationFrame(update);
}
for (const button of [topButton,bottomButton]) {
  button.addEventListener('click', () => {
    window.scrollTo({top:button === topButton ? 0 : limit(),behavior:reduced.matches ? 'instant' : 'smooth'});
  });
}
window.addEventListener('scroll',queue,{passive:true});
window.addEventListener('resize',queue);
window.addEventListener('pageshow',queue);
document.addEventListener('toggle',queue,true);
if ('ResizeObserver' in window) {
  const observer = new ResizeObserver(queue);
  observer.observe(document.body);
  observer.observe(document.documentElement);
}
update();
