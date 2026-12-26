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
let shades;
// This palette is also used by the orbit and folder icons. Repaint even if paused.
function recolor() {
  const style = getComputedStyle(field);
  const hex = style.getPropertyValue('--tone').trim();
  const base = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#a4cefa';
  const rgb = base.slice(1).match(/../g).map(pair => parseInt(pair,16));
  const light = document.documentElement.dataset.bksTheme === 'white';
  shades = Array.from({length:shadeCount}, (_, shade) => {
    const t = shade / (shadeCount - 1);
    const channels = rgb.map(c => Math.round(c + ((light ? 8 : 255) - c) * t));
    return `rgba(${channels.join(',')},${.12 + 1.10 * t})`;
  });
  paint();
}
recolor();
new MutationObserver(recolor).observe(document.documentElement, {
  attributeFilter:['data-accent','data-bks-theme']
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
      size: .78 + light * .78,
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
  scale = Math.max(.1, Math.min(width / (matchMedia('(max-width:760px)').matches ? 620 : 812), height / 485));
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
  motionButton.hidden = false;
  mountFibers();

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
  motionButton.hidden = true;
  hero.dataset.failed = '';
  status.hidden = false;
  status.textContent = '粒子图暂时无法加载。';
});

// Paint the rear and front halves on different sides of the point cloud.
// A soft mask keeps the return path from showing through the porous face.
function mountFibers() {
  const ns = 'http://www.w3.org/2000/svg';
  function node(tag, attrs, parent) {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    parent.append(el);
    return el;
  }
  for (const back of [true, false]) {
    const svg = node('svg', {viewBox:'-410 -245 820 490', class:'orbit', 'aria-hidden':'true'},field);
    if (back) field.insertBefore(svg, canvas);
    const defs = node('defs',{},svg);
    const id = back ? 'far' : 'near';
    const gradient = node('linearGradient',{id},defs);
    ['ray','tint','glint','tint','ray'].forEach((name,i) =>
      node('stop',{offset:i/4,class:name},gradient));
    const layer = node('g', {fill:'none','stroke-linecap':'round'},svg);
    if (back) {
      const fade = node('linearGradient',{id:'veil'},defs);
      for(const [offset,color] of [[0,'white'],[.31,'white'],[.41,'black'],[.59,'black'],[.69,'white'],[1,'white']])
        node('stop',{offset,'stop-color':color},fade);
      const mask = node('mask',{id:'depth',maskUnits:'userSpaceOnUse',x:-410,y:-245,width:820,height:490},defs);
      node('rect',{x:-410,y:-245,width:820,height:490,fill:'url(#veil)'},mask);
      layer.setAttribute('mask','url(#depth)');
    }
    for (const [rx,ry,tilt,cy,count] of [[350,74,-14,42,7],[303,49,11,75,4]]) {
      for (let i=0;i<count;i++) {
        const offset = i - (count-1)/2;
        const x=rx+offset*7, y=ry+offset*1.8;
        const attrs = {
          transform:'translate(0 '+(cy+offset*2)+') rotate('+(tilt+offset*1.2)+')',
          d:back ? 'M '+(-x)+' 0 A '+x+' '+y+' 0 0 1 '+x+' 0' :
                    'M '+x+' 0 A '+x+' '+y+' 0 0 1 '+(-x)+' 0',
          stroke:'url(#'+id+')',pathLength:1000,
        };
        const bright = i===Math.floor(count/2);
        const alpha = (back ? .48 : 1)*(count===7?1:.65);
        if(bright) node('path',{...attrs,'stroke-width':7,opacity:.12*alpha,class:'fiber-glow'},layer);
        node('path',{...attrs,'stroke-width':bright?1.45:.75,opacity:(bright ? .8 : .36)*alpha},layer);
        if (bright || i===0 || i===count-1) {
          const speed=count===7?8:12;
          const path=node('path',{...attrs,'stroke-width':bright?2.1:1.3,
            'stroke-dasharray':bright?'2 6 47 1945':'2 12 14 1972',opacity:alpha,class:'fiber-pulse'},layer);
          path.style.animationDuration=speed+'s';
          path.style.animationDelay=-(i*.63+(back?0:speed/2))+'s';
        }
      }
    }
  }
}
