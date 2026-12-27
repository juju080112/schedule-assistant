/* 系统启动图 → 玻璃底栏。只有 Android 首次创建主界面时会调用 prepare / play。 */
(() => {
  'use strict';
  const mix = (a, b, f) => a + (b - a) * f;
  const progress = (t, start, end) => Math.min(1, Math.max(0, (t - start) / (end - start)));
  function ease(t, start, end) {
    const u = progress(t, start, end);
    return u * u * (3 - 2 * u);
  }
  function fall(t, start, end) {
    const u = progress(t, start, end);
    return u * u * (2.2 - 1.2 * u); // 抵达时保留向下速度
  }
  function spring(t) {
    if (t <= 0) return 0;
    return Math.sin(t * Math.PI / 86) * Math.exp(-t / 103) * (1 - ease(t, 211, 320));
  }
  function box(el) {
    const { left, top, width: w, height: h } = el.getBoundingClientRect();
    return { x: left + w / 2, y: top + h / 2, w, h };
  }

  // 与 tools/render-icon.js 的 1024px 母版共用几何。中轴线曲率连续降到零，
  // 两端始终是同一半径的圆头，不缩放或裁切一张静态图标。
  function makeArc(unit, bar, scale) {
    const sweep = 295 * Math.PI / 180;
    const radius = 258 * unit, thickness = 124 * unit;
    const canvas = document.createElement('canvas');
    const density = Math.min(devicePixelRatio, 2.5);
    const width = Math.ceil(Math.max(radius * sweep + thickness, bar.w * scale) + 80);
    const height = Math.ceil(2 * radius + thickness + 126);
    canvas.className = 'launch-arc';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.ceil(width * density);
    canvas.height = Math.ceil(height * density);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(density, density);
    ctx.lineCap = 'round';
    const anchor = height - 75;

    function draw(x, y, open) {
      const angle = sweep * (1 - open);
      const length = mix(radius * sweep, (bar.w - bar.h) * scale, open * (2 - open));
      const h = mix(thickness, bar.h * scale, open);
      const edge = mix(thickness / 50 * 1.25, scale, open);
      canvas.style.transform = 'translate3d(' + (x - width/2) + 'px,' + (y - anchor) + 'px,0)';
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate(width / 2, anchor);
      const tilt = Math.PI / 8 * (1 - open);
      ctx.rotate(tilt);
      const line = new Path2D();
      const r = angle < .005 ? 0 : length / angle;
      if (!r) {
        line.moveTo(-length/2, 0);
        line.lineTo(length/2, 0);
      } else {
        line.arc(0, -r, r, Math.PI/2 + angle/2, Math.PI/2 - angle/2, true);
      }
      function stroke(inset, color) {
        ctx.lineWidth = h - 2 * inset * edge;
        ctx.strokeStyle = color;
        ctx.stroke(line);
      }
      const px = density * edge;
      ctx.shadowOffsetY = 5 * px;
      ctx.shadowBlur = 17 * px;
      ctx.shadowColor = '#18253339';
      stroke(1.5, '#fff');
      ctx.shadowOffsetY = 1.6 * px;
      ctx.shadowBlur = 4 * px;
      ctx.shadowColor = '#18253322';
      stroke(-.45, '#e1e6eb');
      ctx.shadowColor = 'transparent';
      stroke(0, '#c9d2de');
      stroke(.7, '#e3e8ee');
      stroke(1.75, '#c0ccd9');
      stroke(2.4, '#b6c4d4');
      stroke(2.95, '#c5cfdc');
      stroke(3.8, '#dbe2eb');
      stroke(4.65, '#edf2f7');
      // 光源方向与 glass.js 一致。弧身和两个半圆端头分别绕自己的圆心反光。
      if (ctx.createConicGradient) {
        const light = (cx, cy) => {
          const gradient = ctx.createConicGradient(.823 - tilt, cx, cy);
          for (let i = 0; i <= 16; i++) {
            const facing = Math.abs(Math.cos(i * Math.PI / 8));
            gradient.addColorStop(i/16, 'rgba(255,255,255,' + (.94 * facing ** 2.4) + ')');
          }
          return gradient;
        };
        ctx.lineCap = 'butt';
        stroke(0, r ? light(0, -r) : '#ffffff74');
        for (const sign of [-1, 1]) {
          const a = angle / 2, ex = sign * (r ? r * Math.sin(a) : length/2);
          const ey = r * (Math.cos(a) - 1);
          const from = sign * (-a - Math.PI/2);
          ctx.beginPath();
          ctx.arc(ex, ey, h/2, from, from + Math.PI);
          ctx.fillStyle = light(ex, ey);
          ctx.fill();
        }
        ctx.lineCap = 'round';
      }
      stroke(5.5, '#f9fbfe');
      stroke(6.2, '#fcfdff');
      ctx.restore();
    }
    return { canvas, draw };
  }

  function scene(x, y, unit) {
    const page = document.querySelector('.page.active');
    const nav = document.querySelector('.tabbar');
    const fab = document.querySelector('.add-fab');
    const plus = fab.querySelector('.icon');
    const bar = box(nav), dot = box(fab);
    if (!page || !plus || !bar.w || !dot.w || bar.y <= y) return null;
    const flat = Math.min(.72, 199 / bar.w);
    const arc = makeArc(unit, bar, flat);
    if (!arc) return null;
    const radius = 258 * unit;
    const startX = x - radius * Math.sin(Math.PI/8);
    const startY = y + radius * Math.cos(Math.PI/8);
    const barHit = 700, dotHit = 735;
    function move(el, dest, cx, cy, sx, sy) {
      el.style.transform = 'translate3d(' + (cx - dest.x) + 'px,' + (cy - dest.y) +
        'px,0) scale(' + sx + ',' + sy + ')';
    }

    function draw(t) {
      const open = ease(t, 0, 360);
      const grow = ease(t, 380, barHit);
      const scale = mix(flat, 1, grow);
      const bounce = spring(t - barHit);
      const bx = mix(startX, bar.x, ease(t, 25, barHit));
      const by = mix(startY, bar.y, fall(t, 235, barHit)) + bar.h * .23 * bounce;
      const handoff = ease(t, 347, 394);
      if (handoff < 1) {
        arc.draw(bx, by, open);
        arc.canvas.style.opacity = 1 - handoff;
      } else if (arc.canvas.isConnected) arc.canvas.remove();
      nav.style.opacity = handoff;
      move(nav, bar, bx, by, scale * (1 + .041 * bounce), scale * (1 - .225 * bounce));
      nav.style.setProperty('--launch-labels', ease(t, 534, 710));

      // 蓝圆从开口上方绕出，落后圆环 35ms 触底，先拉伸再压扁、回弹。
      const flight = fall(t, 300, dotHit);
      const dx = mix(x, dot.x, ease(t, 150, 710));
      const rebound = spring(t - dotHit);
      const dy = mix(y, dot.y, flight) - 7 * Math.sin(Math.PI * ease(t, 100, 450)) + dot.h * .28 * rebound;
      const size = mix(158 * unit / dot.w, 1, ease(t, 125, dotHit));
      const stretch = .085 * Math.sin(Math.PI * flight) - .30 * rebound;
      move(fab, dot, dx, dy, size * (1 - stretch * .65), size * (1 + stretch));
      const reveal = ease(t, 495, 717);
      plus.style.opacity = reveal;
      plus.style.transform = 'rotate(' + (reveal - 1) * 28 + 'deg) scale(' + (.38 + .62 * reveal) + ')';
      page.style.opacity = ease(t, 550, 850);
      if (t >= dotHit) document.body.classList.add('landed');
    }

    document.body.classList.add('launching');
    document.body.append(arc.canvas);
    function clear() {
      arc.canvas.remove();
      nav.style.removeProperty('--launch-labels');
      nav.style.opacity = nav.style.transform = fab.style.transform = '';
      plus.style.opacity = plus.style.transform = page.style.opacity = '';
      // 中途退出时先去掉位移，再恢复新建按钮平时的按压过渡。
      void fab.offsetWidth;
      document.body.classList.remove('launching', 'landed');
    }
    return { draw, clear };
  }

  let motion, raf, timer, resolve, done = false;
  const settled = new Promise(ok => { resolve = ok; });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function finish() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    for (const name of ['pagehide', 'resize', 'pointerdown', 'keydown', 'visibilitychange'])
      window.removeEventListener(name, finish, true);
    motion?.clear();
    motion = null;
    resolve();
  }

  function prepare(x, y, side, webWidth) {
    if (done || motion || document.hidden || reduced.matches || !(webWidth > 0 && side > 0)) return false;
    const css = Math.abs(webWidth / devicePixelRatio - innerWidth) < 1
      ? 1 / devicePixelRatio : innerWidth / webWidth;
    motion = scene(x * css, y * css, side * css / 1024);
    if (!motion) return false;
    for (const name of ['pagehide', 'resize', 'pointerdown', 'keydown', 'visibilitychange'])
      window.addEventListener(name, finish, true);
    timer = setTimeout(finish, 2400);
    motion.draw(0);
    return true;
  }

  function play() {
    if (!motion || raf) return;
    let start;
    function frame(now) {
      if (start === undefined) start = now;
      if (now - start >= 1055 || document.hidden || reduced.matches) return finish();
      motion.draw(now - start);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }

  window.launchMotion = { prepare, play, finish, settled };
})();
