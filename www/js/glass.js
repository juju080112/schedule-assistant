/* 悬浮控件直接折射 WebView 背后的实时内容。尺寸变化时才生成位移图与边缘光，
   两张图都只来自控件几何形状，不包含日程、截图或背景纹理。 */
(() => {
  'use strict';

  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const opaque = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
  const surfaces = document.querySelectorAll('.glass');
  const lifts = new WeakMap();

  function gaussian(d, centre, spread) {
    const x = (d - centre) / spread;
    return Math.exp(-x * x);
  }

  // 在弧边法线方向叠加高光和暗部，中心保持完全透明。
  function reflect(out, i, d, nx, ny) {
    const facing = Math.abs(nx * .68 + ny * .733) ** 3;
    const light = Math.min(1, gaussian(d, 1.24, 1.04) * (.66 + facing));
    const edge = gaussian(d, 1.18, 1.25) * (.39 - .32 * facing);
    const inner = gaussian(d, 3.12, 1.83) * (.175 - .14 * facing);
    const shade = (edge + inner) * (1 - light);
    const alpha = light + shade;
    if (alpha < .002) return;
    out[i] = (255 * light + shade * 34) / alpha;
    out[i + 1] = (255 * light + shade * 66) / alpha;
    out[i + 2] = (255 * light + shade * 111) / alpha;
    out[i + 3] = alpha * 255;
  }

  // 折射率 1.48。预先采样 Snell 定律的偏折曲线，所有尺寸共用。
  const curve = new Float32Array(257);
  for (let i = 0; i < curve.length; i++) {
    const sinA = (1 - i / 256) ** 1.5;
    curve[i] = Math.tan(Math.asin(sinA) - Math.asin(sinA / 1.48));
  }

  // 用像素到胶囊中轴线最近点的向量求法线，同时适用于圆形和竖向滑块。
  function makeField(w, h, thumb) {
    const canvas = document.createElement('canvas');
    const density = Math.min(2, Math.ceil(devicePixelRatio));
    canvas.width = w * density;
    canvas.height = h * density;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    const reflection = thumb ? null : ctx.createImageData(canvas.width, canvas.height);
    const out = pixels.data;
    const r = Math.min(w, h) / 2;
    const band = r * (thumb ? .315 : .52);
    const reach = thumb ? 6 : h * .74;
    const zoomX = Math.min(.17, 10 / w);
    for (let y = 0, p = 0; y < canvas.height; y++) {
      const py = (y + .5) / density;
      const ny = py - clamp(py, r, h - r);
      for (let x = 0; x < canvas.width; x++, p += 4) {
        const px = (x + .5) / density;
        const nx = px - clamp(px, r, w - r);
        const len = Math.sqrt(nx * nx + ny * ny) || 1e-6;
        const d = Math.max(0, r - len);
        const t = Math.min(1, d / band);
        // 红绿通道编码横纵位移。滑块中央放大底板与字，靠圆边连续收回到零，
        // 使横跨边界的同一笔画能衔接。底板保留原本更强的边缘折射。
        if (thumb) {
          const gainX = t * (2 - t);
          const gainY = 1 - (1 - t) ** 3;
          out[p] = 127.5 - 127 * (px - w/2) * zoomX * gainX / reach;
          out[p + 1] = 127.5 - 127 * (py - h/2) * .11 * gainY / reach;
        } else {
          const normal = curve[Math.round(t * 256)] * .91 / len;
          out[p] = 127.5 - 127 * nx * normal;
          out[p + 1] = 127.5 - 127 * ny * normal;
        }
        out[p + 3] = 255;
        if (reflection && d < 7 && r - len > -1)
          reflect(reflection.data, p, d, nx / len, ny / len);
      }
    }
    ctx.putImageData(pixels, 0, 0);
    const url = canvas.toDataURL();
    if (reflection) ctx.putImageData(reflection, 0, 0);
    return { url, reach, light: reflection ? canvas.toDataURL() : null };
  }

  function enableLenses() {
    if (!window.ResizeObserver || !CSS.supports('backdrop-filter', 'url(#lens)')) return;
    const ns = 'http://www.w3.org/2000/svg';
    function svg(parent, name, attrs) {
      const node = document.createElementNS(ns, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      parent.appendChild(node);
      return node;
    }
    const root = svg(document.body, 'svg', { width: 0, height: 0, 'aria-hidden': true,
      style: 'position:fixed;top:0;left:0;pointer-events:none' });
    const defs = svg(root, 'defs', {});
    const filters = new Map();
    function ensure(w, h, rail) {
      const thumb = !!rail;
      const id = (thumb ? 'lift-' + (rail.id || 'dock') + '-' : 'lens-') + w + '-' + h;
      if (filters.has(id)) return filters.get(id);
      const field = makeField(w, h, thumb);
      if (!field) return;
      const filter = svg(defs, 'filter', { id, x: 0, y: 0, width: '100%', height: '100%',
        'color-interpolation-filters': 'sRGB' });
      svg(filter, 'feImage', { href: field.url, x: 0, y: 0, width: w, height: h,
        preserveAspectRatio: 'none', result: 'field' });
      const map = svg(filter, 'feDisplacementMap', { in: 'SourceGraphic', in2: 'field',
        xChannelSelector: 'R', yChannelSelector: 'G', scale: thumb ? 0 : field.reach * 2 });
      const entry = { filter, value: 'url(#' + id + ')', light: field.light, map, scale: field.reach * 2 };
      filters.set(id, entry);
      return entry;
    }

    function fit(el) {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (opaque.matches || !w || !h) return;
      const lens = ensure(w, h);
      if (!lens) return;
      el.style.setProperty('--lens', lens.value);
      el.style.setProperty('--reflection', 'url(' + lens.light + ')');
      if (el.matches('.segment, .tabbar')) {
        const button = el.querySelector('button');
        const lift = ensure(button.offsetWidth, button.offsetHeight, el);
        if (lift) {
          lifts.set(el, lift);
          el.style.setProperty('--lift', lift.value);
          el.classList.add('has-lens');
        }
      }
    }

    const observer = new ResizeObserver(entries => {
      for (const { target } of entries) fit(target);
      // 转屏后只保留控件当前用到的尺寸。
      const used = new Set();
      for (const el of surfaces) {
        used.add(el.style.getPropertyValue('--lens'));
        used.add(el.style.getPropertyValue('--lift'));
      }
      for (const [id, { filter, value }] of filters) {
        if (used.has(value)) continue;
        filter.remove();
        filters.delete(id);
      }
    });
    function observe() {
      observer.disconnect();
      if (!opaque.matches) surfaces.forEach(el => observer.observe(el, { box: 'border-box' }));
    }
    opaque.addEventListener?.('change', observe);
    observe();
  }

  // 始终用同一个滤镜，按下与松手只改变折射强度。匀速拖动时无需逐帧重画位移图。
  function focusLens(el, pressed) {
    const lens = lifts.get(el);
    if (!lens) return;
    cancelAnimationFrame(lens.frame);
    const from = lens.map.scale.baseVal;
    const to = pressed && !opaque.matches && !reduced.matches ? lens.scale : 0;
    if (from === to) return;
    const start = performance.now();
    function frame(now) {
      const t = clamp((now - start) / (pressed ? 95 : 235), 0, 1);
      lens.map.scale.baseVal = from + (to - from) * (1 - (1 - t) ** 2);
      if (t < 1) lens.frame = requestAnimationFrame(frame);
    }
    lens.frame = requestAnimationFrame(frame);
  }

  // 玻璃的位置与按钮的选中状态分开。途经的按钮不参与按压或选中反馈。
  let press, pendingTap, releasedBar;
  function light(e) {
    if (reduced.matches) return;
    const { el, bounds } = press;
    const x = clamp((e.clientX - bounds.left) / bounds.width, 0, 1);
    const y = clamp((e.clientY - bounds.top) / bounds.height, 0, 1);
    el.style.setProperty('--glint-x', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--glint-y', (y * 100).toFixed(1) + '%');
  }

  function position({ buttons, origin, cell }, e) {
    return clamp((e.clientX - origin) / cell, 0, buttons.length - 1);
  }

  function endTap() {
    if (!pendingTap) return;
    clearTimeout(pendingTap.timer);
    pendingTap.el.style.removeProperty('--preview');
    pendingTap = null;
  }

  function finish(e, accept = false) {
    if (!press || (e && e.pointerId !== press.id)) return;
    const gesture = press;
    const { el, drag, buttons, button } = gesture;
    press = null;
    el.classList.remove('touching', 'tracking');
    if (!buttons) return;
    focusLens(el, false);
    button?.classList.remove('pressed');
    if (accept && (drag || button?.contains(e.target))) {
      if (!drag && e.pointerType === 'mouse') {
        // 鼠标仍由原生 click 处理，绘制间隔内保持滑块位置。
        pendingTap = { el, timer: setTimeout(endTap, 450) };
        return;
      }
      // WebView 长按后可能不再发 click。手指松开就提交，先更新 --index 再撤预览。
      // 横拖的最后一次 pointermove 可能被合并，以松手位置为准。
      const target = drag ? buttons[Math.round(position(gesture, e))] : button;
      releasedBar = el;
      if (!drag || !target.matches('.active, .cur')) target.click();
    }
    el.style.removeProperty('--preview');
  }

  document.addEventListener('click', e => {
    // 只拦截同一次手势附带的第二次点击，保留键盘、读屏和程序触发的点击。
    if (!e.isTrusted || !e.detail || !releasedBar?.contains(e.target)) return;
    releasedBar = null;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('click', endTap);
  document.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    releasedBar = null;
    finish();
    endTap();
    if (e.target.closest(':disabled')) return;
    const el = e.target.closest('.glass');
    if (!el) return;
    const bounds = el.getBoundingClientRect();
    press = { el, id: e.pointerId, x: e.clientX, y: e.clientY, bounds, drag: false };
    if (el.matches('.segment, .tabbar')) {
      focusLens(el, true);
      press.buttons = [...el.querySelectorAll('button')];
      press.button = e.target.closest('button');
      const inset = parseFloat(getComputedStyle(el).paddingLeft);
      press.cell = (bounds.width - inset * 2) / press.buttons.length;
      press.origin = bounds.left + inset + press.cell / 2;
      if (press.button) {
        el.style.setProperty('--preview', press.buttons.indexOf(press.button));
        press.button.classList.add('pressed');
      }
    }
    light(e);
    el.classList.add('touching');
  });

  window.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    light(e);
    if (!press.buttons) return;
    const dx = Math.abs(e.clientX - press.x);
    if (!press.drag) {
      if (dx < 5 || dx < Math.abs(e.clientY - press.y)) return;
      // 由整个栏捕获，避免松手后浏览器再次点击起点按钮。
      press.el.setPointerCapture(e.pointerId);
      press.drag = true;
      press.el.classList.add('tracking');
    }
    const index = position(press, e);
    press.el.style.setProperty('--preview', reduced.matches ? Math.round(index) : index);
  }, { passive: true });
  // 只接管栏内已经锁定的单指横拖，避免 WebView 把下一次点按用来停止惯性滚动。
  document.querySelectorAll('.segment, .tabbar').forEach(el => {
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('touchmove', e => {
      if (press?.el === el && press.drag && e.touches.length === 1 && e.cancelable) e.preventDefault();
    }, { passive: false });
  });
  document.addEventListener('lostpointercapture', e => {
    if (e.target === press?.el) finish(e);
  });
  window.addEventListener('pointerup', e => finish(e, true));
  window.addEventListener('pointercancel', e => finish(e));
  window.addEventListener('blur', () => { releasedBar = null; finish(); endTap(); });

  enableLenses();
})();
