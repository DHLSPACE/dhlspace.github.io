const field = document.querySelector('#particle-field');
const hero = field.closest('.station-hero');
const canvas = document.querySelector('#particles');
const motionButton = document.querySelector('#particle-motion');
const status = document.querySelector('#particle-status');
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const context = canvas.getContext('2d');

const pointer = { x: 0, y: 0, active: false };
let points;
let width = 0;
let height = 0;
let scale = 1;
let yaw = 0;
let pitch = 0;
let frame = 0;
let previous = 0;
let settleUntil = 0;
let paused = preference.matches;

const shadeCount = 32;
const shades = Array.from({ length: shadeCount }, (_, shade) => {
  const t = shade / (shadeCount - 1);
  return `rgba(${Math.round(187 + 65 * t)},${Math.round(158 + 90 * t)},255,${.07 + .91 * t})`;
});

function bump(x, y, cx, cy, rx, ry) {
  return Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
}

// Five bytes per sample, derived from the marble study at 37484d9.
// Coordinates are little-endian, in 1/32 image pixels, followed by light intensity.
function decode(buffer) {
  if (!buffer.byteLength || buffer.byteLength % 5) throw new Error('Invalid marble samples');
  const data = new DataView(buffer);
  const buckets = Array.from({ length: shadeCount }, () => []);
  for (let offset = 0; offset < data.byteLength; offset += 5) {
    const x = data.getUint16(offset, true) / 32;
    const y = data.getUint16(offset + 2, true) / 32;
    const light = data.getUint8(offset + 4) / 255;
    const shade = Math.round(Math.min(1, light * 1.2) * (shadeCount - 1));
    const head = 1 - Math.max(0, Math.min(1, (y - 265) / 65));
    const curve = Math.sqrt(Math.max(0, 1 - ((x - 169) / (105 + 64 * (1 - head))) ** 2));
    const relief = 16 * bump(x, y, 177, 176, 16, 34) + 9 * bump(x, y, 177, 228, 55, 42);
    const shoulders = 32 * bump(x, y, 165, 319, 80, 59);
    buckets[shade].push({
      x: x - 168,
      y: y - 236,
      z: curve * (26 + head * 38) + relief - shoulders - 28 + light * 6,
      size: .62 + light * .58,
      dx: 0, dy: 0, vx: 0, vy: 0,
    });
  }
  return buckets;
}

function paint(dt = 0) {
  if (!points || !width || !height) return;
  context.clearRect(0, 0, width, height);

  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const centerX = width * .5, centerY = height * .54;
  const radius = Math.min(width * .22, 130);
  const radiusSquared = radius * radius;
  const damping = Math.pow(.86, dt);

  for (let shade = 0; shade < points.length; shade++) {
    context.fillStyle = shades[shade];
    for (const p of points[shade]) {
      const x = p.x * cy + p.z * sy;
      const depth = p.z * cy - p.x * sy;
      const y = p.y * cx - depth * sx;
      const z = p.y * sx + depth * cx;
      const perspective = 670 / (670 - z);
      const px = centerX + x * scale * perspective;
      const py = centerY + y * scale * perspective;

      if (dt) {
        if (pointer.active) {
          const dx = px + p.dx - pointer.x;
          const dy = py + p.dy - pointer.y;
          const distanceSquared = dx * dx + dy * dy;
          if (distanceSquared < radiusSquared && distanceSquared > .001) {
            const distance = Math.sqrt(distanceSquared);
            const force = (1 - distance / radius) ** 2 * 2.7 * dt / distance;
            p.vx += dx * force;
            p.vy += dy * force;
          }
        }
        p.vx = (p.vx - p.dx * .054 * dt) * damping;
        p.vy = (p.vy - p.dy * .054 * dt) * damping;
        p.dx += p.vx * dt;
        p.dy += p.vy * dt;
      }

      const size = p.size * Math.min(1.75, scale) * perspective;
      context.fillRect(px + p.dx - size / 2, py + p.dy - size / 2, size, size);
    }
  }
}

function turn(time) {
  frame = 0;
  if (paused || document.hidden) return;
  const dt = previous ? Math.max(.25, Math.min((time - previous) / 16.67, 1.8)) : 1;
  const smoothing = 1 - Math.pow(.88, dt);
  const targetYaw = pointer.active ? (pointer.x / width - .5) * .66 : 0;
  const targetPitch = pointer.active ? -(pointer.y / height - .5) * .41 : 0;
  yaw += (targetYaw - yaw) * smoothing;
  pitch += (targetPitch - pitch) * smoothing;
  paint(dt);
  previous = time;

  if (pointer.active || time < settleUntil) schedule();
  else reset();
}

function schedule() {
  if (points && !frame && !paused && !document.hidden) frame = requestAnimationFrame(turn);
}

function reset() {
  cancelAnimationFrame(frame);
  frame = previous = yaw = pitch = 0;
  if (!points) return;
  for (const group of points) {
    for (const p of group) p.dx = p.dy = p.vx = p.vy = 0;
  }
  paint();
}

function resize() {
  const box = canvas.getBoundingClientRect();
  width = box.width;
  height = box.height;
  scale = Math.max(.1, Math.min(width * .93 / 336, height * .83 / 408));
  const pixelRatio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  paint();
}

function track(event) {
  const box = canvas.getBoundingClientRect();
  pointer.x = event.clientX - box.left;
  pointer.y = event.clientY - box.top;
  pointer.active = true;
  schedule();
}

function release() {
  pointer.active = false;
  settleUntil = performance.now() + 1250;
  schedule();
}

function updateMotion() {
  hero.dataset.motion = paused ? 'paused' : 'running';
  motionButton.textContent = paused ? '启用动态' : '暂停动态';
  motionButton.setAttribute('aria-pressed', String(!paused));
  if (paused) {
    pointer.active = false;
    reset();
  }
}

async function start() {
  if (!context) throw new Error('Canvas unavailable');
  const response = await fetch(new URL('./marble.bin?v=2', import.meta.url));
  if (!response.ok) throw new Error('Marble samples unavailable');
  const buffer = await response.arrayBuffer();
  points = decode(buffer);

  new ResizeObserver(resize).observe(field);

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || event.buttons || canvas.hasPointerCapture(event.pointerId)) track(event);
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') canvas.setPointerCapture(event.pointerId);
    track(event);
  });
  canvas.addEventListener('pointerleave', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'mouse') release();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pointer.active = false;
      reset();
    }
  });
}

motionButton.hidden = false;
updateMotion();
motionButton.addEventListener('click', () => {
  paused = !paused;
  updateMotion();
});
preference.addEventListener('change', (event) => {
  paused = event.matches;
  updateMotion();
});
new IntersectionObserver(([entry]) => {
  hero.toggleAttribute('data-visible', entry.isIntersecting);
  if (!entry.isIntersecting) {
    pointer.active = false;
    reset();
  }
}).observe(hero);

start().catch(() => {
  status.hidden = false;
  status.textContent = '粒子图暂时无法加载。';
});
